import { randomUUID } from 'crypto';
import { GoogleGenAI } from '@google/genai';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { SERVER_CONFIG, evaluateProductionEnvReadiness } from './server/config.ts';
import { runtimeState } from './server/runtimeState.ts';
import {
  createRateLimiter,
  createSecurityHeadersMiddleware,
  scrubSecret,
} from './server/security.ts';
import {
  apiErrorHandler,
  jsonParseErrorHandler,
} from './server/middleware.ts';
import {
  validateChatRequest,
  validateFocusPlanRequest,
  validateResearchRequest,
} from './server/validation.ts';
import {
  crossrefCache,
  crossrefVerifyDedup,
  doiRecoveryCache,
  doiRecoveryDedup,
  sourceRetrievalCache,
  sourceRetrievalDedup,
  type CrossrefCacheRecord,
} from './server/providers/crossrefCache.ts';
import { registerHealthRoute } from './server/routes/health.ts';
import { registerRuntimeConfigRoute } from './server/routes/runtimeConfig.ts';
import { mountFrontendMiddleware } from './server/static.ts';
import type {
  AssistantMode,
  AttachedFileContext,
  Language,
  OpenTaskInput,
} from './server/types.ts';
import {
  buildDoiUrl,
  deduplicateAndReconcileSources,
  DOI_REGEX,
  isApiRecordUrl,
  isGenericPublisherName,
  isPublicHttpUrl,
  isStrictDoiRecoveryMatch,
  isValidPubYear,
  normalizeDoi,
  remapInlineCitations,
  resolvePrimarySourceUrl,
  stripHtmlTags,
  validateCitationConsistency,
  verifyDoiMetadataMatch,
  verifySourceRecord,
  type CrossrefWorkMetadata,
  type DoiVerificationStatus,
  type ResearchRecency,
  type ResearchSourceType,
  type UncertainMetadataField,
} from './server/sourceValidation.ts';
import {
  analyzeQueryConstraints,
  classifyAiScope,
  classifyEvidenceAlignedRecency,
  classifyPublicationFormat,
  classifyStudyType,
  computeTemporalCoverageNotice,
  detectResearchDomain,
  enforceComparisonEvidenceGuard,
  enforceFindingEvidenceAlignment,
  extractSampleAndDesignDetails,
  isBookLikeFormat,
  parseRequestedDateRange,
  scoreSemanticRelevance,
  type AiScope,
  type DateRangeSpec,
  type EducationLevel,
  type EvidenceTier,
  type MatchType,
  type PopulationMatch,
  type PublicationFormat,
  type QueryProfile,
  type SampleAndDesignDetails,
  type StudyType,
} from './server/sourceRelevance.ts';
import {
  buildChatSdkOptions,
  classifyGeminiError,
  createRequestDeadline,
  executeChatStreamWithDeadline,
  executeGeminiJsonWithDeadline,
  getChatDeadlineMs,
  inspectGeminiError,
  isPrimaryCooldownErrorCode,
  resolveTimeoutConfig,
  type ErrorDiagnostics,
  type StreamEventLike,
} from './server/geminiExecution.ts';
import {
  createAuthAndQuotaController,
  createOriginGuard,
  getGuestCookieSecret,
} from './server/authAndQuota.ts';
import { createRequestTrace, logStructuredEvent } from './server/telemetry.ts';
import {
  UpstashRedisStateStore,
  createAsyncStateStoreFromEnv,
} from './server/upstashRedisStore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = SERVER_CONFIG.port;
const MODEL_ID = SERVER_CONFIG.modelId;
const FALLBACK_MODEL_ID = SERVER_CONFIG.fallbackModelId;
const MAX_FILE_CONTEXT_CHARS = SERVER_CONFIG.maxFileContextChars;
const TIMEOUT_CONFIG = SERVER_CONFIG.timeouts;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`timeout after ${ms}ms`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

// Thin delegates over shared runtimeState (tracks transient 429/primary cooldowns)
function isCooldownActive(): boolean {
  return runtimeState.isCooldownActive();
}

function getCandidateModels(): string[] {
  return runtimeState.getCandidateModels();
}

function extractErrorStatus(err: unknown): number | null {
  if (
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status?: unknown }).status === 'number'
  ) {
    return (err as { status: number }).status;
  }
  return null;
}

function logUpstreamError(
  route: string,
  model: string,
  err: unknown,
  extra?: { diagnostics?: ErrorDiagnostics; hopCount?: number; elapsedMs?: number }
): void {
  const diag = extra?.diagnostics ?? inspectGeminiError(err);
  const status = extractErrorStatus(err) ?? diag.status;
  const name = diag.name;
  const msg = scrubSecret(diag.message).slice(0, 260);
  const causePart = diag.causeName ? ` cause=${diag.causeName}` : '';
  const hopPart = typeof extra?.hopCount === 'number' ? ` hops=${extra.hopCount}` : '';
  const elapsedPart = typeof extra?.elapsedMs === 'number' ? ` elapsedMs=${extra.elapsedMs}` : '';
  const tokenPart = diag.hasContinuationToken ? ' hasContinuationToken=true' : '';
  console.warn(
    `[ORBIT Gemini] route=${route} model=${model} status=${status ?? 'none'} name=${name}${causePart}${hopPart}${elapsedPart}${tokenPart} msg="${msg}"`
  );
}

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiApiKey: string | null = null;

function getGeminiClient(): GoogleGenAI {
  const rawKey = process.env.GEMINI_API_KEY;
  const trimmedKey = rawKey?.trim() ?? '';
  if (!trimmedKey) {
    const err = new Error('MISSING_API_KEY');
    (err as Error & { status?: number }).status = 500;
    throw err;
  }
  if (!cachedGeminiClient || cachedGeminiApiKey !== trimmedKey) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey: trimmedKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedGeminiApiKey = trimmedKey;
  }
  return cachedGeminiClient;
}

// Fail fast on 429 (excluded from retry_codes) so quota errors surface
// immediately as RATE_LIMIT instead of stalling ~32.5s and masquerading as
// NETWORK_ERROR, while still giving transient 5xx spikes (e.g. 503) one fast retry.
const NO_RETRY_OPTIONS = (timeoutMs: number, signal?: AbortSignal) => ({
  retries: {
    strategy: 'attempt-count-backoff' as const,
    backoff: {
      initialInterval: 400,
      maxInterval: 1500,
      exponent: 2,
      maxElapsedTime: 3000,
    },
    retryConnectionErrors: false,
    maxRetries: 1,
  },
  retry_codes: ['500', '502', '503', '504'],
  timeout_ms: timeoutMs,
  ...(signal ? { fetch_options: { signal } } : {}),
});

const RESEARCH_RETRY_OPTIONS = (timeoutMs: number, maxRetries: number, signal?: AbortSignal) => ({
  retries: {
    strategy: 'attempt-count-backoff' as const,
    backoff: {
      initialInterval: 700,
      maxInterval: 2500,
      exponent: 2,
      maxElapsedTime: 6500,
    },
    retryConnectionErrors: false,
    maxRetries,
  },
  retry_codes: ['500', '502', '503', '504'],
  timeout_ms: timeoutMs,
  ...(signal ? { fetch_options: { signal } } : {}),
});

function formatError(
  err: unknown,
  language: Language,
  modelName?: string | null
): {
  status: number;
  message: string;
  code: string;
  retryable: boolean;
  shouldFallback: boolean;
  retryAfterMs: number | null;
} {
  return classifyGeminiError(err, language, modelName);
}



function detectArabic(text: string, fallback: Language): Language {
  if (/[\u0600-\u06FF]/.test(text)) return 'ar';
  if (fallback === 'ar' && !/[a-zA-Z]/.test(text)) return 'ar';
  return 'en';
}

function buildFallbackChatReply(
  prompt: string,
  mode: AssistantMode,
  uiLanguage: Language,
  attachedFile?: AttachedFileContext | null,
  workspaceFiles?: AttachedFileContext[]
): string {
  const lang = detectArabic(prompt, uiLanguage);
  const topic = prompt.trim().slice(0, 80) || (lang === 'ar' ? 'هذا الموضوع' : 'this topic');
  const effectiveFile =
    attachedFile && attachedFile.content
      ? attachedFile
      : workspaceFiles && workspaceFiles.length > 0 && /(file|document|upload|txt|md|csv|json|summary|summarize|ملف|المرفوع|مستند|لخص|لخّص)/i.test(prompt)
      ? workspaceFiles.find((f) => prompt.toLowerCase().includes(f.name.toLowerCase())) ?? workspaceFiles[0]
      : null;

  if (effectiveFile && effectiveFile.content) {
    const lines = effectiveFile.content.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const words = effectiveFile.wordCount ?? effectiveFile.content.split(/\s+/).filter(Boolean).length;
    const sample = lines.slice(0, 3).map((l) => l.trim().slice(0, 120));

    if (lang === 'ar') {
      return `استناداً إلى الملف المرفق **${effectiveFile.name}** (رد احتياطي تجريبي):

- الحجم المقروء: **${words.toLocaleString('en-US')} كلمة** عبر **${lines.length} سطراً**.
- مقتطف من أبرز الأسطر:
${sample.map((s) => `  - ${s}`).join('\n')}

**الخطوة المقترحة:**
راجع النقاط الرئيسية في قسم **تحليل الملفات**، أو أعد إرسال سؤالك بعد لحظات للحصول على تحليل كامل عبر Gemini.`;
    }

    return `Reviewing **${effectiveFile.name}** (Demo Mode response):

- Parsed scope: **${words.toLocaleString()} words** across **${lines.length} non-empty lines**.
- Leading lines from the file:
${sample.map((s) => `  - ${s}`).join('\n')}

**Suggested next step:**
Inspect full metrics inside **File Analysis**, or resend your question in a moment for a live Gemini synthesis.`;
  }

  if (lang === 'ar') {
    if (mode === 'plan') {
      return `إليك خطة تنفيذية أولية حول **${topic}**:

1. **تحديد الأولوية (المرحلة الأولى)**
   - حصر النتيجة الأساسية المطلوبة في هدف واحد واضح.
   - تقسيم العمل إلى 3 مهام قابلة للتنفيذ في قسم **المهام الذكية**.

2. **التنفيذ المركز (المرحلة الثانية)**
   - تخصيص جلسة تركيز يومية (60–90 دقيقة) لأهم بند.
   - تجميع المسودات والملفات الداعمة في قسم **الملفات**.

3. **المراجعة والتحسين (المرحلة الثالثة)**
   - قياس التقدم وتدوين الخلاصات في **المساحة الشخصية**.`;
    }

    if (mode === 'research') {
      return `**ملخص مبدئي حول: ${topic}**

- **الزاوية الأساسية:** ابدأ بتحديد المعيار الأهم للمقارنة (السرعة، التكلفة، الجودة، أو سهولة التوسع) قبل التوسع في التفاصيل.
- **الاتجاه العملي:** الجمع بين البساطة في التجربة والاستقرار في التخزين يحقق أفضل نتيجة على الهاتف وسطح المكتب.
- **متابعة مقترحة:** استخدم قسم **البحث** لاستعراض مقارنة منظمة، وأعد المحاولة لاحقاً عند عودة حصة Gemini.`;
    }

    if (mode === 'analyze') {
      return `**إطار تحليل سريع لـ: ${topic}**

- **الخلاصة الرئيسية:** ركّز على ثلاثة مؤشرات قابلة للقياس بدلاً من تشتيت الانتباه في تفاصيل ثانوية.
- **المخاطر المحتملة:** تأكد من وضوح المسؤوليات والمواعيد الزمنية قبل الانتقال إلى التنفيذ الكامل.
- **الخطوة التالية:** أرفق ملفاً نصياً أو CSV لإجراء تحليل فوري محلياً داخل ORBIT.`;
    }

    return `أهلاً بك. إليك إجابة سريعة حول **${topic}**:

- **الفكرة الأساسية:** قسّم الهدف إلى خطوات صغيرة واضحة لتسريع الإنجاز وتقليل التشتيت.
- **مقترح عملي:**
  1. دوّن الهدف الرئيسي في جملة واحدة.
  2. أضف أول مهمتين في قسم **المهام الذكية**.
  3. احفظ الملاحظات المهمة في **المساحة الشخصية**.

يمكنك متابعة المحادثة بشكل طبيعي، وسيعود ORBIT تلقائياً إلى **Gemini API** بمجرد توفر الحصة.`;
  }

  if (mode === 'plan') {
    return `Here is a structured starter plan for **${topic}**:

1. **Define Priorities (Phase 1)**
   - Focus on a single measurable outcome first.
   - Capture the top 3 concrete milestones inside **Smart Tasks**.

2. **Focused Execution (Phase 2)**
   - Protect one daily 60–90 minute deep-work block for core progress.
   - Keep reference drafts together in **Files** for fast access.

3. **Review & Refine (Phase 3)**
   - Audit outcomes weekly and document key learnings in **Workspace Notes**.`;
  }

  if (mode === 'research') {
    return `**Starter synthesis on: ${topic}**

- **Core lens:** Compare options against the 2–3 criteria that actually change the decision (speed, reliability, maintainability).
- **Practical takeaway:** Start with the leanest architecture that solves the primary workflow cleanly on mobile and desktop.
- **Next step:** Retry in a moment once Gemini quota refreshes for a deeper live analysis.`;
  }

  if (mode === 'analyze') {
    return `**Quick analytical framework for: ${topic}**

- **Key signal:** Isolate the primary trend or bottleneck before addressing secondary details.
- **Actionability:** Pair every observation with an owner, metric, and target date.
- **Tip:** Attach a \`.csv\`, \`.md\`, or \`.json\` file to inspect real parsed metrics directly in ORBIT.`;
  }

  return `Here is a concise guide for **${topic}**:

- **Start small and clear:** Define the single outcome you want before expanding scope.
- **Suggested next steps:**
  1. Summarize your goal in one crisp sentence.
  2. Move the top action items into **Smart Tasks**.
  3. Keep context saved in **Workspace Notes**.

You can keep working seamlessly—ORBIT will automatically switch back to live **Gemini API** responses as soon as service is available.`;
}

interface VerifiedSource {
  id: string;
  title: string;
  publisher: string;
  year: string;
  url: string;
  originalUrl?: string;
  doiUrl?: string;
  snippet: string;
  authors?: string[];
  doi?: string;
  sourceType: ResearchSourceType;
  recency?: ResearchRecency;
  evidenceTier?: EvidenceTier;
  matchedSubtopics?: string[];
  verified: boolean;
  authorityScore: number;
  isWikipedia?: boolean;
  providers?: string[];
  uncertainFields?: UncertainMetadataField[];
  missingFields?: UncertainMetadataField[];
  doiVerification?: DoiVerificationStatus;
  doiMismatchFields?: UncertainMetadataField[];
  isGenericPublisher?: boolean;
  providerRawType?: string;
  educationLevels?: string[];
  isbn?: string[];
  doiRecovered?: boolean;
  studyType?: StudyType;
  studyTypeReason?: string;
  sourceEducationLevel?: EducationLevel;
  populationMatch?: PopulationMatch;
  contextNote?: string;
  matchType?: MatchType;
  missingConstraints?: string[];
  aiScope?: AiScope;
  publicationFormat?: PublicationFormat;
  sampleDetails?: SampleAndDesignDetails;
}

function isHistoricalOrFoundationalQuery(rawQuery: string): boolean {
  return /(history|historical|origin|origins|foundational|seminal|classic|landmark|pioneering|evolution|timeline|early|retrospective|roots|19[5-9]\d|20[01]\d|تاريخ|تاريخي|تاريخية|تأسيسي|تأسيسية|جذور|نشأة|تطور|كلاسيكي|مبكر|قديم|ريادي|مرجعي قديم)/i.test(
    rawQuery
  );
}

function computeRecencyScore(yearStr: string, isHistoricalQuery: boolean): number {
  if (!/^\d{4}$/.test(yearStr)) return 0;
  const year = Number(yearStr);
  if (isHistoricalQuery) {
    // On historical/foundational queries, never penalize older scholarship.
    if (year >= 1950 && year <= 2005) return 2.5;
    if (year >= 2006 && year <= 2017) return 2.0;
    if (year >= 2018 && year <= 2021) return 1.5;
    if (year >= 2022 && year <= 2026) return 2.0;
    return 0;
  }
  // On current research questions, strongly prioritize 2022-2026 scholarship
  // while keeping older studies eligible (never rejecting by date alone).
  if (year >= 2025 && year <= 2026) return 6.0;
  if (year === 2024) return 5.2;
  if (year >= 2022 && year <= 2023) return 4.5;
  if (year >= 2018 && year <= 2021) return 1.5;
  if (year >= 2010 && year <= 2017) return 0.5;
  return 0;
}

function classifySourceRecency(
  yearStr: string,
  isHistoricalQuery: boolean,
  markedFoundational = false
): ResearchRecency | undefined {
  if (!/^\d{4}$/.test(yearStr)) return undefined;
  const year = Number(yearStr);
  if (year >= 2022 && year <= 2026) return 'recent';
  if (year >= 1950 && year < 2022) {
    return markedFoundational || isHistoricalQuery ? 'foundational' : 'archive';
  }
  return undefined;
}

function classifyInstitution(url: string, publisher: string, fallback: ResearchSourceType): ResearchSourceType {
  const lowerUrl = url.toLowerCase();
  const combined = `${lowerUrl} ${publisher.toLowerCase()}`;
  // PubMed, Europe PMC, and ERIC host peer-reviewed journals—preserve their journal/report fallback
  // unless the publisher itself is an official intergovernmental or agency body.
  if (/\b(unesco|oecd|world bank|worldbank|ilo\.org|international labour|imf\.org|nber\.org|brookings\.edu|who\.int|world health organization|unicef|undp|unesdoc|oecd-ilibrary|ec\.europa\.eu|europa\.eu|nist\.gov|nasa\.gov|bls\.gov|w3\.org)\b/.test(combined)) {
    return 'institution';
  }
  if (/pubmed\.ncbi\.nlm\.nih\.gov|europepmc\.org|eric\.ed\.gov/.test(lowerUrl)) {
    return fallback;
  }
  if (/\.gov(\/|$)|\.int(\/|$)|\.edu(\/|$)|\.ac\.[a-z]{2}(\/|$)/.test(lowerUrl)) {
    return 'institution';
  }
  return fallback;
}

function isAcademicQueryText(rawQuery: string, scope: string): boolean {
  if (scope === 'academic') return true;
  return /(education|learning|school|university|student|teacher|curriculum|pedagog|literacy|classroom|instruction|research|study|studies|evidence|peer[- ]reviewed|journal|paper|meta[- ]analysis|systematic review|clinical|medical|scientific|unesco|oecd|ilo|world bank|imf|policy|theory|empirical|employment|unemployment|labor market|labour market|workforce|job displacement|automation|wage inequality|future of work|emerging careers|تعليم|تعلم|مدرس|جامع|طالب|طلاب|معلم|معلمين|مناهج|تربي|تربوي|دراسة|دراسات|بحث|أبحاث|علمي|أكاديمي|محكّم|محكم|دليل|أدلة|مقارنة|يونسكو|سريري|طبي|سوق العمل|الوظائف|العمالة|البطالة|الأجور|إزاحة الوظائف|الأتمتة|عدم المساواة|مستقبل العمل|مهن ناشئة|القوى العاملة)/i.test(
    rawQuery
  );
}

// Strict public-URL guard: rejects localhost, 127.0.0.1, private IPs, credentials, and malformed DOI links.
function isSafeHttpUrl(raw: unknown): raw is string {
  return isPublicHttpUrl(raw);
}

function decodeOpenAlexAbstract(inv: unknown): string {
  if (!inv || typeof inv !== 'object') return '';
  const words: string[] = [];
  for (const [token, positions] of Object.entries(inv as Record<string, unknown>)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === 'number' && pos >= 0 && pos < 420) {
        words[pos] = token;
      }
    }
  }
  return words.filter(Boolean).join(' ').slice(0, 2000);
}

const EN_SEARCH_STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'of', 'for', 'to', 'in', 'on', 'at', 'by', 'with',
  'from', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'about', 'into', 'over',
  'compare', 'comparison', 'compared', 'vs', 'versus', 'between', 'what', 'why', 'how', 'when',
  'where', 'which', 'who', 'best', 'top', 'good', 'better', 'should', 'can', 'could', 'would',
  'does', 'do', 'did', 'tell', 'me', 'explain', 'analyze', 'analysis', 'research', 'overview',
  'guide', 'pros', 'cons', 'differences', 'difference', 'impact', 'role', 'future', 'trends',
  'practices', 'practice', 'strategies', 'strategy', 'approaches', 'adoption', 'using', 'used',
  'solo', 'only', 'apps', 'app', 'tools', 'tool', 'modern', 'latest', 'new', 'current',
]);

const AR_SEARCH_STOPWORDS = new Set([
  'في', 'من', 'على', 'إلى', 'عن', 'مع', 'بين', 'هو', 'هي', 'هم', 'هذا', 'هذه', 'ذلك', 'تلك',
  'ما', 'ماذا', 'كيف', 'لماذا', 'متى', 'أين', 'هل', 'أي', 'قارن', 'مقارنة', 'المقارنة', 'أفضل',
  'أهم', 'شرح', 'تحليل', 'بحث', 'ملخص', 'دراسة', 'حول', 'ضد', 'مقابل', 'أو', 'ثم', 'كل', 'بعض',
  'التي', 'الذي', 'الذين', 'يكون', 'تكون', 'تأثير', 'دور', 'مستقبل', 'الفرق', 'فروقات', 'مميزات',
  'عيوب', 'اعتماد', 'استخدام', 'طرق', 'ممارسات', 'تجربة', 'حديثة', 'جديدة', 'تطبيقات', 'لرواد',
]);

function normalizeArabicToken(token: string): string {
  return token
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة$/g, 'ه')
    .replace(/ى$/g, 'ي')
    .replace(/^(وال|بال|فال|كال|لل|ال)/, '')
    .trim();
}

function tokenizeKeywords(text: string): string[] {
  const cleaned = text
    .replace(/[?!؟.,;:()"'«»—–/\\]+/g, ' ')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];

  const result: string[] = [];
  const seen = new Set<string>();
  for (const rawTok of cleaned.split(' ')) {
    const low = rawTok.toLowerCase();
    if (low.length <= 1) continue;
    if (EN_SEARCH_STOPWORDS.has(low) || AR_SEARCH_STOPWORDS.has(low)) continue;
    if (/[\u0600-\u06FF]/.test(low)) {
      const norm = normalizeArabicToken(low);
      if (norm.length < 2 || AR_SEARCH_STOPWORDS.has(norm)) continue;
      if (!seen.has(low)) {
        seen.add(low);
        result.push(low);
      }
    } else {
      if (low.length < 2) continue;
      if (!seen.has(low)) {
        seen.add(low);
        result.push(low);
      }
    }
  }
  return result;
}

function cleanSearchQuery(query: string): string {
  const tokens = tokenizeKeywords(query);
  if (tokens.length >= 2) return tokens.slice(0, 5).join(' ').slice(0, 80);
  return query
    .replace(/[?!؟.,;:()"'«»—–-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 4)
    .join(' ')
    .slice(0, 80);
}

function buildSearchQueries(rawQuery: string): string[] {
  const queries: string[] = [];
  const add = (q: string) => {
    const clean = q.replace(/\s+/g, ' ').trim();
    if (clean.length >= 3 && !queries.includes(clean)) {
      queries.push(clean);
    }
  };

  // Split comparison queries ("A vs B", "قارن بين A و B") so both sides retrieve relevant sources
  const vsMatch = rawQuery.match(/\b(?:vs\.?|versus|compared to|مقابل|ضد)\b/i);
  if (vsMatch && vsMatch.index !== undefined) {
    const left = rawQuery.slice(0, vsMatch.index).replace(/\b(?:compare|comparison|قارن|المقارنة|بين)\b/gi, ' ');
    const right = rawQuery.slice(vsMatch.index + vsMatch[0].length);
    const leftTokens = tokenizeKeywords(left).slice(0, 3);
    const rightTokens = tokenizeKeywords(right).slice(0, 3);
    if (leftTokens.length > 0) add(leftTokens.join(' '));
    if (rightTokens.length > 0) add(rightTokens.join(' '));
  }

  const allTokens = tokenizeKeywords(rawQuery);
  if (allTokens.length > 0) {
    add(allTokens.slice(0, 4).join(' '));
    if (allTokens.length > 4) {
      add(allTokens.slice(0, 2).join(' '));
    }
  } else {
    add(cleanSearchQuery(rawQuery));
  }

  return queries.slice(0, 3);
}

function computeAuthorityScore(
  url: string,
  publisher: string,
  sourceType: ResearchSourceType
): number {
  const lowerUrl = url.toLowerCase();
  const lowerPub = publisher.toLowerCase();
  let score =
    sourceType === 'institution'
      ? 9
      : sourceType === 'peer_reviewed'
      ? 8
      : sourceType === 'preprint'
      ? 6
      : sourceType === 'web'
      ? 2
      : 1;

  if (/\b(unesco|oecd|world bank|worldbank|ilo\.org|international labour|imf\.org|nber\.org|bls\.gov|unicef|who\.int|world health organization|unesdoc|oecd-ilibrary)\b/.test(`${lowerUrl} ${lowerPub}`)) {
    score += 4;
  }
  if (/\b(doi\.org|europepmc\.org|pubmed\.ncbi\.nlm\.nih\.gov|ncbi\.nlm\.nih\.gov)\b/.test(lowerUrl)) {
    score += 2;
  }
  if (/\.(gov|edu|int)(\/|$)|\.ac\.[a-z]{2}(\/|$)/.test(lowerUrl)) {
    score += 3;
  }
  if (/(nature|science|lancet|nejm|ieee|acm|w3c|springer|elsevier|oxford|cambridge|wiley|taylor|sage|frontiers|journal|university|مجلة|جامعة|التربوية|البحوث)/.test(lowerPub)) {
    score += 2;
  }
  if (/wikipedia\.org/.test(lowerUrl)) {
    score = 0;
  }
  return score;
}

function scoreSourceRelevance(src: VerifiedSource, queryTokens: string[]): number {
  if (queryTokens.length === 0) return 1;
  const titleNorm = src.title.toLowerCase().replace(/[-_]+/g, ' ');
  const snippetNorm = src.snippet.toLowerCase().replace(/[-_]+/g, ' ');
  const arTitle = normalizeArabicToken(titleNorm);
  const arSnippet = normalizeArabicToken(snippetNorm);

  let matchedCount = 0;
  let score = 0;

  for (const tok of queryTokens) {
    const isAr = /[\u0600-\u06FF]/.test(tok);
    const probe = isAr ? normalizeArabicToken(tok) : tok.toLowerCase();
    if (probe.length < 3) continue;

    // Simple English stem fallback (e.g. "workspaces" -> "workspace", "diagnostics" -> "diagnostic")
    const stems = !isAr && probe.length >= 5
      ? [probe, probe.replace(/(ies)$/i, 'y'), probe.replace(/(es|s)$/i, '')]
      : [probe];

    const titleHit = stems.some((st) =>
      st.length >= 3 && (isAr ? arTitle.includes(st) || titleNorm.includes(tok) : titleNorm.includes(st))
    );
    const snippetHit = stems.some((st) =>
      st.length >= 3 && (isAr ? arSnippet.includes(st) || snippetNorm.includes(tok) : snippetNorm.includes(st))
    );

    if (titleHit) {
      matchedCount += 1;
      score += 4;
    } else if (snippetHit) {
      matchedCount += 1;
      score += 1.5;
    }
  }

  // Require at least 2 distinct keyword hits for 3+ token queries so single-keyword accidents
  // (e.g. matching only "pedagogy" on a fictional protocol query) are rejected as unrelated.
  if (matchedCount === 0) return 0;
  if (queryTokens.length >= 3 && matchedCount < 2) return 0;
  if (queryTokens.length >= 4 && score < 3) return 0;
  return score;
}

function extractInteractionText(interaction: unknown): string {
  if (!interaction || typeof interaction !== 'object') return '';
  const direct = (interaction as { output_text?: unknown }).output_text;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();

  const outputs = (interaction as { outputs?: unknown }).outputs;
  if (Array.isArray(outputs)) {
    const parts: string[] = [];
    for (const item of outputs) {
      if (item && typeof item === 'object' && typeof (item as { text?: unknown }).text === 'string') {
        parts.push((item as { text: string }).text);
      }
    }
    if (parts.length > 0) return parts.join('\n').trim();
  }

  const steps = (interaction as { steps?: unknown }).steps;
  if (Array.isArray(steps)) {
    const parts: string[] = [];
    for (const step of steps) {
      if (!step || typeof step !== 'object') continue;
      const content = (step as { content?: unknown }).content;
      if (!Array.isArray(content)) continue;
      for (const c of content) {
        if (c && typeof c === 'object' && (c as { type?: unknown }).type === 'text' && typeof (c as { text?: unknown }).text === 'string') {
          parts.push((c as { text: string }).text);
        }
      }
    }
    if (parts.length > 0) return parts.join('\n').trim();
  }

  return '';
}

function normalizeComparisonRows(
  raw: unknown
): Array<{ dimension: string; primaryOption: string; alternativeOption: string; note: string }> {
  if (!Array.isArray(raw)) return [];
  const rows: Array<{ dimension: string; primaryOption: string; alternativeOption: string; note: string }> = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const dimension = String(obj.dimension ?? '').trim();
    const primaryOption = String(obj.primaryOption ?? '').trim();
    const alternativeOption = String(obj.alternativeOption ?? '').trim();
    const note = String(obj.note ?? '').trim();
    if (!dimension && !primaryOption && !alternativeOption) continue;
    rows.push({
      dimension: dimension || '—',
      primaryOption: primaryOption || '—',
      alternativeOption: alternativeOption || '—',
      note,
    });
  }
  return rows;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 4500): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'ORBIT-Research/1.0' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 4500): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'ORBIT-Research/1.0' },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWikipediaSources(
  query: string,
  useArabic: boolean,
  limit: number
): Promise<VerifiedSource[]> {
  const host = useArabic ? 'ar.wikipedia.org' : 'en.wikipedia.org';
  const url = `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=${limit}&format=json&origin=*`;
  const data = (await fetchJsonWithTimeout(url)) as {
    query?: {
      search?: Array<{ title?: string; snippet?: string; timestamp?: string }>;
    };
  } | null;
  const items = Array.isArray(data?.query?.search) ? data!.query!.search! : [];
  const results: VerifiedSource[] = [];
  for (const item of items) {
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!title) continue;
    const wikiUrl = `https://${host}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
    const yearMatch = typeof item.timestamp === 'string' ? item.timestamp.slice(0, 4) : '';
    results.push({
      id: `src-${randomUUID()}`,
      title,
      publisher: useArabic ? 'ويكيبيديا' : 'Wikipedia',
      year: /^\d{4}$/.test(yearMatch) ? yearMatch : String(new Date().getFullYear()),
      url: wikiUrl,
      snippet: stripHtmlTags(item.snippet || '').slice(0, 320),
      sourceType: 'encyclopedia',
      verified: true,
      authorityScore: 1,
      isWikipedia: true,
    });
  }
  return results;
}

async function fetchOpenAlexSources(query: string, limit: number): Promise<VerifiedSource[]> {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(
    query
  )}&per-page=${limit}&sort=relevance_score:desc`;
  const data = (await fetchJsonWithTimeout(url)) as {
    results?: Array<{
      id?: string;
      doi?: string;
      type?: string;
      title?: string;
      publication_year?: number;
      abstract_inverted_index?: Record<string, number[]>;
      authorships?: Array<{
        author?: { display_name?: string };
      }>;
      primary_location?: {
        landing_page_url?: string;
        source?: { display_name?: string; type?: string };
      };
    }>;
  } | null;
  const items = Array.isArray(data?.results) ? data!.results! : [];
  const results: VerifiedSource[] = [];
  for (const item of items) {
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!title) continue;
    const doi = normalizeDoi(item.doi);
    const candidateUrl = doi ? `https://doi.org/${doi}` : item.primary_location?.landing_page_url || item.id;
    if (!isSafeHttpUrl(candidateUrl)) continue;
    const publisher = item.primary_location?.source?.display_name?.trim() || 'OpenAlex';
    const rawAuthors = Array.isArray(item.authorships)
      ? item.authorships
          .map((a) => (typeof a?.author?.display_name === 'string' ? a.author.display_name.trim() : ''))
          .filter(Boolean)
      : [];
    const authors =
      rawAuthors.length > 4 ? [...rawAuthors.slice(0, 4), 'et al.'] : rawAuthors;
    const oaType = (item.type || '').toLowerCase();
    const srcVenueType = (item.primary_location?.source?.type || '').toLowerCase();
    const baseType: ResearchSourceType =
      oaType === 'preprint' || srcVenueType === 'repository'
        ? 'preprint'
        : oaType === 'report' || srcVenueType === 'other'
        ? 'institution'
        : srcVenueType === 'journal' ||
          srcVenueType === 'conference' ||
          srcVenueType === 'book series' ||
          srcVenueType === 'ebook platform' ||
          oaType === 'article' ||
          oaType === 'review' ||
          oaType === 'book-chapter' ||
          oaType === 'book' ||
          oaType === 'proceedings-article' ||
          oaType === 'conference-paper' ||
          Boolean(doi)
        ? 'peer_reviewed'
        : 'web';
    const sourceType = classifyInstitution(candidateUrl, publisher, baseType);
    const yearStr = item.publication_year ? String(item.publication_year) : 'N/A';
    const candidate: VerifiedSource = {
      id: `src-${randomUUID()}`,
      title,
      publisher,
      year: isValidPubYear(yearStr) ? yearStr : 'N/A',
      url: candidateUrl,
      snippet: decodeOpenAlexAbstract(item.abstract_inverted_index),
      authors: authors.length > 0 ? authors : undefined,
      doi,
      sourceType,
      verified: true,
      authorityScore: computeAuthorityScore(candidateUrl, publisher, sourceType),
    };
    if (verifySourceRecord(candidate)) {
      results.push(candidate);
    }
  }
  return results;
}

async function fetchEuropePmcSources(query: string, limit: number): Promise<VerifiedSource[]> {
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(
    query
  )}&format=json&pageSize=${limit}`;
  const data = (await fetchJsonWithTimeout(url)) as {
    resultList?: {
      result?: Array<{
        title?: string;
        authorString?: string;
        journalTitle?: string;
        pubYear?: string;
        doi?: string;
        pmid?: string;
        pmcid?: string;
        abstractText?: string;
      }>;
    };
  } | null;
  const items = Array.isArray(data?.resultList?.result) ? data!.resultList!.result! : [];
  const results: VerifiedSource[] = [];
  for (const item of items) {
    const title = typeof item.title === 'string' ? stripHtmlTags(item.title).replace(/\.$/, '') : '';
    if (!title) continue;
    const doi = normalizeDoi(item.doi);
    const candidateUrl = doi
      ? `https://doi.org/${doi}`
      : item.pmcid
      ? `https://europepmc.org/article/PMC/${item.pmcid}`
      : item.pmid
      ? `https://europepmc.org/article/MED/${item.pmid}`
      : '';
    if (!isSafeHttpUrl(candidateUrl)) continue;
    const publisher = item.journalTitle?.trim() || 'Europe PMC';
    const rawAuthors = typeof item.authorString === 'string'
      ? item.authorString.split(',').map((a) => a.trim().replace(/\.$/, '')).filter(Boolean)
      : [];
    const authors = rawAuthors.length > 4 ? [...rawAuthors.slice(0, 4), 'et al.'] : rawAuthors;
    const yearStr = item.pubYear && isValidPubYear(item.pubYear) ? item.pubYear : 'N/A';
    const sourceType = classifyInstitution(candidateUrl, publisher, 'peer_reviewed');
    const candidate: VerifiedSource = {
      id: `src-${randomUUID()}`,
      title,
      publisher,
      year: yearStr,
      url: candidateUrl,
      snippet: stripHtmlTags(item.abstractText || '').slice(0, 320),
      authors: authors.length > 0 ? authors : undefined,
      doi,
      sourceType,
      verified: true,
      authorityScore: computeAuthorityScore(candidateUrl, publisher, sourceType) + 1,
    };
    if (verifySourceRecord(candidate)) {
      results.push(candidate);
    }
  }
  return results;
}

async function fetchArxivSources(query: string, limit: number): Promise<VerifiedSource[]> {
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(
    query
  )}&max_results=${limit}`;
  const xml = await fetchTextWithTimeout(url);
  if (!xml) return [];
  const entries = xml.split('<entry>').slice(1);
  const results: VerifiedSource[] = [];
  for (const entry of entries) {
    const idMatch = entry.match(/<id>([\s\S]*?)<\/id>/i);
    const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/i);
    const summaryMatch = entry.match(/<summary>([\s\S]*?)<\/summary>/i);
    const pubMatch = entry.match(/<published>(\d{4})/i);
    const authorMatches = Array.from(entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/gi))
      .map((m) => stripHtmlTags(m[1] || ''))
      .filter(Boolean);
    const authors = authorMatches.length > 4 ? [...authorMatches.slice(0, 4), 'et al.'] : authorMatches;
    const rawId = idMatch?.[1]?.trim().replace(/^http:/i, 'https:') ?? '';
    const title = stripHtmlTags(titleMatch?.[1] ?? '');
    if (!title || !isSafeHttpUrl(rawId)) continue;
    const candidate: VerifiedSource = {
      id: `src-${randomUUID()}`,
      title,
      publisher: 'arXiv',
      year: pubMatch?.[1] && isValidPubYear(pubMatch[1]) ? pubMatch[1] : 'N/A',
      url: rawId,
      snippet: stripHtmlTags(summaryMatch?.[1] ?? '').slice(0, 320),
      authors: authors.length > 0 ? authors : undefined,
      sourceType: 'preprint',
      verified: true,
      authorityScore: computeAuthorityScore(rawId, 'arXiv', 'preprint'),
    };
    if (verifySourceRecord(candidate)) {
      results.push(candidate);
    }
  }
  return results;
}

async function fetchHnSources(query: string, limit: number): Promise<VerifiedSource[]> {
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(
    query
  )}&hitsPerPage=${limit}&tags=story`;
  const data = (await fetchJsonWithTimeout(url)) as {
    hits?: Array<{ title?: string; url?: string; created_at?: string }>;
  } | null;
  const hits = Array.isArray(data?.hits) ? data!.hits! : [];
  const results: VerifiedSource[] = [];
  for (const hit of hits) {
    const title = typeof hit.title === 'string' ? hit.title.trim() : '';
    if (!title || !isSafeHttpUrl(hit.url)) continue;
    let publisher = 'Web Article';
    try {
      publisher = new URL(hit.url).hostname.replace(/^www\./, '');
    } catch {
      // keep default
    }
    const yearMatch = typeof hit.created_at === 'string' ? hit.created_at.slice(0, 4) : '';
    const sourceType = classifyInstitution(hit.url, publisher, 'web');
    const candidate: VerifiedSource = {
      id: `src-${randomUUID()}`,
      title,
      publisher,
      year: isValidPubYear(yearMatch) ? yearMatch : 'N/A',
      url: hit.url,
      snippet: '',
      sourceType,
      verified: true,
      authorityScore: computeAuthorityScore(hit.url, publisher, sourceType),
    };
    if (verifySourceRecord(candidate)) {
      results.push(candidate);
    }
  }
  return results;
}

let openAlexCooldownUntil = 0;

interface ProviderFetchResult {
  provider: string;
  status: 'ok' | 'rate_limited' | 'error' | 'empty';
  items: VerifiedSource[];
  invalidCount: number;
}

interface SourceTypeBuckets {
  total: number;
  peer_reviewed: number;
  institution: number;
  preprint: number;
  encyclopedia: number;
  web: number;
}

interface SourceDiagnostics {
  discoveredTotal: number;
  found: SourceTypeBuckets;
  accepted: SourceTypeBuckets;
  rejected: {
    total: number;
    unrelated: number;
    lowQualityOrWiki: number;
    invalidMetadata: number;
    duplicate: number;
  };
  providers: Array<{
    name: string;
    status: 'ok' | 'rate_limited' | 'error' | 'empty';
    count: number;
  }>;
  queriesTried: string[];
  academicEvidenceSufficient: boolean;
}

function emptyBuckets(): SourceTypeBuckets {
  return { total: 0, peer_reviewed: 0, institution: 0, preprint: 0, encyclopedia: 0, web: 0 };
}

function bumpBucket(buckets: SourceTypeBuckets, type: ResearchSourceType): void {
  buckets.total += 1;
  buckets[type] += 1;
}

function expandAcademicQueries(rawQuery: string, replyInArabic: boolean): { primary: string[]; secondary: string[]; englishBridge: string[] } {
  const base = buildSearchQueries(rawQuery);
  const fullClean = rawQuery
    .replace(/[?!؟.,;:()"'«»—–/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110);
  const primary: string[] = [];
  const secondary: string[] = [];
  const englishBridge: string[] = [];

  const pushUnique = (arr: string[], q: string) => {
    const clean = q.replace(/\s+/g, ' ').trim();
    if (clean.length >= 3 && !arr.includes(clean)) arr.push(clean);
  };

  // Start with the focused full-topic tokens (never drop core topic terms)
  const keywords = tokenizeKeywords(rawQuery);
  if (keywords.length >= 2) {
    pushUnique(primary, keywords.slice(0, 6).join(' '));
  } else if (fullClean.length >= 3) {
    pushUnique(primary, fullClean);
  }
  for (const q of base) {
    pushUnique(primary, q);
  }

  const lower = rawQuery.toLowerCase();
  const domain = detectResearchDomain(rawQuery, 'all');
  const queryProfile = analyzeQueryConstraints(rawQuery, 'all');
  const hasEdu = domain.isEducationFocus;
  const hasLabor = domain.isEmploymentFocus;
  const hasAi = /(artificial intelligence|\bai\b|generative|chatgpt|llm|intelligent tutoring|adaptive learning|automation|ذكاء|اصطناعي|تعلم آلي|تطبيقات الذكاء|الأتمتة)/i.test(rawQuery);
  const hasTraditional = /(traditional|conventional|face[- ]to[- ]face|in[- ]person|lecture|تقليدي|حضوري|مباشر)/i.test(rawQuery);
  const hasHealth = /(health|medical|clinical|patient|disease|therapy|صحة|طبي|سريري|علاج|مرض)/i.test(rawQuery);
  const hasClimate = /(climate|renewable|solar|energy|sustainability|carbon|مناخ|طاقة|متجدد|استدامة|شمسية)/i.test(rawQuery);
  const hasEcon = /(econom|market|productivity|policy|enterprise|اقتصاد|سوق|إنتاجية|سياسة|شركات)/i.test(rawQuery);

  // Build concise English constraint terms so Arabic multi-constraint queries search for the exact intersection first
  const constraintTermsEn = [
    ...queryProfile.technicalMethodConstraints.map((c) => c.terms[0]),
    ...queryProfile.disciplines.map((c) => c.terms[0]),
    ...queryProfile.geographies.map((c) => c.terms[0]),
  ].filter(Boolean);

  if (queryProfile.hasStrictConstraints && constraintTermsEn.length > 0 && replyInArabic) {
    const coreEn = [
      hasAi ? 'artificial intelligence' : '',
      hasEdu
        ? domain.targetEducationLevel === 'higher_education'
          ? 'higher education'
          : domain.targetEducationLevel === 'k12'
          ? 'K-12 school'
          : 'education'
        : hasLabor
        ? 'employment labor market'
        : '',
    ].filter(Boolean);
    pushUnique(englishBridge, [...coreEn, ...constraintTermsEn].join(' '));
  }

  if (hasLabor) {
    if (replyInArabic) {
      pushUnique(secondary, hasAi ? 'الذكاء الاصطناعي سوق العمل التوظيف' : 'سوق العمل التوظيف الأجور');
      pushUnique(secondary, 'إزاحة الوظائف الأتمتة عدم المساواة');
      pushUnique(englishBridge, hasAi ? 'artificial intelligence job displacement labor market wages' : 'labor market employment wage inequality');
      pushUnique(englishBridge, hasAi ? 'automation emerging careers workforce inequality OECD ILO' : 'future of work workforce employment statistics');
    } else {
      pushUnique(secondary, hasAi ? 'artificial intelligence job displacement labor market' : 'labor market employment inequality wages');
      pushUnique(secondary, hasAi ? 'AI automation wage inequality emerging occupations' : 'workforce emerging careers economic analysis');
      pushUnique(secondary, 'future of work labor market OECD ILO');
      pushUnique(englishBridge, hasAi ? 'artificial intelligence employment labor market' : 'employment labor market workforce');
    }
  } else if (hasAi && hasEdu) {
    const isHigherEd = domain.targetEducationLevel === 'higher_education';
    const isK12 = domain.targetEducationLevel === 'k12';
    if (replyInArabic) {
      if (isHigherEd) {
        pushUnique(secondary, 'الذكاء الاصطناعي التعليم الجامعي');
        pushUnique(secondary, 'تطبيقات الذكاء الاصطناعي التعليم العالي طلاب الجامعات');
        pushUnique(englishBridge, 'artificial intelligence higher education university students');
        pushUnique(englishBridge, 'generative AI higher education undergraduate learning outcomes');
      } else if (isK12) {
        pushUnique(secondary, 'الذكاء الاصطناعي المدارس الابتدائية الثانوية');
        pushUnique(englishBridge, 'artificial intelligence K-12 primary secondary school');
        pushUnique(englishBridge, 'AI adaptive learning elementary secondary classroom');
      } else {
        pushUnique(secondary, 'الذكاء الاصطناعي التعليم');
        pushUnique(secondary, 'تطبيقات الذكاء الاصطناعي التعليم العالي');
        pushUnique(secondary, 'الذكاء الاصطناعي التربية والتعليم');
        pushUnique(englishBridge, 'artificial intelligence education classroom learning');
        pushUnique(englishBridge, 'AI adaptive learning traditional instruction UNESCO OECD');
      }
    } else {
      if (isHigherEd) {
        pushUnique(secondary, 'artificial intelligence higher education university students');
        pushUnique(secondary, 'generative AI undergraduate learning outcomes higher education');
        pushUnique(secondary, 'AI higher education UNESCO OECD');
        pushUnique(englishBridge, 'artificial intelligence higher education university');
      } else if (isK12) {
        pushUnique(secondary, 'artificial intelligence K-12 elementary secondary school');
        pushUnique(secondary, 'AI adaptive learning primary secondary classroom');
        pushUnique(englishBridge, 'artificial intelligence K-12 school classroom');
      } else {
        pushUnique(secondary, 'artificial intelligence education learning outcomes');
        pushUnique(secondary, 'intelligent tutoring adaptive learning traditional classroom');
        pushUnique(secondary, 'artificial intelligence education UNESCO OECD');
        pushUnique(englishBridge, 'artificial intelligence education classroom');
      }
    }
  } else if (hasEdu) {
    const isHigherEd = domain.targetEducationLevel === 'higher_education';
    if (replyInArabic) {
      pushUnique(secondary, isHigherEd ? 'التعليم الجامعي التعليم العالي المناهج' : 'التعليم والتعلم المناهج');
      pushUnique(
        englishBridge,
        isHigherEd
          ? 'higher education university pedagogy learning outcomes'
          : hasTraditional
          ? 'traditional classroom instruction learning outcomes'
          : 'education pedagogy learning outcomes UNESCO OECD'
      );
    } else {
      pushUnique(secondary, isHigherEd ? 'higher education university empirical study' : 'pedagogy classroom instruction empirical study');
      pushUnique(secondary, isHigherEd ? 'higher education learning outcomes UNESCO OECD' : 'education learning outcomes UNESCO OECD');
    }
  }

  if (hasHealth) {
    pushUnique(secondary, replyInArabic ? 'دراسة سريرية صحة علاج' : 'clinical systematic review evidence outcomes');
    if (replyInArabic) pushUnique(englishBridge, 'clinical medical systematic review');
  }
  if (hasClimate) {
    pushUnique(secondary, replyInArabic ? 'الطاقة المتجددة الاستدامة' : 'renewable energy sustainability peer reviewed');
    if (replyInArabic) pushUnique(englishBridge, 'renewable energy climate sustainability');
  }
  if (hasEcon && !hasLabor) {
    pushUnique(secondary, replyInArabic ? 'سياسات اقتصادية إنتاجية' : 'economic policy empirical analysis OECD');
  }

  // Ensure englishBridge never duplicates primary for non-Arabic queries
  if (!replyInArabic) {
    for (const q of primary) {
      if (q.length >= 6 && englishBridge.length < 2) pushUnique(englishBridge, q);
    }
  } else if (englishBridge.length === 0 && !/[\u0600-\u06FF]/.test(lower)) {
    pushUnique(englishBridge, keywords.slice(0, 4).join(' '));
  }

  return {
    primary: primary.slice(0, 3),
    secondary: secondary.slice(0, 3),
    englishBridge: englishBridge.slice(0, 2),
  };
}

async function fetchWithStatus(
  url: string,
  timeoutMs = 5000
): Promise<{ status: number; text: string | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'ORBIT-Research/1.0 (mailto:research@orbit.app)' },
    });
    if (!res.ok) {
      return { status: res.status, text: null };
    }
    return { status: res.status, text: await res.text() };
  } catch {
    return { status: 0, text: null };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOpenAlexProvider(query: string, limit: number): Promise<ProviderFetchResult> {
  if (Date.now() < openAlexCooldownUntil) {
    return { provider: 'OpenAlex', status: 'rate_limited', items: [], invalidCount: 0 };
  }
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(
    query
  )}&per-page=${limit}&sort=relevance_score:desc`;
  const resp = await fetchWithStatus(url, 4500);
  if (resp.status === 429) {
    openAlexCooldownUntil = Date.now() + 60_000;
    return { provider: 'OpenAlex', status: 'rate_limited', items: [], invalidCount: 0 };
  }
  if (!resp.text) {
    return { provider: 'OpenAlex', status: 'error', items: [], invalidCount: 0 };
  }
  let data: {
    results?: Array<{
      id?: string;
      doi?: string;
      type?: string;
      title?: string;
      publication_year?: number;
      abstract_inverted_index?: Record<string, number[]>;
      authorships?: Array<{ author?: { display_name?: string } }>;
      primary_location?: {
        landing_page_url?: string;
        source?: { display_name?: string; type?: string };
      };
    }>;
  } | null = null;
  try {
    data = JSON.parse(resp.text);
  } catch {
    return { provider: 'OpenAlex', status: 'error', items: [], invalidCount: 0 };
  }
  const items = Array.isArray(data?.results) ? data!.results! : [];
  const results: VerifiedSource[] = [];
  let invalidCount = 0;
  for (const item of items) {
    const title = typeof item.title === 'string' ? stripHtmlTags(item.title) : '';
    const doi = normalizeDoi(item.doi);
    const landingPage =
      item.primary_location?.landing_page_url && !isApiRecordUrl(item.primary_location.landing_page_url)
        ? item.primary_location.landing_page_url.trim()
        : undefined;
    const originalUrl = landingPage && isSafeHttpUrl(landingPage) ? landingPage : undefined;
    const doiUrl = buildDoiUrl(doi);
    const candidateUrl = doiUrl || originalUrl || (item.id && !isApiRecordUrl(item.id) ? item.id : '');
    if (!title || !isSafeHttpUrl(candidateUrl)) {
      invalidCount += 1;
      continue;
    }
    const publisher = item.primary_location?.source?.display_name?.trim() || 'OpenAlex';
    const rawAuthors = Array.isArray(item.authorships)
      ? item.authorships
          .map((a) => (typeof a?.author?.display_name === 'string' ? a.author.display_name.trim() : ''))
          .filter(Boolean)
      : [];
    const authors = rawAuthors.length > 4 ? [...rawAuthors.slice(0, 4), 'et al.'] : rawAuthors;
    const oaType = (item.type || '').toLowerCase();
    const srcVenueType = (item.primary_location?.source?.type || '').toLowerCase();
    // Never treat the mere presence of a DOI as proof of peer review.
    const baseType: ResearchSourceType =
      oaType === 'preprint' || srcVenueType === 'repository'
        ? 'preprint'
        : oaType === 'report' || srcVenueType === 'other'
        ? 'institution'
        : srcVenueType === 'journal' ||
          srcVenueType === 'conference' ||
          srcVenueType === 'book series' ||
          oaType === 'journal-article' ||
          oaType === 'proceedings-article' ||
          oaType === 'conference-paper'
        ? 'peer_reviewed'
        : oaType === 'article' || oaType === 'review' || oaType === 'book-chapter' || oaType === 'book'
        ? isGenericPublisherName(publisher)
          ? 'preprint'
          : 'peer_reviewed'
        : 'web';
    const sourceType = classifyInstitution(candidateUrl, publisher, baseType);
    const yearStr = item.publication_year ? String(item.publication_year) : 'N/A';
    const candidate: VerifiedSource = {
      id: `src-${randomUUID()}`,
      title,
      publisher,
      year: isValidPubYear(yearStr) ? yearStr : 'N/A',
      url: candidateUrl,
      originalUrl,
      doiUrl,
      snippet: decodeOpenAlexAbstract(item.abstract_inverted_index),
      authors: authors.length > 0 ? authors : undefined,
      doi,
      sourceType,
      verified: true,
      authorityScore: computeAuthorityScore(candidateUrl, publisher, sourceType),
      providerRawType: oaType || srcVenueType || undefined,
      isGenericPublisher: isGenericPublisherName(publisher),
    };
    if (verifySourceRecord(candidate)) {
      results.push(candidate);
    } else {
      invalidCount += 1;
    }
  }
  return {
    provider: 'OpenAlex',
    status: results.length > 0 ? 'ok' : 'empty',
    items: results,
    invalidCount,
  };
}

async function fetchDoajProvider(query: string, limit: number): Promise<ProviderFetchResult> {
  const url = `https://doaj.org/api/search/articles/${encodeURIComponent(query)}?pageSize=${limit}`;
  const resp = await fetchWithStatus(url, 5500);
  if (resp.status === 429) {
    return { provider: 'DOAJ', status: 'rate_limited', items: [], invalidCount: 0 };
  }
  if (!resp.text) {
    return { provider: 'DOAJ', status: 'error', items: [], invalidCount: 0 };
  }
  let data: {
    results?: Array<{
      bibjson?: {
        title?: string;
        abstract?: string;
        year?: string;
        author?: Array<{ name?: string }>;
        journal?: { title?: string; publisher?: string };
        identifier?: Array<{ id?: string; type?: string }>;
        link?: Array<{ url?: string; type?: string }>;
      };
    }>;
  } | null = null;
  try {
    data = JSON.parse(resp.text);
  } catch {
    return { provider: 'DOAJ', status: 'error', items: [], invalidCount: 0 };
  }
  const items = Array.isArray(data?.results) ? data!.results! : [];
  const results: VerifiedSource[] = [];
  let invalidCount = 0;
  for (const item of items) {
    const b = item.bibjson;
    if (!b) {
      invalidCount += 1;
      continue;
    }
    const title = typeof b.title === 'string' ? stripHtmlTags(b.title) : '';
    const doiObj = Array.isArray(b.identifier)
      ? b.identifier.find((id) => (id?.type || '').toLowerCase() === 'doi')
      : undefined;
    const doi = normalizeDoi(doiObj?.id);
    const fulltextUrl = Array.isArray(b.link)
      ? b.link.find((l) => isSafeHttpUrl(l?.url))?.url
      : undefined;
    const doiUrl = buildDoiUrl(doi);
    const candidateUrl = doiUrl || fulltextUrl || '';
    if (!title || !isSafeHttpUrl(candidateUrl)) {
      invalidCount += 1;
      continue;
    }
    const publisher = (b.journal?.title || b.journal?.publisher || 'DOAJ Journal').trim();
    const rawAuthors = Array.isArray(b.author)
      ? b.author.map((a) => (typeof a?.name === 'string' ? stripHtmlTags(a.name) : '')).filter(Boolean)
      : [];
    const authors = rawAuthors.length > 4 ? [...rawAuthors.slice(0, 4), 'et al.'] : rawAuthors;
    const yearStr = typeof b.year === 'string' && isValidPubYear(b.year.trim()) ? b.year.trim() : 'N/A';
    const sourceType = classifyInstitution(candidateUrl, `${publisher} ${b.journal?.publisher || ''}`, 'peer_reviewed');
    const candidate: VerifiedSource = {
      id: `src-${randomUUID()}`,
      title,
      publisher,
      year: yearStr,
      url: candidateUrl,
      originalUrl: fulltextUrl && isSafeHttpUrl(fulltextUrl) ? fulltextUrl : undefined,
      doiUrl,
      snippet: stripHtmlTags(b.abstract || '').slice(0, 2000),
      authors: authors.length > 0 ? authors : undefined,
      doi,
      sourceType,
      verified: true,
      authorityScore: computeAuthorityScore(candidateUrl, publisher, sourceType) + 1,
      isGenericPublisher: isGenericPublisherName(publisher),
    };
    if (verifySourceRecord(candidate)) {
      results.push(candidate);
    } else {
      invalidCount += 1;
    }
  }
  return {
    provider: 'DOAJ',
    status: results.length > 0 ? 'ok' : 'empty',
    items: results,
    invalidCount,
  };
}

async function fetchEricProvider(query: string, limit: number): Promise<ProviderFetchResult> {
  const url = `https://api.ies.ed.gov/eric/?search=${encodeURIComponent(
    query
  )}&format=json&rows=${limit}&fields=id,title,author,publicationdateyear,source,publisher,description,url,isbn,peerreviewed,publicationtype,educationlevel`;
  const resp = await fetchWithStatus(url, 5500);
  if (resp.status === 429) {
    return { provider: 'ERIC', status: 'rate_limited', items: [], invalidCount: 0 };
  }
  if (!resp.text) {
    return { provider: 'ERIC', status: 'error', items: [], invalidCount: 0 };
  }
  let data: {
    response?: {
      docs?: Array<{
        id?: string;
        title?: string;
        author?: string[];
        publicationdateyear?: number | string;
        source?: string;
        publisher?: string;
        description?: string;
        url?: string;
        isbn?: string[];
        peerreviewed?: string;
        publicationtype?: string[];
        educationlevel?: string[];
      }>;
    };
  } | null = null;
  try {
    data = JSON.parse(resp.text);
  } catch {
    return { provider: 'ERIC', status: 'error', items: [], invalidCount: 0 };
  }
  const items = Array.isArray(data?.response?.docs) ? data!.response!.docs! : [];
  const results: VerifiedSource[] = [];
  let invalidCount = 0;
  for (const item of items) {
    const title = typeof item.title === 'string' ? stripHtmlTags(item.title) : '';
    const ericId = typeof item.id === 'string' ? item.id.trim() : '';
    const doi = normalizeDoi(item.url);
    const doiUrl = buildDoiUrl(doi);
    const ericRecordUrl = ericId ? `https://eric.ed.gov/?id=${encodeURIComponent(ericId)}` : undefined;
    const rawOriginalUrl =
      isSafeHttpUrl(item.url) && !/^https?:\/\/(?:dx\.)?doi\.org\//i.test(item.url)
        ? item.url.replace(/^http:\/\//i, (m) => (/eric\.ed\.gov/i.test(item.url || '') ? 'https://' : m))
        : ericRecordUrl;
    const candidateUrl = doiUrl || rawOriginalUrl || '';
    if (!title || !isSafeHttpUrl(candidateUrl)) {
      invalidCount += 1;
      continue;
    }
    const rawPub = (item.source || item.publisher || 'ERIC (U.S. Dept. of Education)').trim();
    const publisher = stripHtmlTags(rawPub.split('.')[0] || rawPub).slice(0, 120);
    const rawAuthors = Array.isArray(item.author)
      ? item.author.map((a) => stripHtmlTags(String(a))).filter(Boolean)
      : [];
    const authors = rawAuthors.length > 4 ? [...rawAuthors.slice(0, 4), 'et al.'] : rawAuthors;
    const yearStr = item.publicationdateyear ? String(item.publicationdateyear).trim() : 'N/A';
    const pubTypes = Array.isArray(item.publicationtype)
      ? item.publicationtype.join(' ').toLowerCase()
      : '';
    const eduLevels = Array.isArray(item.educationlevel)
      ? item.educationlevel.map((e) => String(e).trim()).filter(Boolean)
      : undefined;
    const isbn = Array.isArray(item.isbn)
      ? item.isbn.map((x) => String(x).trim()).filter(Boolean)
      : undefined;
    const baseType: ResearchSourceType =
      item.peerreviewed === 'T'
        ? 'peer_reviewed'
        : pubTypes.includes('report') || pubTypes.includes('guide') || pubTypes.includes('official')
        ? 'institution'
        : 'institution';
    const sourceType = classifyInstitution(candidateUrl, `${publisher} ${item.publisher || ''}`, baseType);
    const candidate: VerifiedSource = {
      id: `src-${randomUUID()}`,
      title,
      publisher,
      year: isValidPubYear(yearStr) ? yearStr : 'N/A',
      url: candidateUrl,
      originalUrl: rawOriginalUrl,
      doiUrl,
      snippet: stripHtmlTags(item.description || '').slice(0, 2000),
      authors: authors.length > 0 ? authors : undefined,
      doi,
      sourceType,
      verified: true,
      authorityScore: computeAuthorityScore(candidateUrl, publisher, sourceType) + (item.peerreviewed === 'T' ? 2 : 1),
      providerRawType: pubTypes || undefined,
      educationLevels: eduLevels && eduLevels.length > 0 ? eduLevels : undefined,
      isbn: isbn && isbn.length > 0 ? isbn : undefined,
      isGenericPublisher: isGenericPublisherName(publisher),
    };
    if (verifySourceRecord(candidate)) {
      results.push(candidate);
    } else {
      invalidCount += 1;
    }
  }
  return {
    provider: 'ERIC',
    status: results.length > 0 ? 'ok' : 'empty',
    items: results,
    invalidCount,
  };
}

async function fetchSemanticScholarProvider(query: string, limit: number): Promise<ProviderFetchResult> {
  const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(
    query
  )}&limit=${limit}&fields=title,authors,year,venue,abstract,externalIds,url,publicationTypes`;
  const resp = await fetchWithStatus(url, 5000);
  if (resp.status === 429) {
    return { provider: 'Semantic Scholar', status: 'rate_limited', items: [], invalidCount: 0 };
  }
  if (!resp.text) {
    return { provider: 'Semantic Scholar', status: 'error', items: [], invalidCount: 0 };
  }
  let data: {
    data?: Array<{
      title?: string;
      year?: number;
      venue?: string;
      abstract?: string;
      url?: string;
      authors?: Array<{ name?: string }>;
      externalIds?: { DOI?: string; ArXiv?: string };
      publicationTypes?: string[];
    }>;
  } | null = null;
  try {
    data = JSON.parse(resp.text);
  } catch {
    return { provider: 'Semantic Scholar', status: 'error', items: [], invalidCount: 0 };
  }
  const items = Array.isArray(data?.data) ? data!.data! : [];
  const results: VerifiedSource[] = [];
  let invalidCount = 0;
  for (const item of items) {
    const title = typeof item.title === 'string' ? stripHtmlTags(item.title) : '';
    const doi = normalizeDoi(item.externalIds?.DOI);
    const doiUrl = buildDoiUrl(doi);
    const originalUrl =
      item.externalIds?.ArXiv
        ? `https://arxiv.org/abs/${item.externalIds.ArXiv}`
        : isSafeHttpUrl(item.url)
        ? item.url
        : undefined;
    const candidateUrl = doiUrl || originalUrl || '';
    if (!title || !isSafeHttpUrl(candidateUrl)) {
      invalidCount += 1;
      continue;
    }
    const publisher = (item.venue || 'Semantic Scholar').trim();
    const rawAuthors = Array.isArray(item.authors)
      ? item.authors.map((a) => (typeof a?.name === 'string' ? a.name.trim() : '')).filter(Boolean)
      : [];
    const authors = rawAuthors.length > 4 ? [...rawAuthors.slice(0, 4), 'et al.'] : rawAuthors;
    const yearStr = item.year ? String(item.year) : 'N/A';
    const pubTypes = Array.isArray(item.publicationTypes)
      ? item.publicationTypes.join(' ').toLowerCase()
      : '';
    // Never treat the mere presence of a DOI as proof of peer review.
    const baseType: ResearchSourceType =
      item.externalIds?.ArXiv && !pubTypes.includes('journal')
        ? 'preprint'
        : pubTypes.includes('journal') || pubTypes.includes('conference') || pubTypes.includes('review')
        ? 'peer_reviewed'
        : 'preprint';
    const sourceType = classifyInstitution(candidateUrl, publisher, baseType);
    const candidate: VerifiedSource = {
      id: `src-${randomUUID()}`,
      title,
      publisher,
      year: isValidPubYear(yearStr) ? yearStr : 'N/A',
      url: candidateUrl,
      originalUrl,
      doiUrl,
      snippet: stripHtmlTags(item.abstract || '').slice(0, 2000),
      authors: authors.length > 0 ? authors : undefined,
      doi,
      sourceType,
      verified: true,
      authorityScore: computeAuthorityScore(candidateUrl, publisher, sourceType),
      providerRawType: pubTypes || undefined,
      isGenericPublisher: isGenericPublisherName(publisher),
    };
    if (verifySourceRecord(candidate)) {
      results.push(candidate);
    } else {
      invalidCount += 1;
    }
  }
  return {
    provider: 'Semantic Scholar',
    status: results.length > 0 ? 'ok' : 'empty',
    items: results,
    invalidCount,
  };
}

async function fetchEuropePmcProvider(query: string, limit: number): Promise<ProviderFetchResult> {
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(
    query
  )}&format=json&pageSize=${limit}`;
  const resp = await fetchWithStatus(url, 4500);
  if (resp.status === 429) {
    return { provider: 'Europe PMC', status: 'rate_limited', items: [], invalidCount: 0 };
  }
  if (!resp.text) {
    return { provider: 'Europe PMC', status: 'error', items: [], invalidCount: 0 };
  }
  let items: VerifiedSource[] = [];
  let invalidCount = 0;
  try {
    const data = JSON.parse(resp.text) as {
      resultList?: {
        result?: Array<{
          title?: string;
          authorString?: string;
          journalTitle?: string;
          pubYear?: string;
          doi?: string;
          pmid?: string;
          pmcid?: string;
          abstractText?: string;
        }>;
      };
    };
    const rawList = Array.isArray(data?.resultList?.result) ? data.resultList.result : [];
    for (const item of rawList) {
      const title = typeof item.title === 'string' ? stripHtmlTags(item.title).replace(/\.$/, '') : '';
      const doi = normalizeDoi(item.doi);
      const doiUrl = buildDoiUrl(doi);
      const originalUrl = item.pmcid
        ? `https://europepmc.org/article/PMC/${item.pmcid}`
        : item.pmid
        ? `https://europepmc.org/article/MED/${item.pmid}`
        : undefined;
      const candidateUrl = doiUrl || originalUrl || '';
      if (!title || !isSafeHttpUrl(candidateUrl)) {
        invalidCount += 1;
        continue;
      }
      const publisher = item.journalTitle?.trim() || 'Europe PMC';
      const rawAuthors = typeof item.authorString === 'string'
        ? item.authorString.split(',').map((a) => a.trim().replace(/\.$/, '')).filter(Boolean)
        : [];
      const authors = rawAuthors.length > 4 ? [...rawAuthors.slice(0, 4), 'et al.'] : rawAuthors;
      const yearStr = item.pubYear && isValidPubYear(item.pubYear) ? item.pubYear : 'N/A';
      const sourceType = classifyInstitution(candidateUrl, publisher, 'peer_reviewed');
      const candidate: VerifiedSource = {
        id: `src-${randomUUID()}`,
        title,
        publisher,
        year: yearStr,
        url: candidateUrl,
        originalUrl,
        doiUrl,
        snippet: stripHtmlTags(item.abstractText || '').slice(0, 2000),
        authors: authors.length > 0 ? authors : undefined,
        doi,
        sourceType,
        verified: true,
        authorityScore: computeAuthorityScore(candidateUrl, publisher, sourceType) + 1,
        isGenericPublisher: isGenericPublisherName(publisher),
      };
      if (verifySourceRecord(candidate)) {
        items.push(candidate);
      } else {
        invalidCount += 1;
      }
    }
  } catch {
    return { provider: 'Europe PMC', status: 'error', items: [], invalidCount: 0 };
  }
  return {
    provider: 'Europe PMC',
    status: items.length > 0 ? 'ok' : 'empty',
    items,
    invalidCount,
  };
}

async function fetchArxivProvider(query: string, limit: number): Promise<ProviderFetchResult> {
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(
    query
  )}&max_results=${limit}`;
  const resp = await fetchWithStatus(url, 5000);
  if (resp.status === 429) {
    return { provider: 'arXiv', status: 'rate_limited', items: [], invalidCount: 0 };
  }
  if (!resp.text) {
    return { provider: 'arXiv', status: 'error', items: [], invalidCount: 0 };
  }
  const entries = resp.text.split('<entry>').slice(1);
  const results: VerifiedSource[] = [];
  let invalidCount = 0;
  for (const entry of entries) {
    const idMatch = entry.match(/<id>([\s\S]*?)<\/id>/i);
    const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/i);
    const summaryMatch = entry.match(/<summary>([\s\S]*?)<\/summary>/i);
    const pubMatch = entry.match(/<published>(\d{4})/i);
    const authorMatches = Array.from(entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/gi))
      .map((m) => stripHtmlTags(m[1] || ''))
      .filter(Boolean);
    const authors = authorMatches.length > 4 ? [...authorMatches.slice(0, 4), 'et al.'] : authorMatches;
    const rawId = idMatch?.[1]?.trim().replace(/^http:/i, 'https:') ?? '';
    const title = stripHtmlTags(titleMatch?.[1] ?? '');
    if (!title || !isSafeHttpUrl(rawId)) {
      invalidCount += 1;
      continue;
    }
    const candidate: VerifiedSource = {
      id: `src-${randomUUID()}`,
      title,
      publisher: 'arXiv',
      year: pubMatch?.[1] && isValidPubYear(pubMatch[1]) ? pubMatch[1] : 'N/A',
      url: rawId,
      snippet: stripHtmlTags(summaryMatch?.[1] ?? '').slice(0, 2000),
      authors: authors.length > 0 ? authors : undefined,
      sourceType: 'preprint',
      originalUrl: rawId,
      verified: true,
      authorityScore: computeAuthorityScore(rawId, 'arXiv', 'preprint'),
    };
    if (verifySourceRecord(candidate)) {
      results.push(candidate);
    } else {
      invalidCount += 1;
    }
  }
  return {
    provider: 'arXiv',
    status: results.length > 0 ? 'ok' : 'empty',
    items: results,
    invalidCount,
  };
}

async function fetchWorldBankProvider(
  query: string,
  limit: number,
  dateRange?: DateRangeSpec
): Promise<ProviderFetchResult> {
  let url = `https://search.worldbank.org/api/v2/wds?format=json&qterm=${encodeURIComponent(
    query
  )}&rows=${limit}`;
  if (dateRange?.startYear) {
    url += `&strdate=${dateRange.startYear}-01-01`;
  }
  if (dateRange?.endYear) {
    url += `&enddate=${dateRange.endYear}-12-31`;
  }
  const resp = await fetchWithStatus(url, 5500);
  if (resp.status === 429) {
    return { provider: 'World Bank', status: 'rate_limited', items: [], invalidCount: 0 };
  }
  if (!resp.text) {
    return { provider: 'World Bank', status: 'error', items: [], invalidCount: 0 };
  }
  let data: {
    documents?: Record<
      string,
      {
        id?: string;
        display_title?: string;
        docdt?: string;
        docty?: string;
        url?: string;
        repnb?: string;
        authors?: Record<string, { author?: string }>;
        abstracts?: { 'cdata!'?: string };
      }
    >;
  } | null = null;
  try {
    data = JSON.parse(resp.text);
  } catch {
    return { provider: 'World Bank', status: 'error', items: [], invalidCount: 0 };
  }
  const docs = Object.values(data?.documents || {}).filter(
    (d) => d && typeof d === 'object' && typeof d.id === 'string'
  );
  const results: VerifiedSource[] = [];
  let invalidCount = 0;
  for (const item of docs) {
    const title = typeof item.display_title === 'string' ? stripHtmlTags(item.display_title) : '';
    const rawUrl = typeof item.url === 'string' ? item.url.trim().replace(/^http:\/\//i, 'https://') : '';
    if (!title || !isSafeHttpUrl(rawUrl)) {
      invalidCount += 1;
      continue;
    }
    const yearMatch = typeof item.docdt === 'string' ? item.docdt.match(/^(\d{4})/) : null;
    const yearStr = yearMatch && isValidPubYear(yearMatch[1]) ? yearMatch[1] : 'N/A';
    const rawAuthors = item.authors && typeof item.authors === 'object'
      ? Object.values(item.authors)
          .map((a) => (typeof a?.author === 'string' ? stripHtmlTags(a.author) : ''))
          .filter(Boolean)
      : [];
    const authors = rawAuthors.length > 4 ? [...rawAuthors.slice(0, 4), 'et al.'] : rawAuthors;
    const publisher = item.docty
      ? `World Bank (${stripHtmlTags(item.docty)})`
      : 'World Bank';
    const abstractText = item.abstracts?.['cdata!'] ? stripHtmlTags(item.abstracts['cdata!']).slice(0, 2000) : '';
    const candidate: VerifiedSource = {
      id: `src-${randomUUID()}`,
      title,
      publisher,
      year: yearStr,
      url: rawUrl,
      originalUrl: rawUrl,
      snippet: abstractText,
      authors: authors.length > 0 ? authors : undefined,
      sourceType: 'institution',
      verified: true,
      authorityScore: computeAuthorityScore(rawUrl, publisher, 'institution') + 1,
    };
    if (verifySourceRecord(candidate)) {
      results.push(candidate);
    } else {
      invalidCount += 1;
    }
  }
  return {
    provider: 'World Bank',
    status: results.length > 0 ? 'ok' : 'empty',
    items: results,
    invalidCount,
  };
}

async function fetchWikipediaProvider(query: string, useArabic: boolean, limit: number): Promise<ProviderFetchResult> {
  const items = await fetchWikipediaSources(query, useArabic, limit);
  for (const s of items) {
    s.sourceType = 'encyclopedia';
    s.isWikipedia = true;
    s.authorityScore = 0;
  }
  return {
    provider: useArabic ? 'Wikipedia (AR)' : 'Wikipedia (EN)',
    status: items.length > 0 ? 'ok' : 'empty',
    items,
    invalidCount: 0,
  };
}



function parseCrossrefMessage(msg: {
  DOI?: string;
  type?: string;
  abstract?: string;
  title?: string[];
  author?: Array<{ given?: string; family?: string; name?: string }>;
  published?: { 'date-parts'?: number[][] };
  'published-print'?: { 'date-parts'?: number[][] };
  'published-online'?: { 'date-parts'?: number[][] };
  issued?: { 'date-parts'?: number[][] };
  'container-title'?: string[];
  URL?: string;
}): CrossrefWorkMetadata {
  const regYear =
    msg?.published?.['date-parts']?.[0]?.[0] ??
    msg?.['published-print']?.['date-parts']?.[0]?.[0] ??
    msg?.['published-online']?.['date-parts']?.[0]?.[0] ??
    msg?.issued?.['date-parts']?.[0]?.[0];
  return {
    doi: normalizeDoi(msg?.DOI),
    type: typeof msg?.type === 'string' ? msg.type.toLowerCase() : undefined,
    abstract: typeof msg?.abstract === 'string' ? stripHtmlTags(msg.abstract).slice(0, 2000) : undefined,
    title: Array.isArray(msg?.title) ? stripHtmlTags(msg.title[0] || '') : undefined,
    authors: Array.isArray(msg?.author)
      ? msg.author
          .map((a) => [a.given, a.family].filter(Boolean).join(' ').trim() || (a.name || '').trim())
          .filter(Boolean)
      : undefined,
    year: regYear ? String(regYear) : undefined,
    containerTitle: Array.isArray(msg?.['container-title']) ? msg['container-title'][0] : undefined,
    url: typeof msg?.URL === 'string' ? msg.URL : undefined,
  };
}

function applyCrossrefEnrichment(src: VerifiedSource, meta: CrossrefWorkMetadata): void {
  if (meta.url && isSafeHttpUrl(meta.url) && !src.originalUrl) {
    src.originalUrl = meta.url;
  }
  // Preserve structured Crossref type (e.g. edited-book, book, book-chapter, journal-article)
  if (meta.type) {
    src.providerRawType = src.providerRawType
      ? `${src.providerRawType} ${meta.type}`
      : meta.type;
  }
  // Enrich abstract if Crossref carries a richer abstract (e.g. including post-exclusion final sample size)
  if (meta.abstract && meta.abstract.length > 80) {
    if (!src.snippet || meta.abstract.length > src.snippet.length + 60) {
      src.snippet = meta.abstract.slice(0, 2000);
    } else if (
      /\b(exclud|valid|final sample|usable)\b/i.test(meta.abstract) &&
      !/\b(exclud|valid|final sample|usable)\b/i.test(src.snippet)
    ) {
      src.snippet = `${src.snippet} ${meta.abstract}`.slice(0, 2000);
    }
  }
}

const CROSSREF_TOTAL_BUDGET_MS = SERVER_CONFIG.crossrefTotalBudgetMs;

async function fetchCrossrefWithRetry(
  url: string,
  timeoutMs: number,
  deadlineAt?: number
): Promise<{ status: number; text: string | null }> {
  const remainingFirst = deadlineAt ? deadlineAt - Date.now() : timeoutMs;
  if (remainingFirst < 600) {
    return { status: 0, text: null };
  }
  const first = await fetchWithStatus(url, Math.min(timeoutMs, remainingFirst));
  if (first.status !== 429) return first;

  const backoffMs = 650;
  const remainingAfter = deadlineAt ? deadlineAt - Date.now() : timeoutMs + backoffMs;
  if (remainingAfter < backoffMs + 600) {
    return first;
  }
  await new Promise((resolve) => setTimeout(resolve, backoffMs));
  const remainingRetry = deadlineAt ? deadlineAt - Date.now() : timeoutMs;
  if (remainingRetry < 600) {
    return first;
  }
  return fetchWithStatus(url, Math.min(timeoutMs, remainingRetry));
}

async function verifySingleDoiWithCrossref(
  src: VerifiedSource,
  deadlineAt?: number
): Promise<void> {
  if (!src.doi) return;
  const key = src.doi.toLowerCase();
  const cached = crossrefCache.get(key);
  let status: DoiVerificationStatus;
  let meta: CrossrefWorkMetadata | undefined;

  if (cached) {
    status = cached.status;
    meta = cached.meta;
  } else {
    if (deadlineAt && deadlineAt - Date.now() < 800) {
      src.doiVerification = 'unavailable';
      return;
    }
    const fetched = await crossrefVerifyDedup.run(key, async (): Promise<CrossrefCacheRecord> => {
      const resp = await fetchCrossrefWithRetry(
        `https://api.crossref.org/works/${encodeURIComponent(src.doi!)}`,
        5500,
        deadlineAt
      );
      if (resp.status === 404) {
        const record: CrossrefCacheRecord = { status: 'not_found' };
        crossrefCache.set(key, record, SERVER_CONFIG.caches.crossrefNotFoundTtlMs);
        return record;
      }
      if (!resp.text) {
        return { status: 'unavailable' };
      }
      try {
        const parsed = JSON.parse(resp.text) as { message?: Parameters<typeof parseCrossrefMessage>[0] };
        if (!parsed?.message) {
          return { status: 'unavailable' };
        }
        const parsedMeta = parseCrossrefMessage(parsed.message);
        const record: CrossrefCacheRecord = { status: 'verified_match', meta: parsedMeta };
        crossrefCache.set(key, record, SERVER_CONFIG.caches.crossrefHitTtlMs);
        return record;
      } catch {
        return { status: 'unavailable' };
      }
    });
    status = fetched.status;
    meta = fetched.meta;
  }

  if (status === 'not_found') {
    src.doiVerification = 'not_found';
    src.uncertainFields = Array.from(new Set([...(src.uncertainFields || []), 'doi']));
    return;
  }
  if (status === 'unavailable' || !meta) {
    src.doiVerification = 'unavailable';
    return;
  }

  applyCrossrefEnrichment(src, meta);
  const check = verifyDoiMetadataMatch(src, meta);
  src.doiVerification = check.status;
  if (check.mismatchFields.length > 0) {
    src.doiMismatchFields = check.mismatchFields;
    src.uncertainFields = Array.from(
      new Set([...(src.uncertainFields || []), ...check.mismatchFields])
    );
  }
}

/**
 * Attempts to recover a missing DOI (e.g. from ERIC records that omit the DOI field)
 * via Crossref bibliographic title search. Attaches a DOI ONLY when the candidate passes
 * isStrictDoiRecoveryMatch() (type, title, authors/journal corroboration, and year) — never guesses.
 */
async function recoverMissingDoiWithCrossref(
  src: VerifiedSource,
  deadlineAt?: number
): Promise<void> {
  if (src.doi || !src.title || src.title.trim().length < 12) return;
  if (src.sourceType !== 'peer_reviewed' && !/journal/i.test(src.providerRawType || '')) return;

  const cacheKey = `${src.title.toLowerCase().trim()}|${src.year}`;
  let matchedMeta: CrossrefWorkMetadata | undefined;
  const cached = doiRecoveryCache.get(cacheKey);

  if (cached) {
    matchedMeta = cached.meta;
  } else {
    if (deadlineAt && deadlineAt - Date.now() < 1500) {
      return;
    }
    const recovered = await doiRecoveryDedup.run(cacheKey, async () => {
      const queryStr = [src.title, src.authors?.[0] || ''].filter(Boolean).join(' ').slice(0, 220);
      const resp = await fetchCrossrefWithRetry(
        `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(queryStr)}&rows=3&select=DOI,title,author,published,published-print,published-online,issued,container-title,type,URL,abstract`,
        9000,
        deadlineAt
      );
      if (!resp.text) return null;
      try {
        const parsed = JSON.parse(resp.text) as {
          message?: { items?: Array<Parameters<typeof parseCrossrefMessage>[0]> };
        };
        const items = Array.isArray(parsed?.message?.items) ? parsed.message.items : [];
        let found: CrossrefWorkMetadata | undefined;
        for (const item of items) {
          const meta = parseCrossrefMessage(item);
          if (isStrictDoiRecoveryMatch(src, meta)) {
            found = meta;
            break;
          }
        }
        doiRecoveryCache.set(cacheKey, { meta: found }, SERVER_CONFIG.caches.doiRecoveryTtlMs);
        return { meta: found };
      } catch {
        return null;
      }
    });
    if (!recovered) return;
    matchedMeta = recovered.meta;
  }

  if (matchedMeta?.doi) {
    if (!src.originalUrl && src.url && !/^https?:\/\/(?:dx\.)?doi\.org\//i.test(src.url)) {
      src.originalUrl = src.url;
    }
    src.doi = matchedMeta.doi;
    src.doiUrl = buildDoiUrl(matchedMeta.doi);
    src.doiVerification = 'verified_match';
    src.doiRecovered = true;
    applyCrossrefEnrichment(src, matchedMeta);
    if (src.missingFields) {
      const remaining = src.missingFields.filter((f) => f !== 'doi');
      src.missingFields = remaining.length > 0 ? remaining : undefined;
    }
  }
}

async function verifySourcesDoiMetadata(
  sources: VerifiedSource[],
  totalBudgetMs = CROSSREF_TOTAL_BUDGET_MS
): Promise<void> {
  if (sources.length === 0) return;
  const deadlineAt = Date.now() + totalBudgetMs;
  const concurrency = 2;
  let nextIdx = 0;
  const worker = async () => {
    while (nextIdx < sources.length) {
      if (Date.now() >= deadlineAt - 600) {
        break;
      }
      const idx = nextIdx++;
      const s = sources[idx];
      try {
        if (s.doi) {
          await verifySingleDoiWithCrossref(s, deadlineAt);
        } else {
          await recoverMissingDoiWithCrossref(s, deadlineAt);
        }
      } catch {
        // Keep source intact on individual Crossref verification failure
      }
      if (nextIdx < sources.length && deadlineAt - Date.now() > 800) {
        await new Promise((resolve) => setTimeout(resolve, 180));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, sources.length) }, () => worker()));
}

async function retrieveVerifiedSources(
  rawQuery: string,
  scope: string,
  depth: 'brief' | 'deep',
  replyInArabic: boolean
): Promise<{ sources: VerifiedSource[]; diagnostics: SourceDiagnostics; dateRange: DateRangeSpec; queryProfile: QueryProfile }> {
  const academicMode = isAcademicQueryText(rawQuery, scope);
  const dateRange = parseRequestedDateRange(rawQuery);
  const domain = detectResearchDomain(rawQuery, scope);
  const queryProfile = analyzeQueryConstraints(rawQuery, scope);
  const { primary, secondary, englishBridge } = expandAcademicQueries(rawQuery, replyInArabic);
  const allQueriesTried: string[] = [];
  const trackQuery = (q: string) => {
    if (q && !allQueriesTried.includes(q)) allQueriesTried.push(q);
  };

  const found = emptyBuckets();
  const rejected = {
    total: 0,
    unrelated: 0,
    lowQualityOrWiki: 0,
    invalidMetadata: 0,
    duplicate: 0,
  };
  let providerInvalidTotal = 0;
  const providerMap = new Map<string, { name: string; status: 'ok' | 'rate_limited' | 'error' | 'empty'; count: number }>();
  const recordProvider = (r: ProviderFetchResult) => {
    const prev = providerMap.get(r.provider);
    const mergedStatus: 'ok' | 'rate_limited' | 'error' | 'empty' =
      r.status === 'ok' || prev?.status === 'ok'
        ? 'ok'
        : r.status === 'rate_limited' || prev?.status === 'rate_limited'
        ? 'rate_limited'
        : r.status === 'error' || prev?.status === 'error'
        ? 'error'
        : 'empty';
    providerMap.set(r.provider, {
      name: r.provider,
      status: mergedStatus,
      count: (prev?.count ?? 0) + r.items.length,
    });
    providerInvalidTotal += r.invalidCount;
  };

  if (primary.length === 0) {
    return {
      sources: [],
      dateRange,
      queryProfile,
      diagnostics: {
        discoveredTotal: 0,
        found,
        accepted: emptyBuckets(),
        rejected,
        providers: [],
        queriesTried: [],
        academicEvidenceSufficient: false,
      },
    };
  }

  const maxSources = depth === 'deep' ? 7 : 3;
  const queryTokens = tokenizeKeywords(rawQuery);
  // Build English bridge tokens too when scoring cross-language academic works (e.g. AR query matching World Bank/DOAJ EN study)
  const bridgeTokens = replyInArabic ? tokenizeKeywords(englishBridge.join(' ')) : [];
  const matchTokens = Array.from(new Set([...queryTokens, ...bridgeTokens]));

  const isEducationQuery = domain.isEducationFocus;
  const isEmploymentQuery = domain.isEmploymentFocus;
  const isHealthQuery = domain.isHealthFocus;
  const isHistoricalQuery = dateRange.isHistorical;

  const rawCollected: VerifiedSource[] = [];

  const ingestResults = (outcomes: PromiseSettledResult<ProviderFetchResult>[]) => {
    for (const outcome of outcomes) {
      if (outcome.status !== 'fulfilled') continue;
      const res = outcome.value;
      recordProvider(res);
      for (const src of res.items) {
        src.providers = [res.provider];
        rawCollected.push(src);
      }
    }
  };

  const doajDateClause =
    !isHistoricalQuery && dateRange.startYear && dateRange.endYear
      ? ` AND bibjson.year:[${dateRange.startYear} TO ${dateRange.endYear}]`
      : '';

  // --- Wave 1: Domain-appropriate multi-provider retrieval ---
  const wave1: Array<Promise<ProviderFetchResult>> = [];
  const mainQuery = primary[0];
  trackQuery(mainQuery);

  if (isEmploymentQuery) {
    const laborEnQ = !replyInArabic
      ? mainQuery
      : englishBridge[0] || 'artificial intelligence employment labor market';
    trackQuery(laborEnQ);
    // Prioritize World Bank institutional labor/economic reports + DOAJ (recent + unrestricted)
    wave1.push(fetchWorldBankProvider(laborEnQ, depth === 'deep' ? 6 : 3, dateRange.explicit ? dateRange : undefined));
    wave1.push(fetchDoajProvider(`${laborEnQ}${doajDateClause}`, depth === 'deep' ? 6 : 3));
    if (replyInArabic) {
      wave1.push(fetchDoajProvider(mainQuery, depth === 'deep' ? 5 : 2));
    }
    if (Date.now() >= openAlexCooldownUntil) {
      wave1.push(fetchOpenAlexProvider(laborEnQ, depth === 'deep' ? 6 : 3));
    } else {
      recordProvider({ provider: 'OpenAlex', status: 'rate_limited', items: [], invalidCount: 0 });
    }
    if (depth === 'deep' || academicMode) {
      wave1.push(fetchArxivProvider(`${laborEnQ}`, depth === 'deep' ? 3 : 2));
    }
  } else {
    wave1.push(fetchDoajProvider(`${mainQuery}${doajDateClause}`, depth === 'deep' ? 6 : 3));
    if (Date.now() >= openAlexCooldownUntil) {
      wave1.push(fetchOpenAlexProvider(mainQuery, depth === 'deep' ? 6 : 3));
    } else {
      recordProvider({ provider: 'OpenAlex', status: 'rate_limited', items: [], invalidCount: 0 });
    }
    if (isEducationQuery && !replyInArabic) {
      wave1.push(fetchEricProvider(mainQuery, depth === 'deep' ? 5 : 2));
      if (!isHistoricalQuery) {
        const yStart = dateRange.startYear ?? 2022;
        const yEnd = dateRange.endYear ?? 2026;
        wave1.push(fetchEricProvider(`(${mainQuery}) AND publicationdateyear:[${yStart} TO ${yEnd}]`, depth === 'deep' ? 5 : 3));
      }
    } else if (isEducationQuery && replyInArabic && englishBridge[0]) {
      trackQuery(englishBridge[0]);
      wave1.push(fetchEricProvider(englishBridge[0], depth === 'deep' ? 4 : 2));
      if (!isHistoricalQuery) {
        const yStart = dateRange.startYear ?? 2022;
        const yEnd = dateRange.endYear ?? 2026;
        wave1.push(fetchEricProvider(`(${englishBridge[0]}) AND publicationdateyear:[${yStart} TO ${yEnd}]`, depth === 'deep' ? 5 : 2));
      }
      wave1.push(fetchDoajProvider(englishBridge[0], 4));
      // When the query is strictly constrained, also probe the broader English bridge query so ORBIT
      // can provide best-available contextual/supporting studies if zero direct constrained papers exist.
      if (queryProfile.hasStrictConstraints && englishBridge[1]) {
        trackQuery(englishBridge[1]);
        wave1.push(fetchEricProvider(englishBridge[1], depth === 'deep' ? 4 : 2));
        wave1.push(fetchDoajProvider(englishBridge[1], 3));
      }
    }
    if (!replyInArabic && isHealthQuery) {
      wave1.push(fetchEuropePmcProvider(mainQuery, depth === 'deep' ? 5 : 2));
    }
    if (!replyInArabic && (depth === 'deep' || academicMode || scope === 'technical')) {
      wave1.push(fetchArxivProvider(mainQuery, depth === 'deep' ? 3 : 2));
    }
  }

  // Wikipedia is ONLY queried for brief non-academic lookups—never for academic Deep Dive
  if (depth === 'brief' && !academicMode) {
    wave1.push(fetchWikipediaProvider(mainQuery, replyInArabic, 2));
  }

  ingestResults(await Promise.allSettled(wave1));

  // Count how many direct/supporting authoritative unique candidates we have after Wave 1
  const countStrongAfterDedup = () => {
    const { unique } = deduplicateAndReconcileSources(rawCollected);
    return unique.filter((s) => {
      if (s.sourceType !== 'peer_reviewed' && s.sourceType !== 'institution') return false;
      const sem = scoreSemanticRelevance(s, rawQuery, scope, matchTokens, dateRange);
      return sem.score > 0 && !sem.domainMismatch && sem.tier !== 'contextual';
    }).length;
  };

  // --- Wave 2: Alternative synonym queries & fallback academic providers if insufficient ---
  if (depth === 'deep' && countStrongAfterDedup() < 4) {
    const wave2: Array<Promise<ProviderFetchResult>> = [];
    const altQueries = isEmploymentQuery
      ? [...englishBridge, ...secondary, ...primary.slice(1)]
      : [...secondary, ...primary.slice(1)];
    for (const altQ of Array.from(new Set(altQueries)).slice(0, 3)) {
      trackQuery(altQ);
      wave2.push(fetchDoajProvider(altQ, 5));
      if (isEmploymentQuery && !/[\u0600-\u06FF]/.test(altQ)) {
        wave2.push(fetchWorldBankProvider(altQ, 5));
      }
      if (isEducationQuery && !/[\u0600-\u06FF]/.test(altQ)) {
        wave2.push(fetchEricProvider(altQ, 5));
      }
      if (Date.now() >= openAlexCooldownUntil) {
        wave2.push(fetchOpenAlexProvider(altQ, 4));
      }
    }
    if (isEducationQuery) {
      const unescoQ = !replyInArabic ? `${mainQuery} UNESCO OECD` : englishBridge[1] || 'artificial intelligence education UNESCO OECD';
      trackQuery(unescoQ);
      wave2.push(fetchEricProvider(unescoQ, 4));
      if (Date.now() >= openAlexCooldownUntil) {
        wave2.push(fetchOpenAlexProvider(unescoQ, 3));
      }
    }
    if (countStrongAfterDedup() < 3 && (!replyInArabic || englishBridge[0])) {
      const s2Q = !replyInArabic ? mainQuery : englishBridge[0];
      wave2.push(fetchSemanticScholarProvider(s2Q, 5));
    }
    if (wave2.length > 0) {
      ingestResults(await Promise.allSettled(wave2));
    }
  }

  // Strict cross-provider deduplication by normalized DOI -> normalized URL -> title similarity
  const { unique: dedupedSources, stats: dedupStats } = deduplicateAndReconcileSources(rawCollected);
  rejected.duplicate = dedupStats.duplicateCount;
  rejected.invalidMetadata = providerInvalidTotal + dedupStats.invalidCount;
  const discoveredTotal = rawCollected.length + providerInvalidTotal;

  const tierRank = (t: EvidenceTier) => (t === 'direct' ? 3 : t === 'supporting' ? 2 : 1);
  const candidates: Array<{
    src: VerifiedSource;
    totalScore: number;
    relScore: number;
    tier: EvidenceTier;
  }> = [];

  for (const src of dedupedSources) {
    // Count UNIQUE valid records discovered after deduplication
    bumpBucket(found, src.sourceType);
    if (src.isWikipedia || /wikipedia\.org/i.test(src.url)) {
      src.sourceType = 'encyclopedia';
      src.isWikipedia = true;
      if (depth === 'deep' && academicMode) {
        rejected.lowQualityOrWiki += 1;
        continue;
      }
    }
    const sem = scoreSemanticRelevance(src, rawQuery, scope, matchTokens, dateRange);
    if (sem.score <= 0 || sem.domainMismatch || sem.tier === 'excluded') {
      rejected.unrelated += 1;
      continue;
    }
    src.evidenceTier = sem.tier;
    src.matchedSubtopics = sem.matchedSubtopics.length > 0 ? sem.matchedSubtopics : undefined;
    src.studyType = sem.studyType;
    src.studyTypeReason = sem.studyTypeReason;
    src.sourceEducationLevel = sem.sourceEducationLevel;
    src.populationMatch = sem.populationMatch;
    src.matchType = sem.constraintEval?.matchType;
    const missingList = replyInArabic
      ? sem.constraintEval?.missingLabelsAr
      : sem.constraintEval?.missingLabelsEn;
    src.missingConstraints = missingList && missingList.length > 0 ? missingList : undefined;
    if (sem.populationMatch === 'adjacent_k12') {
      src.contextNote = replyInArabic
        ? 'دراسة مدرسية (ابتدائي/ثانوي) — مصدر سياقي فقط وليست دليلاً مباشراً على التعليم الجامعي.'
        : 'K-12 / school study — contextual background only, NOT direct evidence for higher education.';
    } else if (sem.populationMatch === 'adjacent_higher_ed') {
      src.contextNote = replyInArabic
        ? 'دراسة جامعية — مصدر سياقي فقط وليست دليلاً مباشراً على التعليم المدرسي.'
        : 'Higher-education study — contextual background only, NOT direct evidence for K-12 schools.';
    } else if (queryProfile.hasStrictConstraints && src.missingConstraints && src.missingConstraints.length > 0) {
      src.contextNote = replyInArabic
        ? src.evidenceTier === 'supporting'
          ? `دراسة داعمة (مطابقة جزئية) — لا تغطي القيود المطلوبة: ${src.missingConstraints.join('، ')}.`
          : `دراسة عامة محفوظة كسياق فقط — لا تغطي القيود المطلوبة: ${src.missingConstraints.join('، ')}.`
        : src.evidenceTier === 'supporting'
        ? `Supporting partial match — missing required constraints: ${src.missingConstraints.join(', ')}.`
        : `General background retained as context only — missing required constraints: ${src.missingConstraints.join(', ')}.`;
    } else if (domain.targetEducationLevel === 'higher_education' && sem.populationMatch === 'not_specified') {
      src.contextNote = replyInArabic
        ? 'المرحلة التعليمية غير مؤكدة صراحةً في بيانات الدراسة — يُعامل كمصدر داعم أو سياقي.'
        : 'Target education level not explicitly confirmed in metadata/abstract.';
    }
    src.recency = classifyEvidenceAlignedRecency(src.year, dateRange, sem.isFoundationalCandidate && isHistoricalQuery);
    const recencyBonus = sem.inRequestedRange ? 5.0 : isHistoricalQuery ? 2.5 : 0.5;
    candidates.push({
      src,
      relScore: sem.score,
      tier: sem.tier,
      totalScore: sem.score + src.authorityScore * 0.85 + recencyBonus + tierRank(sem.tier) * 4.5,
    });
  }

  // Sort strictly: direct > supporting > contextual, then total relevance + authority + date fit
  candidates.sort(
    (a, b) =>
      tierRank(b.tier) - tierRank(a.tier) ||
      b.totalScore - a.totalScore ||
      b.relScore - a.relScore
  );

  const hasNonEncyclopedia = candidates.some((c) => c.src.sourceType !== 'encyclopedia');

  const selected: VerifiedSource[] = [];
  for (const entry of candidates) {
    if (entry.src.sourceType === 'encyclopedia' || entry.src.isWikipedia) {
      if (depth === 'deep' && (academicMode || hasNonEncyclopedia)) {
        rejected.lowQualityOrWiki += 1;
        continue;
      }
    }
    if (selected.length >= maxSources) {
      rejected.lowQualityOrWiki += 1;
      continue;
    }
    selected.push(entry.src);
  }

  // Verify existing DOIs and attempt strict Crossref recovery for missing DOIs in parallel
  await verifySourcesDoiMetadata(selected);

  // Re-evaluate format, methodology, AI scope, and sample details AFTER Crossref enrichment
  // (e.g. Crossref identifies edited-book / book-chapter or provides richer abstract with exclusions)
  for (const s of selected) {
    s.publicationFormat = classifyPublicationFormat(s);
    const reTyped = classifyStudyType(s);
    s.studyType = reTyped.studyType;
    s.studyTypeReason = reTyped.reason;
    s.aiScope = classifyAiScope(s);
    s.sampleDetails = extractSampleAndDesignDetails(`${s.title} ${s.snippet}`);
    if (isBookLikeFormat(s.publicationFormat) && s.evidenceTier === 'direct') {
      s.evidenceTier = 'supporting';
      s.contextNote = replyInArabic
        ? 'كتاب أكاديمي / مجلد محرر / فصل — يُستخدم كمرجع ثانوي وليس دليلاً ميدانياً تجريبياً مباشراً.'
        : 'Academic book / edited volume / chapter — secondary reference, NOT direct empirical field evidence.';
    } else if (queryProfile.aiScopeRequired === 'generative_ai' && s.aiScope === 'general_ai') {
      if (s.evidenceTier === 'direct') s.evidenceTier = 'supporting';
      const aiNote = replyInArabic
        ? 'تتناول الدراسة الذكاء الاصطناعي عموماً وليس الذكاء الاصطناعي التوليدي (GenAI) تحديداً.'
        : 'Addresses general AI rather than Generative AI/LLMs specifically.';
      s.contextNote = s.contextNote ? `${s.contextNote} ${aiNote}` : aiNote;
    }
  }

  // Exact unique-record invariant: found.total === accepted.total + rejected.total
  // where rejected.total = unrelated + lowQualityOrWiki (duplicate & invalidMetadata are pre-unique).
  rejected.total = rejected.unrelated + rejected.lowQualityOrWiki;

  const accepted = emptyBuckets();
  let strongAccepted = 0;
  for (const s of selected) {
    bumpBucket(accepted, s.sourceType);
    const popAligned =
      s.populationMatch !== 'adjacent_k12' &&
      s.populationMatch !== 'adjacent_higher_ed' &&
      s.populationMatch !== 'mismatch';
    const isExactConstrained =
      !queryProfile.hasStrictConstraints ||
      (s.evidenceTier === 'direct' && s.matchType === 'exact_constrained');
    const notBookLike = !isBookLikeFormat(s.publicationFormat);
    const aiScopeOk =
      queryProfile.aiScopeRequired !== 'generative_ai' || s.aiScope === 'generative_ai';
    if (
      popAligned &&
      notBookLike &&
      aiScopeOk &&
      isExactConstrained &&
      (s.sourceType === 'peer_reviewed' || s.sourceType === 'institution') &&
      (queryProfile.hasStrictConstraints
        ? s.evidenceTier === 'direct'
        : s.evidenceTier === 'direct' || s.evidenceTier === 'supporting')
    ) {
      strongAccepted += 1;
    }
  }

  return {
    sources: selected,
    dateRange,
    queryProfile,
    diagnostics: {
      discoveredTotal,
      found,
      accepted,
      rejected,
      providers: Array.from(providerMap.values()),
      queriesTried: allQueriesTried,
      academicEvidenceSufficient: strongAccepted >= (depth === 'deep' ? 2 : 1),
    },
  };
}

type VerifiedSourceBundle = Awaited<ReturnType<typeof retrieveVerifiedSources>>;

async function retrieveVerifiedSourcesCached(
  rawQuery: string,
  scope: string,
  depth: 'brief' | 'deep',
  replyInArabic: boolean
): Promise<VerifiedSourceBundle> {
  const key = `${rawQuery.trim().toLowerCase()}|${scope}|${depth}|${replyInArabic ? 'ar' : 'en'}`;
  const cached = sourceRetrievalCache.get(key) as VerifiedSourceBundle | undefined;
  if (cached) {
    return structuredClone(cached);
  }
  const result = (await sourceRetrievalDedup.run(key, async () => {
    const fresh = await retrieveVerifiedSources(rawQuery, scope, depth, replyInArabic);
    // Only cache retrievals that succeeded without provider rate-limit degradation
    const hadRateLimit = fresh.diagnostics.providers.some((p) => p.status === 'rate_limited');
    if (!hadRateLimit) {
      sourceRetrievalCache.set(key, structuredClone(fresh), SERVER_CONFIG.caches.sourceRetrievalTtlMs);
    }
    return fresh;
  })) as VerifiedSourceBundle;
  return structuredClone(result);
}

function isEchoedOrWeakSummary(summary: string, query: string): boolean {
  const cleanSummary = summary.trim().toLowerCase().replace(/[.?!؟"'«»\s]+/g, ' ').trim();
  const cleanQuery = query.trim().toLowerCase().replace(/[.?!؟"'«»\s]+/g, ' ').trim();
  if (!cleanSummary || cleanSummary.length < 40) return true;
  if (cleanSummary === cleanQuery) return true;
  if (cleanSummary.length <= cleanQuery.length + 18 && cleanSummary.includes(cleanQuery)) {
    return true;
  }
  return false;
}

function parseJsonLoose(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced && fenced[1]) {
      return JSON.parse(fenced[1].trim()) as Record<string, unknown>;
    }
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('INVALID_JSON');
  }
}

function buildFallbackFocusPlan(openTasks: OpenTaskInput[], language: Language): string[] {
  if (openTasks.length === 0) {
    return [
      language === 'ar'
        ? 'لا توجد مهام مفتوحة حالياً. أضف هدفاً جديداً لتكوين خطة تركيز.'
        : 'No open tasks right now. Add a priority task to build a focus schedule.',
    ];
  }
  const weight: Record<string, number> = { high: 3, medium: 2, low: 1 };
  const sorted = [...openTasks].sort((a, b) => {
    const diff = (weight[b.priority] ?? 1) - (weight[a.priority] ?? 1);
    if (diff !== 0) return diff;
    return a.dueDate.localeCompare(b.dueDate);
  });

  const blocks =
    language === 'ar'
      ? [
          '09:00 – 10:30 · تركيز عميق',
          '11:00 – 12:15 · تقدم رئيسي',
          '14:00 – 15:00 · مراجعة ومتابعة',
          '15:30 – 16:15 · إنهاء سريع',
        ]
      : [
          '09:00 – 10:30 · Deep Focus',
          '11:00 – 12:15 · Key Progress',
          '14:00 – 15:00 · Review & Synthesis',
          '15:30 – 16:15 · Wrap-up',
        ];

  return sorted.slice(0, 4).map((task, idx) => `${blocks[idx]} — ${task.title}`);
}

async function streamFallbackText(
  res: express.Response,
  text: string,
  meta: { reason: string; message: string; requestId?: string },
  isAborted: () => boolean
): Promise<void> {
  res.write(
    `data: ${JSON.stringify({
      type: 'meta',
      source: 'demo',
      reason: meta.reason,
      message: meta.message,
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    })}\n\n`
  );

  const tokens = text.split(/(\s+)/);
  for (let i = 0; i < tokens.length; i += 4) {
    if (isAborted()) return;
    const chunk = tokens.slice(i, i + 4).join('');
    if (chunk) {
      res.write(`data: ${JSON.stringify({ type: 'delta', text: chunk })}\n\n`);
    }
    await new Promise((r) => setTimeout(r, 12));
  }

  if (!isAborted()) {
    res.write(
      `data: ${JSON.stringify({
        type: 'done',
        source: 'demo',
        ...(meta.requestId ? { requestId: meta.requestId } : {}),
      })}\n\n`
    );
    res.end();
  }
}



function buildSystemInstruction(
  mode: AssistantMode,
  language: Language,
  attachedFile?: AttachedFileContext | null,
  workspaceFiles?: AttachedFileContext[]
): string {
  const modeGuidance: Record<AssistantMode, string> = {
    general: 'Provide clear, thoughtful, well-structured answers tailored to the user.',
    research:
      'Act as an analytical research partner: highlight core findings, trade-offs, nuance, and practical next questions without fabricating unverifiable citations.',
    analyze:
      'Focus on structured analysis: identify key takeaways, trends, risks, and actionable recommendations backed by the information provided.',
    plan:
      'Act as a crisp execution planner: organize responses into clear numbered phases, realistic priorities, and actionable steps.',
  };

  const parts = [
    'You are ORBIT, a calm, professional, bilingual AI assistant.',
    modeGuidance[mode] || modeGuidance.general,
    `Default interface language is ${language === 'ar' ? 'Arabic' : 'English'}. Always reply in the same language the user writes in (natural, fluent Arabic when prompted in Arabic; crisp, refined English when prompted in English).`,
    'Format responses cleanly using lightweight Markdown: concise paragraphs, bullet lists, numbered steps, bold emphasis, and inline code only where useful. Keep responses concise, scannable, and mobile-friendly.',
  ];

  if (attachedFile && attachedFile.content && attachedFile.name) {
    const trimmedContent = attachedFile.content.slice(0, MAX_FILE_CONTEXT_CHARS);
    parts.push(
      `The user explicitly attached a workspace file for context.\nFile name: ${attachedFile.name}\nFile content:\n---\n${trimmedContent}\n---\nReference this file accurately when answering.`
    );
  }

  if (workspaceFiles && workspaceFiles.length > 0) {
    const fileBlocks = workspaceFiles
      .map(
        (f, i) =>
          `[${i + 1}] File name: ${f.name}${f.wordCount ? ` (${f.wordCount} words)` : ''}\nContent:\n---\n${f.content}\n---`
      )
      .join('\n\n');
    parts.push(
      `The user also has the following uploaded file(s) available in their ORBIT workspace (listed newest first):\n\n${fileBlocks}\n\nIMPORTANT: If the user asks about "the file", "my uploaded file", "this document", "الملف", "الملف المرفوع", or mentions one of these filenames, read and answer directly from the actual file content above. Never claim no file was uploaded when files are listed here. Only reference these files when relevant to the user's question.`
    );
  }

  return parts.join('\n\n');
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(createSecurityHeadersMiddleware({ isProd: SERVER_CONFIG.isProd }));
  app.use(express.json({ limit: SERVER_CONFIG.jsonBodyLimit }));
  app.use(jsonParseErrorHandler);

  const globalApiLimiter = createRateLimiter({
    windowMs: SERVER_CONFIG.rateLimits.windowMs,
    maxRequests: SERVER_CONFIG.rateLimits.globalApiMax,
    maxTrackedClients: SERVER_CONFIG.rateLimits.maxTrackedClients,
    keyPrefix: 'api',
    skip: (req) => req.path === '/health',
  });
  const chatLimiter = createRateLimiter({
    windowMs: SERVER_CONFIG.rateLimits.windowMs,
    maxRequests: SERVER_CONFIG.rateLimits.chatMax,
    maxTrackedClients: SERVER_CONFIG.rateLimits.maxTrackedClients,
    keyPrefix: 'chat',
  });
  const researchLimiter = createRateLimiter({
    windowMs: SERVER_CONFIG.rateLimits.windowMs,
    maxRequests: SERVER_CONFIG.rateLimits.researchMax,
    maxTrackedClients: SERVER_CONFIG.rateLimits.maxTrackedClients,
    keyPrefix: 'research',
  });
  const focusPlanLimiter = createRateLimiter({
    windowMs: SERVER_CONFIG.rateLimits.windowMs,
    maxRequests: SERVER_CONFIG.rateLimits.focusPlanMax,
    maxTrackedClients: SERVER_CONFIG.rateLimits.maxTrackedClients,
    keyPrefix: 'focus',
  });

  const originGuard = createOriginGuard({ isProd: SERVER_CONFIG.isProd });
  const asyncStoreBundle = createAsyncStateStoreFromEnv(process.env, SERVER_CONFIG.quotas.maxTrackedKeys);
  const authAndQuota = createAuthAndQuotaController({
    firebaseProjectId: SERVER_CONFIG.firebaseProjectId,
    requireAuthForAi: SERVER_CONFIG.requireAuthForAi,
    isProd: SERVER_CONFIG.isProd,
    guestCookieSecret: getGuestCookieSecret(),
    quotas: SERVER_CONFIG.quotas,
    asyncStateStore: asyncStoreBundle.info.isDistributed ? asyncStoreBundle.store : undefined,
  });

  app.use('/api', globalApiLimiter);
  registerHealthRoute(app, {
    scalabilityInfo: asyncStoreBundle.info,
    getStoreStatus: () =>
      asyncStoreBundle.store instanceof UpstashRedisStateStore
        ? asyncStoreBundle.store.getHealthStatus()
        : null,
  });
  registerRuntimeConfigRoute(app);

  app.post(
    '/api/ai/chat',
    originGuard,
    authAndQuota.middleware('chat'),
    chatLimiter,
    async (req, res) => {
    const trace = createRequestTrace('/api/ai/chat');
    res.setHeader('X-Request-Id', trace.requestId);

    const stopValidate = trace.startTimer();
    const validated = validateChatRequest(req.body, SERVER_CONFIG);
    trace.markStage('validateMs', stopValidate());
    if (!validated.ok) {
      trace.setFailureCode(validated.code);
      trace.setProviderStatus(validated.status);
      trace.finish('error');
      res.status(validated.status).json({
        code: validated.code,
        requestId: trace.requestId,
        message: validated.message,
      });
      return;
    }
    const { language, mode, messages, attachedFile, workspaceFiles, lastUserPrompt } = validated.data;

    let aborted = false;
    const clientAbortController = new AbortController();
    let keepaliveTimer: ReturnType<typeof setInterval> | null = null;
    const clearKeepalive = () => {
      if (keepaliveTimer) {
        clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }
    };

    res.on('close', () => {
      if (!res.writableEnded) {
        aborted = true;
        clearKeepalive();
        if (!clientAbortController.signal.aborted) {
          clientAbortController.abort(new Error('CLIENT_ABORTED'));
        }
      }
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    // Emit an immediate SSE frame so proxies/browsers confirm the live stream right away.
    res.write(`data: ${JSON.stringify({ type: 'start', requestId: trace.requestId })}\n\n`);

    if (isCooldownActive()) {
      const formatted = formatError(new Error('COOLDOWN_429'), language);
      const fallbackText = buildFallbackChatReply(lastUserPrompt, mode, language, attachedFile, workspaceFiles);
      trace.setFailureCode(formatted.code);
      trace.setProviderStatus(429);
      trace.markStage('ttftMs');
      await streamFallbackText(
        res,
        fallbackText,
        { reason: formatted.code, message: formatted.message, requestId: trace.requestId },
        () => aborted
      );
      trace.finish(aborted ? 'aborted' : 'cooldown');
      return;
    }

    keepaliveTimer = setInterval(() => {
      if (aborted || res.writableEnded) {
        clearKeepalive();
        return;
      }
      res.write(': keepalive\n\n');
    }, 10_000);

    let emittedText = false;
    let lastErr: unknown = null;
    let lastAttemptedModel: string | null = null;
    const chatDeadline = createRequestDeadline(getChatDeadlineMs(mode, TIMEOUT_CONFIG));
    const primaryCapMs =
      mode === 'general' ? TIMEOUT_CONFIG.primaryModelCapMs : TIMEOUT_CONFIG.primaryDeepModelCapMs;

    try {
      const stopInit = trace.startTimer();
      const ai = getGeminiClient();
      trace.markStage('providerInitMs', stopInit());

      const stopContext = trace.startTimer();
      const inputSteps = messages.map((msg) => ({
        type: msg.role === 'user' ? ('user_input' as const) : ('model_output' as const),
        content: [{ type: 'text' as const, text: msg.content }],
      }));
      const systemInstruction = buildSystemInstruction(mode, language, attachedFile, workspaceFiles);
      const candidates = getCandidateModels();
      trace.markStage('contextMs', stopContext());

      const execResult = await executeChatStreamWithDeadline({
        candidates,
        primaryModel: MODEL_ID,
        deadline: chatDeadline,
        config: TIMEOUT_CONFIG,
        primaryCapMs,
        clientAbortSignal: clientAbortController.signal,
        isClientAborted: () => aborted,
        onAttempt: (model, _idx, isFallback) => {
          lastAttemptedModel = model;
          trace.setModel(model);
          if (isFallback) trace.incrementFallback();
        },
        createStream: async ({ model, timeoutMs, signal, maxRetries, continuationToken }) => {
          const params: Record<string, unknown> = {
            model,
            input: inputSteps,
            system_instruction: systemInstruction,
            generation_config: {
              thinking_level: mode === 'general' ? 'low' : 'medium',
            },
            stream: true,
            store: false,
            automatic_continuation: true,
          };
          if (continuationToken) {
            params.continuation_token = continuationToken;
          }
          const stopConnect = trace.startTimer();
          const stream = await ai.interactions.create(
            params as unknown as Parameters<typeof ai.interactions.create>[0],
            buildChatSdkOptions(timeoutMs, signal, maxRetries) as unknown as Parameters<
              typeof ai.interactions.create
            >[1]
          );
          trace.markStage('upstreamConnectMs', stopConnect());
          return stream as AsyncIterable<StreamEventLike>;
        },
        classifyErrorCode: (err) => formatError(err, language, lastAttemptedModel).code,
        onTextDelta: (text, model, isFirst) => {
          if (isFirst) {
            clearKeepalive();
            trace.setModel(model);
            trace.setProviderStatus(200);
            trace.markStage('ttftMs');
            runtimeState.recordSuccess(model);
            res.write(
              `data: ${JSON.stringify({
                type: 'meta',
                source: 'gemini',
                model,
                requestId: trace.requestId,
              })}\n\n`
            );
          }
          emittedText = true;
          res.write(`data: ${JSON.stringify({ type: 'delta', text })}\n\n`);
        },
        onModelError: (model, err, diagnostics, hopCount) => {
          const formatted = formatError(err, language, model);
          trace.setFailureCode(formatted.code);
          trace.setProviderStatus(extractErrorStatus(err) ?? formatted.status);
          logUpstreamError('/api/ai/chat', model, err, {
            diagnostics,
            hopCount,
            elapsedMs: chatDeadline.elapsedMs(),
          });
        },
        onPrimaryCooldown: (errCode) => {
          runtimeState.triggerPrimaryCooldown(errCode);
        },
      });

      clearKeepalive();
      emittedText = execResult.emittedText;
      lastErr = execResult.lastError;
      if (execResult.aborted || aborted) {
        trace.setFailureCode('CLIENT_ABORTED');
        trace.finish('aborted');
        return;
      }

      if (!emittedText) {
        const fallbackText = buildFallbackChatReply(lastUserPrompt, mode, language, attachedFile, workspaceFiles);
        runtimeState.lastFallbackCode = 'EMPTY_RESPONSE';
        runtimeState.lastErrorStatus = extractErrorStatus(lastErr);
        trace.setFailureCode('EMPTY_RESPONSE');
        trace.markStage('ttftMs');
        await streamFallbackText(
          res,
          fallbackText,
          {
            reason: 'EMPTY_RESPONSE',
            requestId: trace.requestId,
            message:
              language === 'ar'
                ? 'لم تُرجع الخدمة نصاً لهذا الطلب. تم عرض رد تجريبي احتياطي وسيعود التطبيق تلقائياً للخدمة المباشرة.'
                : 'The AI service returned an empty response. Showing a Demo Mode reply while keeping automatic live retries active.',
          },
          () => aborted
        );
        trace.finish(aborted ? 'aborted' : 'fallback_demo');
        return;
      }

      trace.setFailureCode(null);
      res.write(
        `data: ${JSON.stringify({
          type: 'done',
          source: 'gemini',
          model: execResult.usedModel ?? runtimeState.lastModelUsed,
          requestId: trace.requestId,
        })}\n\n`
      );
      res.end();
      trace.finish('live');
    } catch (err) {
      clearKeepalive();
      if (aborted) {
        trace.setFailureCode('CLIENT_ABORTED');
        trace.finish('aborted');
        return;
      }
      const formatted = formatError(err, language, lastAttemptedModel);
      if (formatted.code === 'CLIENT_ABORTED') {
        trace.setFailureCode('CLIENT_ABORTED');
        trace.finish('aborted');
        return;
      }
      runtimeState.lastFallbackCode = formatted.code;
      runtimeState.lastErrorStatus = extractErrorStatus(err) ?? formatted.status;
      trace.setFailureCode(formatted.code);
      trace.setProviderStatus(extractErrorStatus(err) ?? formatted.status);
      if (formatted.code === 'RATE_LIMIT' || formatted.code === 'QUOTA_EXHAUSTED') {
        runtimeState.triggerRateLimitCooldown(
          formatted.code === 'QUOTA_EXHAUSTED' ? Math.max(formatted.retryAfterMs ?? 0, 60_000) : formatted.retryAfterMs
        );
      }

      if (!emittedText && formatted.shouldFallback) {
        const fallbackText = buildFallbackChatReply(lastUserPrompt, mode, language, attachedFile, workspaceFiles);
        trace.markStage('ttftMs');
        await streamFallbackText(
          res,
          fallbackText,
          { reason: formatted.code, message: formatted.message, requestId: trace.requestId },
          () => aborted
        );
        trace.finish(aborted ? 'aborted' : 'fallback_demo');
        return;
      }

      res.write(
        `data: ${JSON.stringify({
          type: 'error',
          code: formatted.code,
          status: formatted.status,
          retryable: formatted.retryable,
          requestId: trace.requestId,
          message: formatted.message,
        })}\n\n`
      );
      res.end();
      trace.finish('error');
    }
  });

  app.post(
    '/api/ai/research',
    originGuard,
    authAndQuota.middleware('research'),
    researchLimiter,
    async (req, res) => {
    const trace = createRequestTrace('/api/ai/research');
    res.setHeader('X-Request-Id', trace.requestId);

    const stopValidate = trace.startTimer();
    const validated = validateResearchRequest(req.body, SERVER_CONFIG);
    trace.markStage('validateMs', stopValidate());
    if (!validated.ok) {
      trace.setFailureCode(validated.code);
      trace.setProviderStatus(validated.status);
      trace.finish('error');
      res.status(validated.status).json({
        code: validated.code,
        requestId: trace.requestId,
        message: validated.message,
      });
      return;
    }
    const { language, query, scope, depth } = validated.data;

    let aborted = false;
    const clientAbortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        aborted = true;
        if (!clientAbortController.signal.aborted) {
          clientAbortController.abort(new Error('CLIENT_ABORTED'));
        }
      }
    });

    if (isCooldownActive()) {
      const waitSec = Math.max(1, Math.ceil(runtimeState.getCooldownRemainingMs() / 1000));
      res.setHeader('Retry-After', String(waitSec));
      const waitMsg =
        language === 'ar'
          ? `تم الوصول إلى حد طلبات الخدمة مؤقتاً (429). يرجى الانتظار ${waitSec} ثانية ثم إعادة المحاولة لتوليد بحث فعلي.`
          : `AI service rate limit reached (429). Please wait ${waitSec}s and retry to generate a real research report.`;
      trace.setFailureCode('RATE_LIMIT');
      trace.setProviderStatus(429);
      trace.finish('cooldown');
      res.status(429).json({
        code: 'RATE_LIMIT',
        retryable: true,
        retryAfterSec: waitSec,
        requestId: trace.requestId,
        message: waitMsg,
      });
      return;
    }

    const replyInArabic = language === 'ar' || /[\u0600-\u06FF]/.test(query);
    let lastAttemptedResearchModel: string | null = null;

    try {
      const stopInit = trace.startTimer();
      const ai = getGeminiClient();
      trace.markStage('providerInitMs', stopInit());

      // Retrieve real, verified publication metadata & URLs across domain-appropriate providers (zero-cost, never fabricated)
      const stopContext = trace.startTimer();
      const {
        sources: verifiedSources,
        diagnostics: retrievalDiagnostics,
        dateRange,
        queryProfile,
      } = await retrieveVerifiedSourcesCached(query, scope, depth, replyInArabic);
      trace.markStage('contextMs', stopContext());
      if (aborted) {
        trace.setFailureCode('CLIENT_ABORTED');
        trace.finish('aborted');
        return;
      }
      const isHistoricalQuery = dateRange.isHistorical;
      const sourceContextBlock =
        verifiedSources.length > 0
          ? verifiedSources
              .map((s, i) => {
                const citationNum = i + 1;
                const recencyTag =
                  s.recency === 'recent'
                    ? dateRange.label
                      ? `within requested ${dateRange.label}`
                      : 'recent 2022-2026'
                    : s.recency === 'foundational'
                    ? 'older/foundational (pre-range)'
                    : s.recency === 'archive'
                    ? 'earlier pre-range (NOT recent)'
                    : 'date unknown';
                const tierTag = (s.evidenceTier || 'supporting').toUpperCase();
                const studyTag = s.studyType || 'unknown';
                const popTag = s.populationMatch || 'not_specified';
                const subtopicLine =
                  s.matchedSubtopics && s.matchedSubtopics.length > 0
                    ? `\nMatched Subtopics: ${s.matchedSubtopics.join(', ')}`
                    : '';
                const contextLine = s.contextNote ? `\nContext Scope Note: ${s.contextNote}` : '';
                const authorsLine =
                  s.authors && s.authors.length > 0 ? `\nAuthors: ${s.authors.join(', ')}` : '';
                const doiLine = s.doi
                  ? `\nDOI: ${s.doi} (${s.doiUrl || `https://doi.org/${s.doi}`}) [DOI Check: ${s.doiVerification || 'unavailable'}]`
                  : '';
                const originalUrlLine =
                  s.originalUrl && s.originalUrl !== s.url ? `\nOriginal URL: ${s.originalUrl}` : '';
                const qualityFlags = [
                  s.uncertainFields && s.uncertainFields.length > 0
                    ? `Conflicts: ${s.uncertainFields.join(', ')}`
                    : '',
                  s.missingFields && s.missingFields.length > 0
                    ? `Missing: ${s.missingFields.join(', ')}`
                    : '',
                ]
                  .filter(Boolean)
                  .join(' | ');
                const flagLine = qualityFlags ? `\nMetadata Flags: ${qualityFlags}` : '';
                const formatLine = s.publicationFormat ? ` | Format: ${s.publicationFormat}` : '';
                const aiScopeLine = s.aiScope ? ` | AI Scope: ${s.aiScope}` : '';
                const sampleSummary = replyInArabic ? s.sampleDetails?.summaryAr : s.sampleDetails?.summaryEn;
                const sampleLine = sampleSummary ? `\nSample/Design Verified Facts: ${sampleSummary}` : '';
                const excerptLine = s.snippet ? `\nAbstract/Excerpt: ${s.snippet}` : '';
                return `[${citationNum}] "${s.title}"\nEvidence Tier: ${tierTag} | Study Type: ${studyTag}${formatLine}${aiScopeLine} | Population Match: ${popTag} | Date Fit: ${recencyTag}\nPublication: ${s.publisher} (${s.year}) | Type: ${s.sourceType}${subtopicLine}${contextLine}${sampleLine}${authorsLine}${doiLine}${originalUrlLine}${flagLine}\nURL: ${resolvePrimarySourceUrl(s) || s.url}${excerptLine}`;
              })
              .join('\n\n')
          : 'No verified academic or institutional public references were retrieved for this query.';

      const isDeep = depth === 'deep';
      const depthSpec = isDeep
        ? `MODE: DEEP RESEARCH (rigorous, balanced, citation-grounded analytical synthesis).
- summary: 2 comprehensive paragraphs (6-8 substantive sentences total). Clearly distinguish established facts from research findings (citing [n] where directly supported by the numbered references) and analytical interpretation. Distinguish recent evidence${dateRange.label ? ` (${dateRange.label})` : ' (2022-2026)'} from older foundational studies, AND clearly state if direct studies matching the exact target population or Generative AI scope are limited or insufficient.
- findings: 6 to 8 specific, concrete findings. Prefix each finding accurately according to its evidence basis, format, methodology (studyType), tier, AND time period:
  - English: "Verified finding [n]: ..." ONLY when citing a DIRECT (or clearly qualified SUPPORTING) recent peer_reviewed/institution journal article matching the target population whose actual abstract supports that claim; "Literature review [n]:" for review/meta-analysis sources; "Academic book/chapter [n]:" for book/edited_book/book_chapter sources; "Theoretical framework [n]:" for conceptual/proposal papers; "Foundational study [n] (YYYY):" or "Earlier study [n] (YYYY):" for pre-range older works; "Contextual background [n]:" when citing a CONTEXTUAL source (including K-12 studies on a higher-education query); "General analysis:" when unsupported.
  - Arabic: "نتيجة بحثية [n]: ..." فقط عند الاستناد إلى مقالة بحثية حديثة محكّمة/مؤسسية مباشرة (أو داعمة) مطابقة لسكان الدراسة؛ أو "مراجعة أدبية [n]:" للمراجعات الأدبية والتحليل البعدي؛ أو "كتاب أكاديمي / فصل مرجعي [n]:" للكتب والمجلدات المحررة والفصول؛ أو "إطار نظري [n]:" للأطر النظرية والمقترحات التقنية؛ أو "دراسة تأسيسية [n] (YYYY):" / "دراسة سابقة [n] (YYYY):" للأعمال الأقدم؛ أو "سياق عام [n]:" عند الاستناد لمصدر سياقي؛ أو "تحليل عام:" عند غياب مصدر مباشر.
- analysis: 2 to 3 detailed, balanced comparative paragraphs that MUST synthesize ACROSS studies rather than repeating generic summaries: explicitly compare what studies AGREE on, where their findings/conclusions DIVERGE (and why—e.g. different populations, disciplines, regions, or methods), study LIMITATIONS (initial vs final sample sizes, exclusions, small samples, single-institution scope, self-report surveys, books vs empirical articles, general AI vs Generative AI, unknown methodology, or conflicting metadata flags), and context-dependent recommendations.
- comparison: 4 to 5 balanced comparative rows showing genuine strengths AND limitations across different evaluation criteria. NEVER declare an option "الأنسب" / "الأفضل" / "best" / "optimal" unless direct head-to-head comparative studies support that judgment; otherwise label it neutrally as context-dependent / awaiting direct comparative evidence.
- followUps: 4 to 5 sharp, specific follow-up research questions.`
        : `MODE: CONCISE SUMMARY (fast executive brief).
- summary: 1 crisp paragraph (2-3 direct sentences) answering the research question clearly, citing [n] only when directly supported and noting any lack of direct target-population or GenAI-specific studies.
- findings: exactly 3 concise, high-signal findings (citing [n] where directly supported, copying exact sample/case counts, distinguishing books/reviews/theoretical/contextual/older studies from empirical findings, or noting general analysis when unsupported).
- analysis: 1 compact, balanced comparative paragraph (3-4 sentences) comparing study agreements/differences, key limitations, and avoiding broad generalization.
- comparison: 2 focused, balanced comparative rows (do NOT declare "الأنسب"/"الأفضل"/"best" without direct comparative studies; keep framing context-dependent).
- followUps: 2 practical follow-up questions.`;

      const constraintLabelsList = [
        ...queryProfile.disciplines,
        ...queryProfile.geographies,
        ...queryProfile.technicalMethodConstraints,
      ].map((c) => (replyInArabic ? c.labelAr : c.labelEn));
      const queryConstraintsLine = queryProfile.hasStrictConstraints
        ? `\nExtracted Query Constraints (ALL must match for a source to count as direct evidence): ${constraintLabelsList.join(', ')}\nTarget Audience: ${queryProfile.targetAudience}`
        : `\nTarget Audience: ${queryProfile.targetAudience}`;

      const researchPrompt = `Conduct rigorous, balanced research on the following question and produce an original analytical report:

Question: "${query}"
Focus lens: ${scope}${queryConstraintsLine}
Requested date range: ${dateRange.label ? `${dateRange.label} (strictly separate pre-range foundational/earlier studies from recent evidence)` : isHistoricalQuery ? 'Historical / Foundational scholarship included' : 'Prioritize 2022-2026 findings while clearly labeling older foundational works'}
Output language: ${replyInArabic ? 'Refined Modern Standard Arabic' : 'Crisp professional English'}

${depthSpec}

STRICT EVIDENCE, METHODOLOGY & INTEGRITY RULES:
1. NEVER echo or merely rephrase the user's question as the summary or findings.
2. NEVER invent authors, publications, years, DOIs, URLs, statistics, or empirical study results not directly supported by the verified references below.
3. Explicitly evaluate each numbered reference [1..${verifiedSources.length}] in sourceNotes using its exact index (1-based). Set relevant=false ONLY for genuinely off-topic papers unrelated to the domain at all. For K-12 / primary / secondary school studies on a higher-education query, keep relevant=true and clearly note in relevance that it is contextual background only (NOT direct evidence for universities). Set foundational=true ONLY for genuinely important pre-range foundational/seminal works.
4. Respect Evidence Tiers AND Study Types strictly:
   - Distinguish empirical, descriptive_qualitative, literature_review, theoretical_framework, and unknown. Do NOT invent a methodology if Study Type is "unknown".
   - NEVER present a CONTEXTUAL source (e.g., K-12 school paper on a university query) or a theoretical framework as direct empirical proof.
5. NO OVERGENERALIZATION: NEVER generalize findings from a limited sample, single university, survey, or narrow context to "all universities", "all students", "جميع الجامعات", or "كافة الطلاب". State the study scope/limitation explicitly.
6. EXACT NUMERIC, SAMPLE & AI-SCOPE FIDELITY:
   - Copy exact case counts, participant counts, and numbers verbatim from "Sample/Design Verified Facts" or the abstract (e.g. if an abstract states 18 cases, write 18—NEVER 19).
   - When both initial/recruited sample and final analyzed sample (after exclusions) are reported, state BOTH clearly. When only one count appears in the abstract, note that post-exclusion counts are not specified in the abstract.
   - Distinguish "general_ai" from "generative_ai" (LLMs/ChatGPT). NEVER describe a general AI paper as specifically studying Generative AI.
   - Distinguish books, edited volumes, and book chapters ("book"/"edited_book"/"book_chapter") from empirical journal articles—NEVER present a book as direct field evidence.
7. SYNTHESIS QUALITY: Compare real findings across cited studies — explicitly state points of agreement, divergence, and methodological or population limitations. If direct studies matching the question are insufficient, explicitly declare that instead of padding claims with weak/adjacent studies.
8. Add inline citation markers like [1] or [1, 2] ONLY next to statements genuinely supported by those exact verified references. Do not cite a reference marked relevant=false.
9. Respect the requested date range: clearly distinguish recent evidence from older foundational/earlier research (pre-range).
10. If any reference has Metadata Flags (Conflicts or Missing or DOI Check: metadata_mismatch), do not claim its conflicted field as fully verified.
11. Provide balanced, critical comparisons: do NOT portray AI or emerging approaches as automatically superior to traditional/established methods, and NEVER use preferential judgments ("الأنسب", "الأفضل", "best", "optimal") without direct head-to-head comparative evidence.${
  replyInArabic
    ? '\n12. Use pure, grammatically accurate Modern Standard Arabic script ONLY—never embed foreign script characters (such as Hebrew, Cyrillic, or Greek glyphs) inside Arabic words, and maintain proper gender agreement (e.g. "النموذج الهجين" not "النموذج الهجينة").'
    : ''
}

Verified Public References (metadata fetched live from academic & institutional indexes):
${sourceContextBlock}`;

      // Prefer the responsive model first for structured research JSON so requests finish
      // in ~2-8s instead of stalling on a 28-34s upstream timeout; keep MODEL_ID as a
      // tightly-capped backup even during Chat primary timeouts unless it returned 503/404 itself.
      const candidates = runtimeState.getResearchCandidateModels();

      const researchDeadline = createRequestDeadline(
        isDeep ? TIMEOUT_CONFIG.deepResearchTimeoutMs : TIMEOUT_CONFIG.researchTimeoutMs
      );

      const execResearch = await executeGeminiJsonWithDeadline({
        candidates,
        primaryModel: candidates[0] ?? FALLBACK_MODEL_ID,
        deadline: researchDeadline,
        minFallbackBudgetMs: TIMEOUT_CONFIG.minFallbackBudgetMs,
        primaryCapMs: isDeep ? TIMEOUT_CONFIG.deepResearchTimeoutMs * 0.65 : TIMEOUT_CONFIG.researchTimeoutMs * 0.65,
        clientAbortSignal: clientAbortController.signal,
        isClientAborted: () => aborted,
        classifyErrorCode: (err) => formatError(err, language, lastAttemptedResearchModel).code,
        onAttempt: (model, _idx, isFallback) => {
          lastAttemptedResearchModel = model;
          trace.setModel(model);
          if (isFallback) trace.incrementFallback();
        },
        onModelError: (model, err, errCode) => {
          const classified = formatError(err, language, model);
          trace.setFailureCode(errCode);
          trace.setProviderStatus(extractErrorStatus(err) ?? classified.status);
          logUpstreamError('/api/ai/research', model, err);
          if (
            errCode === 'SERVICE_UNAVAILABLE' ||
            errCode === 'RATE_LIMIT' ||
            errCode === 'QUOTA_EXHAUSTED' ||
            errCode === 'MODEL_NOT_FOUND'
          ) {
            runtimeState.triggerModelCooldown(model, errCode, classified.retryAfterMs);
          }
          if (model === MODEL_ID && isPrimaryCooldownErrorCode(errCode)) {
            runtimeState.triggerPrimaryCooldown(errCode);
          }
        },
        invokeModel: async ({ model, timeoutMs, signal }) => {
          const thinkingLevel = isDeep ? 'medium' : 'low';
          const retryOpts =
            model === FALLBACK_MODEL_ID
              ? RESEARCH_RETRY_OPTIONS(timeoutMs, 1, signal)
              : NO_RETRY_OPTIONS(timeoutMs, signal);
          const stopConnect = trace.startTimer();
          const interaction = await ai.interactions.create(
            {
              model,
              input: researchPrompt,
              system_instruction:
                'You are ORBIT Research, an authoritative analytical research engine. Always produce original, concrete, well-structured research reports grounded in real facts and the provided references in strict JSON matching the requested schema. Never echo the user prompt as the answer and never invent citations or URLs.',
              generation_config: {
                thinking_level: thinkingLevel,
              },
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: {
                  type: 'object',
                  properties: {
                    summary: {
                      type: 'string',
                      description: isDeep
                        ? 'Two comprehensive overview paragraphs (6-8 sentences).'
                        : 'One concise overview paragraph (2-3 sentences).',
                    },
                    analysis: {
                      type: 'string',
                      description: isDeep
                        ? 'Detailed multi-paragraph analytical synthesis covering mechanisms, risks, counterarguments, and implications.'
                        : 'Focused 3-4 sentence analytical interpretation.',
                    },
                    findings: {
                      type: 'array',
                      items: { type: 'string' },
                      description: isDeep
                        ? '6 to 8 specific, concrete key findings.'
                        : 'Exactly 3 crisp key findings.',
                    },
                    comparison: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          dimension: { type: 'string' },
                          primaryOption: { type: 'string' },
                          alternativeOption: { type: 'string' },
                          note: { type: 'string' },
                        },
                        required: ['dimension', 'primaryOption', 'alternativeOption', 'note'],
                      },
                      description: isDeep ? '4 to 5 comparative rows.' : '2 concise comparative rows.',
                    },
                    followUps: {
                      type: 'array',
                      items: { type: 'string' },
                      description: isDeep ? '4 to 5 follow-up research questions.' : '2 follow-up research questions.',
                    },
                    sourceNotes: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          index: { type: 'integer' },
                          relevant: { type: 'boolean' },
                          foundational: { type: 'boolean' },
                          relevance: { type: 'string' },
                        },
                        required: ['index', 'relevant', 'relevance'],
                      },
                      description: 'Mark whether each provided reference is genuinely relevant, whether an older pre-2022 work is foundational, and add a short relevance note.',
                    },
                  },
                  required: ['summary', 'analysis', 'findings', 'comparison', 'followUps', 'sourceNotes'],
                },
              },
              store: false,
            },
            retryOpts
          );
          trace.markStage('upstreamConnectMs', stopConnect());

          const rawText = extractInteractionText(interaction);
          if (!rawText) throw new Error('EMPTY_RESPONSE');

          const candidateParsed = parseJsonLoose(rawText);
          const candidateSummary =
            typeof candidateParsed.summary === 'string' ? candidateParsed.summary : '';
          const candidateFindings = Array.isArray(candidateParsed.findings)
            ? candidateParsed.findings.map((f) => String(f).trim()).filter(Boolean)
            : [];
          if (isEchoedOrWeakSummary(candidateSummary, query) || candidateFindings.length === 0) {
            throw new Error('ECHOED_RESPONSE');
          }
          return candidateParsed;
        },
      });

      if (execResearch.aborted || aborted) {
        trace.setFailureCode('CLIENT_ABORTED');
        trace.finish('aborted');
        return;
      }
      const parsed = execResearch.value;
      const usedModel = execResearch.usedModel ?? FALLBACK_MODEL_ID;
      if (!parsed) {
        throw new Error('EMPTY_RESPONSE');
      }

      // Attach ONLY verified, strictly relevant sources (1-based index matching inline [n] citations)
      const noteByNum = new Map<number, { relevant: boolean; foundational: boolean; relevance: string }>();
      if (Array.isArray(parsed.sourceNotes)) {
        for (const entry of parsed.sourceNotes) {
          if (
            entry &&
            typeof entry === 'object' &&
            typeof (entry as { index?: unknown }).index === 'number'
          ) {
            const e = entry as { index: number; relevant?: unknown; foundational?: unknown; relevance?: unknown };
            noteByNum.set(e.index, {
              relevant: e.relevant !== false,
              foundational: e.foundational === true,
              relevance: typeof e.relevance === 'string' ? e.relevance.trim() : '',
            });
          }
        }
      }

      const indexMap = new Map<number, number>();
      const finalSources: Array<{
        id: string;
        title: string;
        publisher: string;
        year: string;
        url: string;
        originalUrl?: string;
        doiUrl?: string;
        authors?: string[];
        doi?: string;
        sourceType: ResearchSourceType;
        recency?: ResearchRecency;
        evidenceTier?: EvidenceTier;
        studyType?: StudyType;
        studyTypeReason?: string;
        sourceEducationLevel?: EducationLevel;
        populationMatch?: PopulationMatch;
        contextNote?: string;
        matchedSubtopics?: string[];
        uncertainFields?: UncertainMetadataField[];
        missingFields?: UncertainMetadataField[];
        doiVerification?: DoiVerificationStatus;
        doiMismatchFields?: UncertainMetadataField[];
        isGenericPublisher?: boolean;
        verified: boolean;
        relevance: string;
      }> = [];
      let modelRejectedUnrelated = 0;
      let modelRejectedWiki = 0;

      for (let i = 0; i < verifiedSources.length; i++) {
        const origNum = i + 1;
        const src = verifiedSources[i];
        const note = noteByNum.get(origNum);
        if (src.isWikipedia || /wikipedia\.org/i.test(src.url)) {
          src.sourceType = 'encyclopedia';
          if (depth === 'deep' && isAcademicQueryText(query, scope)) {
            modelRejectedWiki += 1;
            continue;
          }
        }
        if (!verifySourceRecord(src)) {
          modelRejectedWiki += 1;
          continue;
        }
        const isUsefulAdjacentContext =
          src.populationMatch === 'adjacent_k12' || src.populationMatch === 'adjacent_higher_ed';
        const isUsefulBroaderContext =
          src.matchType === 'broad_topic_only' || src.matchType === 'contextual_only';
        if (note && note.relevant === false && !isUsefulAdjacentContext && !isUsefulBroaderContext) {
          modelRejectedUnrelated += 1;
          continue;
        }
        const effectiveTier: EvidenceTier | undefined =
          note && note.relevant === false && (isUsefulAdjacentContext || isUsefulBroaderContext)
            ? 'contextual'
            : src.evidenceTier;
        const newNum = finalSources.length + 1;
        indexMap.set(origNum, newNum);
        finalSources.push({
          id: src.id,
          title: src.title,
          publisher: src.publisher,
          year: src.year,
          url: src.url,
          originalUrl: src.originalUrl,
          doiUrl: src.doiUrl ?? buildDoiUrl(src.doi),
          authors: src.authors,
          doi: src.doi,
          sourceType: src.sourceType,
          recency: classifyEvidenceAlignedRecency(src.year, dateRange, Boolean(note?.foundational)),
          evidenceTier: effectiveTier,
          studyType: src.studyType ?? 'unknown',
          studyTypeReason: src.studyTypeReason,
          sourceEducationLevel: src.sourceEducationLevel,
          populationMatch: src.populationMatch,
          contextNote: src.contextNote,
          matchedSubtopics: src.matchedSubtopics,
          uncertainFields: src.uncertainFields,
          missingFields: src.missingFields,
          doiVerification: src.doiVerification,
          doiMismatchFields: src.doiMismatchFields,
          isGenericPublisher: src.isGenericPublisher,
          verified: src.verified && src.doiVerification !== 'metadata_mismatch' && src.doiVerification !== 'not_found',
          relevance:
            src.contextNote && note?.relevance && !note.relevance.includes(src.contextNote)
              ? `${src.contextNote} ${note.relevance}`
              : note?.relevance ||
                src.contextNote ||
                src.snippet ||
                (replyInArabic
                  ? `مرجع موثّق مرتبط بموضوع البحث (${src.publisher})`
                  : `Verified publication relevant to this topic (${src.publisher})`),
        });
      }

      // Compute final source-quality diagnostics with exact unique-record reconciliation:
      // found.total === accepted.total + rejected.total (where rejected.total = unrelated + lowQualityOrWiki)
      // discoveredTotal === found.total + rejected.duplicate + rejected.invalidMetadata
      const finalAccepted = emptyBuckets();
      let directOrSupportingAuthoritative = 0;
      let exactConstrainedDirect = 0;
      let supportingOrContextualRetained = 0;
      for (const s of finalSources) {
        bumpBucket(finalAccepted, s.sourceType);
        const popAligned =
          s.populationMatch !== 'adjacent_k12' &&
          s.populationMatch !== 'adjacent_higher_ed' &&
          s.populationMatch !== 'mismatch';
        const srcMeta = verifiedSources.find((v) => v.id === s.id);
        const isExactConstrained =
          !queryProfile.hasStrictConstraints ||
          (s.evidenceTier === 'direct' && srcMeta?.matchType === 'exact_constrained');
        if (s.evidenceTier === 'supporting' || s.evidenceTier === 'contextual') {
          supportingOrContextualRetained += 1;
        }
        if (
          popAligned &&
          (s.sourceType === 'peer_reviewed' || s.sourceType === 'institution')
        ) {
          if (queryProfile.hasStrictConstraints) {
            if (isExactConstrained) {
              exactConstrainedDirect += 1;
              directOrSupportingAuthoritative += 1;
            }
          } else if (s.evidenceTier === 'direct' || s.evidenceTier === 'supporting') {
            directOrSupportingAuthoritative += 1;
          }
        }
      }
      const requiredDirectCount = depth === 'deep' ? 2 : 1;
      const academicEvidenceSufficient = queryProfile.hasStrictConstraints
        ? exactConstrainedDirect >= requiredDirectCount
        : directOrSupportingAuthoritative >= requiredDirectCount;

      const totalUnrelated = retrievalDiagnostics.rejected.unrelated + modelRejectedUnrelated;
      const totalLowQuality = retrievalDiagnostics.rejected.lowQualityOrWiki + modelRejectedWiki;
      const finalDiagnostics: SourceDiagnostics = {
        discoveredTotal: retrievalDiagnostics.discoveredTotal,
        found: retrievalDiagnostics.found,
        accepted: finalAccepted,
        rejected: {
          unrelated: totalUnrelated,
          lowQualityOrWiki: totalLowQuality,
          invalidMetadata: retrievalDiagnostics.rejected.invalidMetadata,
          duplicate: retrievalDiagnostics.rejected.duplicate,
          total: totalUnrelated + totalLowQuality,
        },
        providers: retrievalDiagnostics.providers,
        queriesTried: retrievalDiagnostics.queriesTried,
        academicEvidenceSufficient,
      };

      const openAlexLimited = finalDiagnostics.providers.some(
        (p) => p.name === 'OpenAlex' && p.status === 'rate_limited'
      );

      const hasAdjacentContextual = finalSources.some(
        (s) => s.populationMatch === 'adjacent_k12' || s.populationMatch === 'adjacent_higher_ed'
      );

      const allConstraintLabels = [
        ...queryProfile.disciplines,
        ...queryProfile.geographies,
        ...queryProfile.technicalMethodConstraints,
      ].map((c) => (replyInArabic ? c.labelAr : c.labelEn));

      const insufficientSourcesNotice = !academicEvidenceSufficient && (depth === 'deep' || queryProfile.hasStrictConstraints || directOrSupportingAuthoritative === 0)
        ? replyInArabic
          ? queryProfile.hasStrictConstraints
            ? exactConstrainedDirect === 0
              ? `لا تتوفر دراسات أكاديمية أو مؤسسية مباشرة تطابق جميع قيود سؤال البحث (${allConstraintLabels.join('، ')})${
                  openAlexLimited ? ' (ملاحظة: OpenAlex وصل إلى حد الطلبات المؤقت 429)' : ''
                }.${
                  supportingOrContextualRetained > 0
                    ? ` تم الاحتفاظ بـ ${supportingOrContextualRetained} مصادر عامة/داعمة أو سياقية لتقديم أفضل خلفية متاحة دون اعتبارها أدلة مباشرة.`
                    : ' تم استبعاد المصادر غير المرتبطة وويكيبيديا.'
                }`
              : `تم التحقق من دراسة مباشرة واحدة فقط تطابق جميع قيود سؤال البحث (${allConstraintLabels.join('، ')}).${
                  supportingOrContextualRetained > 0
                    ? ` أُبقيت ${supportingOrContextualRetained} مصادر عامة أو سياقية للمقارنة فقط.`
                    : ''
                }`
            : directOrSupportingAuthoritative === 0
            ? `لا تتوفر دراسات أكاديمية أو مؤسسية مباشرة كافية تطابق سؤال البحث وفئته المستهدفة حالياً${
                openAlexLimited ? ' (ملاحظة: OpenAlex وصل إلى حد الطلبات المؤقت 429)' : ''
              }.${
                hasAdjacentContextual
                  ? ' تم الاحتفاظ بالدراسات المدرسية/المجاورة كمصادر سياقية فقط ولم تُعتمد كأدلة مباشرة.'
                  : ' تم استبعاد المصادر غير المرتبطة وويكيبيديا، ولم تُعتمد المصادر السياقية كأدلة مباشرة.'
              }`
            : 'تم التحقق من مصدر مباشر أو داعم واحد فقط يطابق سؤال البحث وفئته المستهدفة. لم تُضف مراجع غير مرتبطة لإكمال القائمة، لذا يُرجى التمييز بين النتيجة الموثّقة والمصادر السياقية والتحليل العام.'
          : queryProfile.hasStrictConstraints
          ? exactConstrainedDirect === 0
            ? `No direct peer-reviewed or institutional studies matching all required query constraints (${allConstraintLabels.join(', ')}) could be verified${
                openAlexLimited ? ' (note: OpenAlex was temporarily rate-limited with HTTP 429)' : ''
              }.${
                supportingOrContextualRetained > 0
                  ? ` ${supportingOrContextualRetained} broader supporting/contextual source(s) were preserved for background context only and are NOT treated as direct evidence.`
                  : ' Off-topic sources and Wikipedia were excluded.'
              }`
            : `Only one direct study matching all required query constraints (${allConstraintLabels.join(', ')}) could be verified.${
                supportingOrContextualRetained > 0
                  ? ` ${supportingOrContextualRetained} broader supporting/contextual source(s) were retained for comparison only.`
                  : ''
              }`
          : directOrSupportingAuthoritative === 0
          ? `Insufficient direct peer-reviewed or institutional studies matching this query and target population could be verified${
              openAlexLimited ? ' (note: OpenAlex was temporarily rate-limited with HTTP 429)' : ''
            }.${
              hasAdjacentContextual
                ? ' Adjacent school/contextual studies were preserved as context only and are NOT treated as direct evidence.'
                : ' Off-topic sources and Wikipedia were excluded, and contextual sources are not treated as proof of direct claims.'
            }`
          : 'Only limited direct or supporting academic/institutional evidence matching the target population could be verified for this query. Weak or off-topic sources were excluded rather than padding the list; distinguish cited findings from contextual background and general analysis.'
        : undefined;

      // Remap inline [n] citations to match the exact kept finalSources numbering
      const remappedSummary = remapInlineCitations(String(parsed.summary || '').trim(), indexMap);
      const remappedAnalysis = remapInlineCitations(String(parsed.analysis || '').trim(), indexMap);
      const rawRemappedFindings = Array.isArray(parsed.findings)
        ? parsed.findings.map((f) => remapInlineCitations(String(f).trim(), indexMap)).filter(Boolean)
        : [];

      // Programmatic evidence-to-claim alignment guard:
      // Downgrade unsupported claims, contextual-only "Verified findings", theoretical-as-empirical claims,
      // overgeneralizing claims, and pre-range "recent" labels.
      const alignmentSources = finalSources.map((s) => {
        const meta = verifiedSources.find((v) => v.id === s.id);
        return {
          ...s,
          publicationFormat: meta?.publicationFormat,
          snippet: meta?.snippet,
        };
      });

      const remappedFindings = rawRemappedFindings.map((finding) =>
        enforceFindingEvidenceAlignment(finding, alignmentSources, replyInArabic)
      );

      const comparisonGuard = enforceComparisonEvidenceGuard(
        normalizeComparisonRows(parsed.comparison),
        alignmentSources,
        replyInArabic
      );

      const temporalNotice = computeTemporalCoverageNotice(alignmentSources, dateRange, replyInArabic);
      const combinedNoticeParts = [
        insufficientSourcesNotice,
        temporalNotice,
        comparisonGuard.warning,
      ].filter((part): part is string => Boolean(part && part.trim().length > 0));
      const finalInsufficientNotice =
        combinedNoticeParts.length > 0 ? combinedNoticeParts.join(' ') : undefined;

      const consistency = validateCitationConsistency(
        [remappedSummary, remappedAnalysis, ...remappedFindings],
        finalSources.length
      );
      if (!consistency.valid) {
        console.warn(
          `[ORBIT Research] Dangling inline citation indices stripped/detected: ${consistency.invalidIndices.join(',')}`
        );
      }

      runtimeState.recordSuccess(usedModel);
      trace.setModel(usedModel);
      trace.setProviderStatus(200);
      trace.setFailureCode(null);
      trace.finish('live');

      res.json({
        source: 'gemini',
        model: usedModel,
        requestId: trace.requestId,
        brief: {
          id: `brief-${randomUUID()}`,
          query,
          scope,
          depth,
          createdAt: new Date().toISOString(),
          language: replyInArabic ? 'ar' : 'en',
          saved: false,
          source: 'gemini',
          summary: remappedSummary,
          analysis: remappedAnalysis,
          findings: remappedFindings,
          comparison: comparisonGuard.rows,
          followUps: Array.isArray(parsed.followUps)
            ? parsed.followUps.map((f) => String(f).trim()).filter(Boolean)
            : [],
          sources: finalSources,
          dateRangeLabel: dateRange.label,
          insufficientSourcesNotice: finalInsufficientNotice,
          sourceDiagnostics: finalDiagnostics,
        },
      });
    } catch (err) {
      if (aborted) {
        trace.setFailureCode('CLIENT_ABORTED');
        trace.finish('aborted');
        return;
      }
      const formatted = formatError(err, language, lastAttemptedResearchModel);
      runtimeState.lastFallbackCode = formatted.code;
      runtimeState.lastErrorStatus = extractErrorStatus(err) ?? formatted.status;
      trace.setFailureCode(formatted.code);
      trace.setProviderStatus(extractErrorStatus(err) ?? formatted.status);
      let retryAfterSec: number | undefined;
      if (formatted.code === 'RATE_LIMIT' || formatted.code === 'QUOTA_EXHAUSTED') {
        const cooldownMs =
          formatted.code === 'QUOTA_EXHAUSTED'
            ? Math.max(formatted.retryAfterMs ?? 0, 60_000)
            : formatted.retryAfterMs;
        runtimeState.triggerRateLimitCooldown(cooldownMs);
        retryAfterSec = Math.max(1, Math.ceil((cooldownMs ?? SERVER_CONFIG.rateLimitCooldownMs) / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));
      } else if (formatted.code === 'SERVICE_UNAVAILABLE') {
        const cooldownMs = Math.min(Math.max(formatted.retryAfterMs ?? 15_000, 5_000), 120_000);
        retryAfterSec = Math.max(1, Math.ceil(cooldownMs / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));
      }

      const status =
        formatted.code === 'RATE_LIMIT' || formatted.code === 'QUOTA_EXHAUSTED'
          ? 429
          : formatted.code === 'TIMEOUT' || formatted.code === 'CONTINUATION_TIMEOUT' || formatted.code === 'GATEWAY_TIMEOUT'
          ? 504
          : formatted.code === 'BAD_GATEWAY' || formatted.code === 'INVALID_RESPONSE' || formatted.code === 'EMPTY_RESPONSE'
          ? 502
          : 503;

      const errorMessage =
        formatted.code === 'QUOTA_EXHAUSTED'
          ? language === 'ar'
            ? 'تم استنفاد حصة خدمة الذكاء الاصطناعي حالياً. لم يتم إنشاء تقرير مزيّف — يرجى المحاولة لاحقاً عند تجدد الحصة.'
            : 'AI service quota is currently exhausted. No placeholder report was generated — please try again once quota resets.'
          : formatted.code === 'RATE_LIMIT'
          ? language === 'ar'
            ? 'تم الوصول إلى حد الطلبات المؤقت (429). لم يتم إنشاء تقرير مزيّف — يرجى الانتظار قليلاً ثم إعادة المحاولة.'
            : 'Temporary AI rate limit reached (429). No placeholder report was generated — please wait briefly and retry.'
          : formatted.code === 'MISSING_API_KEY' || formatted.code === 'AUTH_ERROR'
          ? language === 'ar'
            ? 'خدمة الذكاء الاصطناعي غير متاحة حالياً بسبب إعدادات الاتصال بالخادم.'
            : 'The AI service is currently unavailable due to server configuration.'
          : formatted.code === 'TIMEOUT' || formatted.code === 'CONTINUATION_TIMEOUT' || formatted.code === 'GATEWAY_TIMEOUT'
          ? language === 'ar'
            ? 'استغرق إعداد البحث وقتاً أطول من الحد المسموح. يرجى إعادة المحاولة أو تقليل عمق البحث.'
            : 'Research generation timed out before completing. Please retry or try a concise summary.'
          : formatted.code === 'SERVICE_UNAVAILABLE'
          ? language === 'ar'
            ? 'خدمة الذكاء الاصطناعي تواجه ضغطاً مؤقتاً (503). لم يتم إنشاء تقرير مزيّف — يرجى إعادة المحاولة بعد لحظات.'
            : 'The AI service is temporarily experiencing high demand (503). No placeholder report was generated — please retry shortly.'
          : language === 'ar'
          ? 'تعذّر إكمال البحث الفعلي حالياً بسبب خطأ مؤقت من الخدمة. يرجى إعادة المحاولة.'
          : 'Real research could not be completed right now due to a temporary service error. Please retry.';

      trace.finish('error');
      res.status(status).json({
        code: formatted.code,
        retryable: formatted.retryable,
        ...(retryAfterSec !== undefined ? { retryAfterSec } : {}),
        requestId: trace.requestId,
        message: errorMessage,
      });
    }
  });

  app.post(
    '/api/ai/focus-plan',
    originGuard,
    authAndQuota.middleware('focusPlan'),
    focusPlanLimiter,
    async (req, res) => {
    const trace = createRequestTrace('/api/ai/focus-plan');
    res.setHeader('X-Request-Id', trace.requestId);

    const stopValidate = trace.startTimer();
    const validated = validateFocusPlanRequest(req.body, SERVER_CONFIG);
    trace.markStage('validateMs', stopValidate());
    if (!validated.ok) {
      trace.setFailureCode(validated.code);
      trace.setProviderStatus(validated.status);
      trace.finish('error');
      res.status(validated.status).json({
        code: validated.code,
        requestId: trace.requestId,
        message: validated.message,
      });
      return;
    }
    const { language, openTasks } = validated.data;

    let aborted = false;
    const clientAbortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        aborted = true;
        if (!clientAbortController.signal.aborted) {
          clientAbortController.abort(new Error('CLIENT_ABORTED'));
        }
      }
    });

    if (openTasks.length === 0) {
      trace.finish('live');
      res.json({
        source: 'gemini',
        requestId: trace.requestId,
        slots: [
          language === 'ar'
            ? 'لا توجد مهام مفتوحة حالياً. أضف هدفاً جديداً لتكوين خطة تركيز.'
            : 'No open tasks right now. Add a priority task to build a focus schedule.',
        ],
      });
      return;
    }

    if (isCooldownActive()) {
      const formatted = formatError(new Error('COOLDOWN_429'), language);
      trace.setFailureCode(formatted.code);
      trace.setProviderStatus(429);
      trace.finish('cooldown');
      res.json({
        source: 'demo',
        requestId: trace.requestId,
        notice: formatted.message,
        slots: buildFallbackFocusPlan(openTasks, language),
      });
      return;
    }

    let lastAttemptedPlanModel: string | null = null;
    try {
      const stopInit = trace.startTimer();
      const ai = getGeminiClient();
      trace.markStage('providerInitMs', stopInit());
      const candidates = getCandidateModels();
      const planDeadline = createRequestDeadline(TIMEOUT_CONFIG.jsonTimeoutMs);

      const execPlan = await executeGeminiJsonWithDeadline({
        candidates,
        primaryModel: MODEL_ID,
        deadline: planDeadline,
        minFallbackBudgetMs: TIMEOUT_CONFIG.minFallbackBudgetMs,
        primaryCapMs: TIMEOUT_CONFIG.primaryModelCapMs,
        clientAbortSignal: clientAbortController.signal,
        isClientAborted: () => aborted,
        classifyErrorCode: (err) => formatError(err, language, lastAttemptedPlanModel).code,
        onAttempt: (model, _idx, isFallback) => {
          lastAttemptedPlanModel = model;
          trace.setModel(model);
          if (isFallback) trace.incrementFallback();
        },
        onModelError: (model, err, errCode) => {
          trace.setFailureCode(errCode);
          trace.setProviderStatus(extractErrorStatus(err) ?? formatError(err, language, model).status);
          logUpstreamError('/api/ai/focus-plan', model, err);
        },
        onPrimaryCooldown: (errCode) => {
          runtimeState.triggerPrimaryCooldown(errCode);
        },
        invokeModel: async ({ model, timeoutMs, signal }) => {
          const stopConnect = trace.startTimer();
          const interaction = await ai.interactions.create(
            {
              model,
              input: `Prioritize these open tasks into a balanced, realistic daily time-blocked focus schedule (up to 4 blocks, formatted like "09:00 – 10:30 · Focus — <task>"). Language: ${language === 'ar' ? 'Arabic' : 'English'}.\n\nTasks:\n${JSON.stringify(openTasks)}`,
              system_instruction: 'Return concise, practical time-blocked focus items strictly following the JSON schema.',
              generation_config: { thinking_level: 'minimal' },
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: {
                  type: 'object',
                  properties: {
                    slots: {
                      type: 'array',
                      items: { type: 'string' },
                      description: 'Ordered time-blocked focus schedule entries.',
                    },
                  },
                  required: ['slots'],
                },
              },
              store: false,
            },
            NO_RETRY_OPTIONS(timeoutMs, signal)
          );
          trace.markStage('upstreamConnectMs', stopConnect());

          const rawText = extractInteractionText(interaction);
          if (!rawText) throw new Error('EMPTY_RESPONSE');
          const parsed = parseJsonLoose(rawText) as { slots?: unknown };
          const slots = Array.isArray(parsed.slots)
            ? parsed.slots.map((s) => String(s).trim()).filter(Boolean)
            : [];
          if (slots.length === 0) throw new Error('EMPTY_RESPONSE');
          return slots;
        },
      });

      if (execPlan.aborted || aborted) {
        trace.setFailureCode('CLIENT_ABORTED');
        trace.finish('aborted');
        return;
      }

      const usedModel = execPlan.usedModel ?? MODEL_ID;
      runtimeState.recordSuccess(usedModel);
      trace.setModel(usedModel);
      trace.setProviderStatus(200);
      trace.setFailureCode(null);
      trace.finish('live');

      res.json({
        source: 'gemini',
        model: usedModel,
        requestId: trace.requestId,
        slots: execPlan.value ?? buildFallbackFocusPlan(openTasks, language),
      });
    } catch (err) {
      if (aborted) {
        trace.setFailureCode('CLIENT_ABORTED');
        trace.finish('aborted');
        return;
      }
      const formatted = formatError(err, language, lastAttemptedPlanModel);
      runtimeState.lastFallbackCode = formatted.code;
      runtimeState.lastErrorStatus = extractErrorStatus(err) ?? formatted.status;
      trace.setFailureCode(formatted.code);
      trace.setProviderStatus(extractErrorStatus(err) ?? formatted.status);
      if (formatted.code === 'RATE_LIMIT' || formatted.code === 'QUOTA_EXHAUSTED') {
        runtimeState.triggerRateLimitCooldown(
          formatted.code === 'QUOTA_EXHAUSTED' ? Math.max(formatted.retryAfterMs ?? 0, 60_000) : formatted.retryAfterMs
        );
      }
      trace.finish('fallback_demo');
      res.json({
        source: 'demo',
        requestId: trace.requestId,
        notice: formatted.message,
        slots: buildFallbackFocusPlan(openTasks, language),
      });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({
      code: 'NOT_FOUND',
      message: 'API endpoint not found.',
    });
  });

  app.use('/api', apiErrorHandler);
  await mountFrontendMiddleware(app, { isProd: SERVER_CONFIG.isProd, rootDir: __dirname });
  app.use(apiErrorHandler);

  const server = app.listen(PORT, '0.0.0.0', () => {
    const envReadiness = evaluateProductionEnvReadiness(process.env);
    logStructuredEvent(
      envReadiness.missingRequired.length > 0 ? 'warn' : 'info',
      'server_started',
      {
        port: PORT,
        model: MODEL_ID,
        envReadyForStaging: envReadiness.readyForStaging,
        envMissingCount: envReadiness.missingRequired.length,
        envWarningCount: envReadiness.warnings.length,
        distributedStore: asyncStoreBundle.info.activeBackend,
      }
    );
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logStructuredEvent('info', 'server_shutdown_started', { signal });
    const forceTimer = setTimeout(() => {
      logStructuredEvent('warn', 'server_shutdown_forced', { signal });
      process.exit(1);
    }, 10_000);
    forceTimer.unref();
    server.close((err) => {
      clearTimeout(forceTimer);
      if (err) {
        logStructuredEvent('error', 'server_shutdown_error', { signal, code: 'CLOSE_FAILED' });
        process.exit(1);
      }
      logStructuredEvent('info', 'server_shutdown_complete', { signal });
      process.exit(0);
    });
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start ORBIT server:', err);
  process.exit(1);
});
