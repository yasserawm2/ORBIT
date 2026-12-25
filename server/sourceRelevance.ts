import type { ResearchRecency, ResearchSourceType } from './sourceValidation.ts';

export type ResearchDomain =
  | 'labor_economy'
  | 'education'
  | 'health'
  | 'climate_energy'
  | 'technology'
  | 'general';

export type EvidenceTier = 'direct' | 'supporting' | 'contextual';

export interface DateRangeSpec {
  startYear?: number;
  endYear?: number;
  isHistorical: boolean;
  explicit: boolean;
  label?: string;
}

export interface DomainProfile {
  primary: ResearchDomain;
  secondary: ResearchDomain[];
  isEmploymentFocus: boolean;
  isEducationFocus: boolean;
  isHealthFocus: boolean;
  activeSubtopics: string[];
}

export interface RelevanceCandidate {
  title: string;
  snippet: string;
  publisher: string;
  year: string;
  url: string;
  sourceType: ResearchSourceType;
  authorityScore: number;
  isWikipedia?: boolean;
}

export interface SemanticRelevanceResult {
  score: number;
  tier: EvidenceTier;
  matchedConcepts: string[];
  matchedSubtopics: string[];
  domainMismatch: boolean;
  inRequestedRange: boolean;
  isFoundationalCandidate: boolean;
  reason: string;
}

interface ConceptGroup {
  id: string;
  labelEn: string;
  labelAr: string;
  isSubtopic: boolean;
  weight: number;
  terms: string[];
}

const LABOR_CORE_TERMS = [
  'employment',
  'unemployment',
  'underemployment',
  'labor market',
  'labour market',
  'labor force',
  'labour force',
  'workforce',
  'job market',
  'jobs',
  'job loss',
  'job growth',
  'job creation',
  'job displacement',
  'job polarization',
  'occupational',
  'occupations',
  'occupation',
  'workers',
  'worker',
  'employees',
  'employee',
  'employer',
  'hiring',
  'recruitment',
  'layoffs',
  'layoff',
  'careers',
  'career',
  'wage',
  'wages',
  'salary',
  'salaries',
  'earnings',
  'income inequality',
  'wage inequality',
  'labor share',
  'labour share',
  'future of work',
  'gig economy',
  'employability',
  'reskilling',
  'upskilling',
  'labor demand',
  'labour demand',
  'labor supply',
  'labour supply',
  'working hours',
  'remote work',
  'automation',
  'سوق العمل',
  'العمل',
  'العمالة',
  'الوظائف',
  'وظيفة',
  'وظائف',
  'التوظيف',
  'البطالة',
  'القوى العاملة',
  'العمال',
  'العاملين',
  'الموظفين',
  'الأجور',
  'أجور',
  'الرواتب',
  'راتب',
  'الدخل',
  'المهن',
  'مهنة',
  'مهن',
  'مستقبل العمل',
  'إزاحة الوظائف',
  'فقدان الوظائف',
  'خلق الوظائف',
  'الأتمتة',
  'أتمتة',
  'التسريح',
  'إعادة التأهيل',
  'تطوير المهارات',
  'عدم المساواة',
];

const LABOR_CONCEPT_GROUPS: ConceptGroup[] = [
  {
    id: 'employment_core',
    labelEn: 'Employment & labor market',
    labelAr: 'التوظيف وسوق العمل',
    isSubtopic: false,
    weight: 3.5,
    terms: [
      'employment',
      'unemployment',
      'labor market',
      'labour market',
      'workforce',
      'job market',
      'labor force',
      'labour force',
      'workers',
      'worker',
      'occupations',
      'occupational',
      'hiring',
      'labor demand',
      'labour demand',
      'future of work',
      'jobs',
      'سوق العمل',
      'العمالة',
      'التوظيف',
      'البطالة',
      'القوى العاملة',
      'الوظائف',
      'العمال',
      'مستقبل العمل',
      'المهن',
    ],
  },
  {
    id: 'displacement_automation',
    labelEn: 'Job displacement & automation',
    labelAr: 'إزاحة الوظائف والأتمتة',
    isSubtopic: true,
    weight: 4.0,
    terms: [
      'job displacement',
      'displacement',
      'displaced',
      'displace',
      'automation',
      'automated',
      'automate',
      'task substitution',
      'labor substitution',
      'labour substitution',
      'replacing workers',
      'replacement',
      'job loss',
      'layoffs',
      'layoff',
      'routinization',
      'routine tasks',
      'occupational exposure',
      'ai exposure',
      'exposure to ai',
      'exposure',
      'hollowing out',
      'job destruction',
      'إزاحة الوظائف',
      'إزاحة',
      'فقدان الوظائف',
      'استبدال العمال',
      'استبدال الوظائف',
      'الأتمتة',
      'أتمتة',
      'التسريح',
      'تسريح العمال',
      'تعرض الوظائف',
    ],
  },
  {
    id: 'inequality_wages',
    labelEn: 'Labor-market inequality & wages',
    labelAr: 'عدم المساواة وفجوة الأجور',
    isSubtopic: true,
    weight: 4.0,
    terms: [
      'inequality',
      'wage inequality',
      'income inequality',
      'wage gap',
      'pay gap',
      'earnings gap',
      'wage growth',
      'wages',
      'wage',
      'salary',
      'salaries',
      'earnings',
      'polarization',
      'polarisation',
      'distributional',
      'disparity',
      'disparities',
      'skill premium',
      'skill-biased',
      'labor share',
      'labour share',
      'gini',
      'عدم المساواة',
      'فجوة الأجور',
      'تفاوت الأجور',
      'تفاوت الدخل',
      'الاستقطاب',
      'الأجور',
      'الرواتب',
      'توزيع الدخل',
      'حصة العمل',
    ],
  },
  {
    id: 'emerging_careers',
    labelEn: 'Emerging careers & job creation',
    labelAr: 'المهن الناشئة وخلق الوظائف',
    isSubtopic: true,
    weight: 4.0,
    terms: [
      'emerging careers',
      'emerging jobs',
      'emerging roles',
      'emerging occupations',
      'new occupations',
      'new jobs',
      'job creation',
      'future jobs',
      'future careers',
      'career transition',
      'career pathways',
      'occupational growth',
      'skills demand',
      'skill demand',
      'complementarity',
      'augmentation',
      'human-ai collaboration',
      'task reallocation',
      'مهن ناشئة',
      'وظائف جديدة',
      'وظائف ناشئة',
      'خلق الوظائف',
      'توليد الوظائف',
      'مهارات المستقبل',
      'تكامل',
      'التحول المهني',
      'مسارات مهنية',
    ],
  },
  {
    id: 'reskilling_transition',
    labelEn: 'Reskilling & workforce transition',
    labelAr: 'إعادة التأهيل والتحول المهني',
    isSubtopic: true,
    weight: 2.5,
    terms: [
      'reskilling',
      'upskilling',
      'retraining',
      'workforce training',
      'vocational training',
      'employability',
      'labor transition',
      'labour transition',
      'education-to-employment',
      'school-to-work',
      'skills mismatch',
      'skills gap',
      'إعادة التأهيل',
      'تطوير المهارات',
      'التدريب المهني',
      'قابلية التوظيف',
      'فجوة المهارات',
      'سوق العمل والتعليم',
    ],
  },
  {
    id: 'macro_econ_policy',
    labelEn: 'Productivity & labor policy',
    labelAr: 'الإنتاجية وسياسات العمل',
    isSubtopic: true,
    weight: 2.5,
    terms: [
      'productivity',
      'economic growth',
      'gdp',
      'labor policy',
      'labour policy',
      'social protection',
      'safety net',
      'unemployment insurance',
      'minimum wage',
      'collective bargaining',
      'trade unions',
      'regulation',
      'labor economics',
      'labour economics',
      'إنتاجية',
      'النمو الاقتصادي',
      'سياسات العمل',
      'الحماية الاجتماعية',
      'الحد الأدنى للأجور',
      'اقتصاديات العمل',
    ],
  },
  {
    id: 'ai_tech',
    labelEn: 'AI & digital technology',
    labelAr: 'الذكاء الاصطناعي والتقنية',
    isSubtopic: false,
    weight: 2.0,
    terms: [
      'artificial intelligence',
      'generative ai',
      'genai',
      'large language model',
      'large language models',
      'llm',
      'llms',
      'machine learning',
      'robotics',
      'robots',
      'algorithmic',
      'chatgpt',
      'digital technology',
      'technological change',
      'ai',
      'الذكاء الاصطناعي',
      'الذكاء الاصطناعي التوليدي',
      'النماذج اللغوية',
      'تعلم الآلة',
      'الروبوتات',
      'التغير التكنولوجي',
    ],
  },
];

const EDUCATION_ONLY_TERMS = [
  'classroom',
  'classrooms',
  'flipped classroom',
  'pedagog',
  'curriculum',
  'curricula',
  'k-12',
  'kindergarten',
  'elementary school',
  'primary school',
  'secondary school',
  'high school',
  'middle school',
  'undergraduate',
  'higher education',
  'university student',
  'university students',
  'college student',
  'college students',
  'student learning',
  'students learning',
  'student achievement',
  'student engagement',
  'academic performance',
  'academic achievement',
  'tutoring',
  'intelligent tutoring',
  'e-learning',
  'lesson plan',
  'teacher training',
  'pre-service teacher',
  'preservice teacher',
  'grading',
  'homework',
  'reading comprehension',
  'literacy',
  'numeracy',
  'mooc',
  'lms',
  'schooling',
  'faculty',
  'educational technology',
  'edtech',
  'instructional design',
  'teaching methods',
  'formative assessment',
  'learners',
  'learner',
  'الفصل الدراسي',
  'الفصول الدراسية',
  'التعلم المقلوب',
  'المناهج',
  'المنهج',
  'التربية',
  'التربوية',
  'الطلاب',
  'الطالب',
  'التلاميذ',
  'المدرسة',
  'المدارس',
  'المعلمين',
  'المعلم',
  'التدريس',
  'التعليم العالي',
  'القراءة والكتابة',
  'الامتحانات',
  'الاختبارات الدراسية',
  'التحصيل الدراسي',
  'تكنولوجيا التعليم',
];

const HEALTH_ONLY_TERMS = [
  'anesthesiology',
  'anesthesia',
  'surgical',
  'surgery',
  'patient',
  'patients',
  'clinical',
  'hospital',
  'hospitals',
  'diagnosis',
  'diagnostic',
  'radiology',
  'cancer',
  'oncology',
  'therapy',
  'therapeutic',
  'biomedical',
  'nursing',
  'physician',
  'physicians',
  'pharmacy',
  'disease',
  'mental health',
  'psychiatry',
  'cardiology',
  'medical student',
  'medical education',
  'سريري',
  'مرضى',
  'مريض',
  'تشخيص',
  'مستشفى',
  'جراحة',
  'أورام',
  'علاج',
  'تمريض',
  'صيدلة',
  'التخدير',
];

const EDU_QUERY_REGEX =
  /(education|learning|school|university|student|teacher|curriculum|pedagog|literacy|classroom|tutoring|instruction|higher ed|تعليم|تعلم|مدرس|جامع|طالب|طلاب|معلم|معلمين|مناهج|تربي|تربوي|فصل|تدريس)/i;

const LABOR_QUERY_REGEX =
  /(employment|unemployment|job|jobs|labor|labour|workforce|career|careers|wage|wages|salary|salaries|earnings|inequality|displacement|automation|future of work|occupat|hiring|layoff|reskill|upskill|employability|وظائف|وظيفة|الوظائف|العمل|سوق العمل|العمالة|البطالة|التوظيف|الأجور|الرواتب|المهن|مهن ناشئة|إزاحة الوظائف|فقدان الوظائف|الأتمتة|عدم المساواة|القوى العاملة|إعادة التأهيل|مستقبل العمل)/i;

const HEALTH_QUERY_REGEX =
  /(health|medical|clinical|patient|disease|cancer|therapy|hospital|drug|biomed|radiology|surgery|صحة|طبي|سريري|علاج|مرض|مستشفى|دواء|تشخيص)/i;

const CLIMATE_QUERY_REGEX =
  /(climate|renewable|solar|wind energy|energy transition|sustainability|carbon|emissions|مناخ|طاقة|متجدد|استدامة|شمسية|انبعاثات|كربون)/i;

const TECH_QUERY_REGEX =
  /(software|cloud|edge computing|local-first|database|postgres|sqlite|typography|ios|android|latency|api|architecture|برمجة|سحابي|تطبيقات|قواعد بيانات|معمارية|الخطوط|واجهة)/i;

function normalizeArabicLoose(input: string): string {
  return input
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة(?=$|[^a-zA-Z0-9\u0600-\u06FF])/g, 'ه')
    .replace(/ى(?=$|[^a-zA-Z0-9\u0600-\u06FF])/g, 'ي')
    .toLowerCase();
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesTerm(textLower: string, textArNorm: string, term: string): boolean {
  const isAr = /[\u0600-\u06FF]/.test(term);
  if (isAr) {
    const tNorm = normalizeArabicLoose(term);
    return textLower.includes(term.toLowerCase()) || (tNorm.length >= 2 && textArNorm.includes(tNorm));
  }
  const t = term.toLowerCase();
  if (t.includes(' ') || t.includes('-')) {
    return textLower.includes(t);
  }
  // Word-boundary check for short English terms (especially "ai", "job", "wage")
  const rx = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(t)}(?:$|[^a-z0-9])`, 'i');
  return rx.test(textLower);
}

function countDistinctMatches(textLower: string, textArNorm: string, terms: string[]): string[] {
  const hits: string[] = [];
  for (const term of terms) {
    if (matchesTerm(textLower, textArNorm, term)) {
      hits.push(term);
    }
  }
  return hits;
}

export function parseRequestedDateRange(rawQuery: string, currentYear = new Date().getFullYear()): DateRangeSpec {
  const historicalCue =
    /(history|historical|origin|origins|foundational|seminal|classic|landmark|pioneering|evolution|timeline|early|retrospective|roots|تاريخ|تاريخي|تاريخية|تأسيسي|تأسيسية|جذور|نشأة|تطور|كلاسيكي|مبكر|قديم|ريادي|مرجعي قديم)/i.test(
      rawQuery
    );

  // Explicit range: 2020-2026, 2020–2026, 2020 to 2026, between 2020 and 2026, بين 2020 و2026, من 2020 إلى 2026
  const rangeMatch = rawQuery.match(
    /(?:between|from|من|بين)?\s*(19[5-9]\d|20[0-2]\d)\s*(?:[-–—]|to|and|through|until|إلى|الى|و|حتى)\s*(19[5-9]\d|20[0-2]\d)/i
  );
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    const startYear = Math.min(a, b);
    const endYear = Math.max(a, b);
    return {
      startYear,
      endYear,
      isHistorical: historicalCue || endYear < 2020 || startYear < 2010,
      explicit: true,
      label: `${startYear}–${endYear}`,
    };
  }

  // Open lower bound: since 2022, after 2021, from 2022, منذ 2022, بعد 2021
  const sinceMatch = rawQuery.match(/(?:since|from|after|منذ|بعد|بداية من)\s*(19[5-9]\d|20[0-2]\d)/i);
  if (sinceMatch) {
    const startYear = Number(sinceMatch[1]);
    return {
      startYear,
      endYear: currentYear,
      isHistorical: historicalCue || startYear < 2010,
      explicit: true,
      label: `${startYear}–${currentYear}`,
    };
  }

  // Open upper bound: before 2018, until 2019, pre-2020, قبل 2018, حتى 2019
  const beforeMatch = rawQuery.match(/(?:before|until|pre[- ]|قبل|حتى)\s*(19[5-9]\d|20[0-2]\d)/i);
  if (beforeMatch) {
    const endYear = Number(beforeMatch[1]);
    return {
      endYear,
      isHistorical: true,
      explicit: true,
      label: `≤${endYear}`,
    };
  }

  // Relative window: last N years / past N years / آخر N سنوات
  const lastYearsEn = rawQuery.match(/(?:last|past)\s+(\d{1,2})\s+years?/i);
  const lastYearsAr = rawQuery.match(/(?:آخر|اخر|خلال)\s+(\d{1,2})\s*(?:سنوات|أعوام|عاما|عام|سنة)/i);
  const relN = lastYearsEn ? Number(lastYearsEn[1]) : lastYearsAr ? Number(lastYearsAr[1]) : 0;
  if (relN >= 1 && relN <= 30) {
    const startYear = currentYear - relN;
    return {
      startYear,
      endYear: currentYear,
      isHistorical: historicalCue,
      explicit: true,
      label: `${startYear}–${currentYear}`,
    };
  }

  // Default: prioritize 2022-2026 for current research without rejecting older foundational works
  return {
    startYear: historicalCue ? undefined : 2022,
    endYear: historicalCue ? undefined : currentYear,
    isHistorical: historicalCue,
    explicit: false,
  };
}

export function detectResearchDomain(rawQuery: string, scope: string): DomainProfile {
  const lower = rawQuery.toLowerCase();
  const arNorm = normalizeArabicLoose(rawQuery);

  const laborMatches = LABOR_CONCEPT_GROUPS.filter((g) => g.id !== 'ai_tech').filter((g) =>
    g.terms.some((t) => matchesTerm(lower, arNorm, t))
  );
  const hasExplicitLabor = LABOR_QUERY_REGEX.test(rawQuery);
  const hasExplicitEdu = EDU_QUERY_REGEX.test(rawQuery);
  const hasExplicitHealth = HEALTH_QUERY_REGEX.test(rawQuery);
  const hasExplicitClimate = CLIMATE_QUERY_REGEX.test(rawQuery);
  const hasExplicitTech = TECH_QUERY_REGEX.test(rawQuery);

  // Determine strong classroom/education pedagogy intent vs labor/workforce intent
  const strongClassroomCue =
    /(classroom|pedagog|curriculum|school|k-12|student|teacher|tutoring|higher education|university|literacy|فصل|مناهج|تربي|مدرس|طالب|طلاب|معلم|تدريس|التعليم العالي|جامع)/i.test(
      rawQuery
    );
  const strongLaborCue =
    /(employment|unemployment|job displacement|job loss|labor market|labour market|workforce|future of work|emerging careers|emerging jobs|wage|wages|salary|salaries|inequality|layoffs|automation|occupations|سوق العمل|العمالة|الوظائف|وظائف|التوظيف|البطالة|إزاحة الوظائف|فقدان الوظائف|الأتمتة|عدم المساواة|الأجور|الرواتب|المهن|مهن ناشئة|مستقبل العمل|القوى العاملة)/i.test(
      rawQuery
    );

  const activeSubtopics = laborMatches.filter((g) => g.isSubtopic).map((g) => g.id);

  let primary: ResearchDomain = 'general';
  const secondary: ResearchDomain[] = [];

  if (strongLaborCue || (hasExplicitLabor && !strongClassroomCue)) {
    primary = 'labor_economy';
    if (strongClassroomCue) secondary.push('education');
    if (hasExplicitHealth) secondary.push('health');
    if (hasExplicitClimate) secondary.push('climate_energy');
  } else if (strongClassroomCue || hasExplicitEdu) {
    primary = 'education';
    if (hasExplicitLabor) secondary.push('labor_economy');
  } else if (hasExplicitHealth) {
    primary = 'health';
  } else if (hasExplicitClimate) {
    primary = 'climate_energy';
  } else if (hasExplicitTech || scope === 'technical') {
    primary = 'technology';
  } else if (scope === 'market' || scope === 'strategy') {
    primary = 'labor_economy';
  }

  return {
    primary,
    secondary,
    isEmploymentFocus: primary === 'labor_economy' && (strongLaborCue || hasExplicitLabor),
    isEducationFocus: primary === 'education' || (primary === 'labor_economy' && strongClassroomCue),
    isHealthFocus: primary === 'health',
    activeSubtopics,
  };
}

export function scoreSemanticRelevance(
  src: RelevanceCandidate,
  rawQuery: string,
  scope: string,
  queryTokens: string[],
  dateRange?: DateRangeSpec
): SemanticRelevanceResult {
  const effectiveDateRange = dateRange ?? parseRequestedDateRange(rawQuery);
  const domain = detectResearchDomain(rawQuery, scope);

  const titleLower = (src.title || '').toLowerCase().replace(/[-_]+/g, ' ');
  const snippetLower = (src.snippet || '').toLowerCase().replace(/[-_]+/g, ' ');
  const pubLower = (src.publisher || '').toLowerCase();
  const titleAr = normalizeArabicLoose(titleLower);
  const snippetAr = normalizeArabicLoose(snippetLower);
  const combinedLower = `${titleLower} ${snippetLower}`;
  const combinedAr = `${titleAr} ${snippetAr}`;

  const yearNum = /^\d{4}$/.test(src.year) ? Number(src.year) : undefined;
  const inRequestedRange =
    yearNum === undefined
      ? !effectiveDateRange.explicit
      : (effectiveDateRange.startYear === undefined || yearNum >= effectiveDateRange.startYear) &&
        (effectiveDateRange.endYear === undefined || yearNum <= effectiveDateRange.endYear);

  const isFoundationalCandidate =
    yearNum !== undefined && yearNum >= 1950 && yearNum < (effectiveDateRange.startYear ?? 2022);

  // Detect domain-specific cues inside the candidate paper
  const laborTitleHits = countDistinctMatches(titleLower, titleAr, LABOR_CORE_TERMS);
  const laborSnippetHits = countDistinctMatches(snippetLower, snippetAr, LABOR_CORE_TERMS);
  const eduTitleHits = countDistinctMatches(titleLower, titleAr, EDUCATION_ONLY_TERMS);
  const eduSnippetHits = countDistinctMatches(snippetLower, snippetAr, EDUCATION_ONLY_TERMS);
  const healthTitleHits = countDistinctMatches(titleLower, titleAr, HEALTH_ONLY_TERMS);

  // --- Literal & stem token overlap (preserving existing bilingual matching) ---
  let literalScore = 0;
  let literalMatches = 0;
  for (const tok of queryTokens) {
    const isAr = /[\u0600-\u06FF]/.test(tok);
    const probe = isAr ? normalizeArabicLoose(tok) : tok.toLowerCase();
    if (probe.length < 3) continue;
    const stems =
      !isAr && probe.length >= 5
        ? [probe, probe.replace(/(ies)$/i, 'y'), probe.replace(/(es|s)$/i, '')]
        : [probe];
    const inTitle = stems.some((st) => st.length >= 3 && (isAr ? titleAr.includes(st) : titleLower.includes(st)));
    const inSnippet = stems.some((st) => st.length >= 3 && (isAr ? snippetAr.includes(st) : snippetLower.includes(st)));
    if (inTitle) {
      literalMatches += 1;
      literalScore += 3.0;
    } else if (inSnippet) {
      literalMatches += 1;
      literalScore += 1.2;
    }
  }

  // --- Specialized Employment / Future-of-Work semantic scoring ---
  if (domain.isEmploymentFocus) {
    const matchedGroups: ConceptGroup[] = [];
    const matchedSubtopics: string[] = [];
    let conceptScore = 0;
    let titleSubtopicHits = 0;
    let coreLaborGroupHit = false;
    let reskillingOnly = false;

    for (const group of LABOR_CONCEPT_GROUPS) {
      const qNeedsGroup = group.terms.some((t) =>
        matchesTerm(rawQuery.toLowerCase(), normalizeArabicLoose(rawQuery), t)
      );
      const tHit = group.terms.some((t) => matchesTerm(titleLower, titleAr, t));
      const sHit = group.terms.some((t) => matchesTerm(snippetLower, snippetAr, t));
      if (!tHit && !sHit) continue;

      matchedGroups.push(group);
      if (group.isSubtopic) {
        matchedSubtopics.push(group.labelEn);
      }
      if (
        group.id === 'employment_core' ||
        group.id === 'displacement_automation' ||
        group.id === 'inequality_wages' ||
        group.id === 'emerging_careers'
      ) {
        coreLaborGroupHit = true;
      }

      const multiplier = qNeedsGroup ? 1.25 : 0.75;
      if (tHit) {
        conceptScore += group.weight * multiplier * 1.4;
        if (group.isSubtopic) titleSubtopicHits += 1;
      } else {
        conceptScore += group.weight * multiplier * 0.85;
      }
    }

    reskillingOnly =
      matchedGroups.length > 0 &&
      matchedGroups.every((g) => g.id === 'reskilling_transition' || g.id === 'ai_tech');

    // Cross-domain mismatch rejection:
    // 1. Clinical/medical papers (e.g. "AI in Anesthesiology") on an employment query
    if (!domain.isHealthFocus && healthTitleHits.length > 0 && laborTitleHits.length === 0) {
      return {
        score: 0,
        tier: 'contextual',
        matchedConcepts: matchedGroups.map((g) => g.id),
        matchedSubtopics,
        domainMismatch: true,
        inRequestedRange,
        isFoundationalCandidate,
        reason: 'Clinical/medical paper unrelated to employment or labor markets.',
      };
    }

    // 2. Education/classroom/pedagogy papers without genuine labor-market / employment substance
    const isEduJournal = /(journal of education|higher education|education sciences|educational technology|computers & education|teaching|pedagog|curriculum|classroom|school|literacy|learning environments|مجلة التربية|التعليم العالي|تكنولوجيا التعليم|المناهج وطرق التدريس)/i.test(
      pubLower
    );
    const hasHardLaborSignal =
      laborTitleHits.length >= 1 ||
      (coreLaborGroupHit && (laborSnippetHits.length >= 2 || titleSubtopicHits >= 1));

    if (
      !domain.isEducationFocus &&
      ((eduTitleHits.length > 0 && laborTitleHits.length === 0) ||
        (isEduJournal && laborTitleHits.length === 0) ||
        (eduTitleHits.length >= 2 && laborTitleHits.length <= 1 && !hasHardLaborSignal) ||
        (eduSnippetHits.length >= 3 && laborTitleHits.length === 0 && laborSnippetHits.length < 2))
    ) {
      return {
        score: 0,
        tier: 'contextual',
        matchedConcepts: matchedGroups.map((g) => g.id),
        matchedSubtopics,
        domainMismatch: true,
        inRequestedRange,
        isFoundationalCandidate,
        reason: 'Education/classroom-focused paper lacking direct labor-market or employment evidence.',
      };
    }

    // 3. Require genuine labor-market / employment relevance (never accept AI-only papers)
    const nonAiGroups = matchedGroups.filter((g) => g.id !== 'ai_tech');
    if (nonAiGroups.length === 0 || (!coreLaborGroupHit && !reskillingOnly)) {
      return {
        score: 0,
        tier: 'contextual',
        matchedConcepts: matchedGroups.map((g) => g.id),
        matchedSubtopics,
        domainMismatch: false,
        inRequestedRange,
        isFoundationalCandidate,
        reason: 'Does not address employment, workforce, wages, displacement, or emerging careers.',
      };
    }

    // Bonus for authoritative labor/economics venues & institutions
    const laborVenueBonus =
      /(world bank|ilo|international labour|oecd|imf|nber|brookings|mckinsey|labour economics|labor economics|journal of economic|economic perspectives|industrial relations|work, employment|human relations|future of work|economic policy|applied economics|اقتصاد|العمل|العمالة)/i.test(
        pubLower
      )
        ? 3.0
        : 0;

    // Bonus for multi-subtopic alignment with what the user actually asked
    const requestedSubtopicHits = domain.activeSubtopics.filter((id) =>
      matchedGroups.some((g) => g.id === id)
    ).length;

    const totalScore =
      conceptScore +
      Math.min(literalScore * 0.45, 6) +
      laborVenueBonus +
      requestedSubtopicHits * 2.0;

    const isBridgeTitle =
      /(education[- ]to[- ]employment|school[- ]to[- ]work|reskilling|upskilling|retraining|workforce training|vocational training|employability|إعادة التأهيل|تطوير المهارات|التدريب المهني|قابلية التوظيف)/i.test(
        titleLower
      );
    const titleHasPrimaryOutcome =
      /(job displacement|job loss|layoffs|wage inequality|income inequality|wage gap|polarization|emerging careers|emerging jobs|new occupations|job creation|labor share|إزاحة الوظائف|فقدان الوظائف|فجوة الأجور|عدم المساواة|مهن ناشئة|خلق الوظائف)/i.test(
        titleLower
      );

    // Separate strictly into direct | supporting | contextual
    let tier: EvidenceTier;
    const isStrongDirect =
      !reskillingOnly &&
      coreLaborGroupHit &&
      (laborTitleHits.length >= 1 || titleSubtopicHits >= 1) &&
      (requestedSubtopicHits >= 1 || nonAiGroups.length >= 2 || matchedGroups.length >= 3) &&
      inRequestedRange &&
      !(isBridgeTitle && !titleHasPrimaryOutcome);

    const isEduBridgeOnly =
      eduTitleHits.length > 0 && laborTitleHits.length >= 1;

    if (isStrongDirect && !isEduBridgeOnly) {
      tier = 'direct';
    } else if (
      !inRequestedRange &&
      effectiveDateRange.explicit &&
      !effectiveDateRange.isHistorical
    ) {
      // Pre-range papers on an explicitly dated query stay contextual/foundational, never direct recent evidence.
      tier = 'contextual';
    } else if (
      (coreLaborGroupHit && (requestedSubtopicHits >= 1 || nonAiGroups.length >= 1)) ||
      (reskillingOnly && inRequestedRange && (laborTitleHits.length > 0 || laborSnippetHits.length >= 2))
    ) {
      tier = 'supporting';
    } else {
      tier = 'contextual';
    }

    // If a pre-2022 paper is genuinely foundational and matches direct terms without an explicit recent-only request,
    // label it contextual unless the query itself is historical/foundational.
    if (
      !inRequestedRange &&
      !effectiveDateRange.isHistorical &&
      tier === 'direct'
    ) {
      tier = 'contextual';
    }

    return {
      score: totalScore,
      tier,
      matchedConcepts: matchedGroups.map((g) => g.id),
      matchedSubtopics,
      domainMismatch: false,
      inRequestedRange,
      isFoundationalCandidate,
      reason:
        tier === 'direct'
          ? 'Directly studies core employment, displacement, inequality, or emerging-career dynamics.'
          : tier === 'supporting'
          ? 'Addresses a secondary or bridging workforce aspect relevant to the question.'
          : 'Provides broader background or earlier pre-range context only.',
    };
  }

  // --- General / Education / Health / Technical semantic scoring ---
  if (queryTokens.length === 0) {
    return {
      score: 1,
      tier: 'contextual',
      matchedConcepts: [],
      matchedSubtopics: [],
      domainMismatch: false,
      inRequestedRange,
      isFoundationalCandidate,
      reason: 'General background match.',
    };
  }

  if (literalMatches === 0) {
    return {
      score: 0,
      tier: 'contextual',
      matchedConcepts: [],
      matchedSubtopics: [],
      domainMismatch: false,
      inRequestedRange,
      isFoundationalCandidate,
      reason: 'No query keyword match in title or abstract.',
    };
  }

  if (queryTokens.length >= 3 && literalMatches < 2) {
    return {
      score: 0,
      tier: 'contextual',
      matchedConcepts: [],
      matchedSubtopics: [],
      domainMismatch: false,
      inRequestedRange,
      isFoundationalCandidate,
      reason: 'Single-keyword accidental match rejected.',
    };
  }
  if (queryTokens.length >= 4 && literalScore < 2.6) {
    return {
      score: 0,
      tier: 'contextual',
      matchedConcepts: [],
      matchedSubtopics: [],
      domainMismatch: false,
      inRequestedRange,
      isFoundationalCandidate,
      reason: 'Weak abstract-only overlap rejected.',
    };
  }

  const coverage = literalMatches / Math.max(1, Math.min(queryTokens.length, 5));
  const titleHitsCount = queryTokens.filter((tok) => {
    const isAr = /[\u0600-\u06FF]/.test(tok);
    const probe = isAr ? normalizeArabicLoose(tok) : tok.toLowerCase();
    return probe.length >= 3 && (isAr ? titleAr.includes(probe) : titleLower.includes(probe));
  }).length;

  let tier: EvidenceTier = 'contextual';
  if (src.sourceType === 'encyclopedia' || src.isWikipedia) {
    tier = 'contextual';
  } else if (coverage >= 0.5 && titleHitsCount >= 1 && (inRequestedRange || effectiveDateRange.isHistorical)) {
    tier = 'direct';
  } else if (coverage >= 0.35 && (inRequestedRange || effectiveDateRange.isHistorical)) {
    tier = 'supporting';
  } else {
    tier = 'contextual';
  }

  return {
    score: literalScore,
    tier,
    matchedConcepts: [],
    matchedSubtopics: [],
    domainMismatch: false,
    inRequestedRange,
    isFoundationalCandidate,
    reason:
      tier === 'direct'
        ? 'Directly matches the core query terms in title and abstract.'
        : tier === 'supporting'
        ? 'Covers a relevant secondary dimension of the query.'
        : 'Provides background or pre-range historical context only.',
  };
}

export function classifyEvidenceAlignedRecency(
  yearStr: string,
  dateRange: DateRangeSpec,
  markedFoundational = false
): ResearchRecency | undefined {
  if (!/^\d{4}$/.test(yearStr)) return undefined;
  const year = Number(yearStr);
  const floor = dateRange.startYear ?? 2022;
  const ceiling = dateRange.endYear ?? 2026;
  if (year >= floor && year <= ceiling) {
    return dateRange.isHistorical && year < 2015 ? 'foundational' : 'recent';
  }
  if (year >= 1950 && year < floor) {
    return markedFoundational || dateRange.isHistorical ? 'foundational' : 'archive';
  }
  return undefined;
}

export interface ClaimAlignmentSource {
  sourceType: ResearchSourceType;
  evidenceTier?: EvidenceTier;
  recency?: ResearchRecency;
  year: string;
}

/**
 * Enforces evidence-to-claim alignment:
 * - Never allow "Verified finding" / "نتيجة بحثية" with zero citations or only encyclopedia sources.
 * - Never allow "Verified finding" / "نتيجة بحثية" citing ONLY contextual sources; downgrade to Contextual background.
 * - Never present pre-range older sources as recent verified findings; relabel as Foundational/Earlier study.
 */
export function enforceFindingEvidenceAlignment(
  finding: string,
  sources: ClaimAlignmentSource[],
  replyInArabic: boolean
): string {
  const cites = Array.from(finding.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)).flatMap((m) =>
    m[1].split(',').map((n) => Number(n.trim()))
  );
  const validCited = cites
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= sources.length)
    .map((n) => ({ num: n, src: sources[n - 1] }));

  const hasVerifiedPrefixEn = /^(?:Recent verified finding|Verified finding)(?:\s*\[[^\]]*\])?(?:\s*\(\d{4}\))?\s*:\s*/i;
  const hasVerifiedPrefixAr = /^(?:نتيجة بحثية حديثة|نتيجة بحثية)(?:\s*\[[^\]]*\])?(?:\s*\(\d{4}\))?\s*:\s*/;
  const hasFoundationalPrefixEn = /^(?:Foundational study|Earlier study)(?:\s*\[[^\]]*\])?(?:\s*\(\d{4}\))?\s*:\s*/i;
  const hasFoundationalPrefixAr = /^(?:دراسة تأسيسية|دراسة سابقة)(?:\s*\[[^\]]*\])?(?:\s*\(\d{4}\))?\s*:\s*/;

  const isClaimingVerified = hasVerifiedPrefixEn.test(finding) || hasVerifiedPrefixAr.test(finding);
  const isClaimingFoundational = hasFoundationalPrefixEn.test(finding) || hasFoundationalPrefixAr.test(finding);

  if (validCited.length === 0) {
    if (isClaimingVerified || isClaimingFoundational) {
      return finding
        .replace(hasVerifiedPrefixEn, 'General analysis: ')
        .replace(hasFoundationalPrefixEn, 'General analysis: ')
        .replace(hasVerifiedPrefixAr, 'تحليل عام: ')
        .replace(hasFoundationalPrefixAr, 'تحليل عام: ');
    }
    return finding;
  }

  const academicCited = validCited.filter(
    (c) => c.src.sourceType === 'peer_reviewed' || c.src.sourceType === 'institution'
  );
  if (academicCited.length === 0) {
    return finding
      .replace(hasVerifiedPrefixEn, 'General analysis: ')
      .replace(hasFoundationalPrefixEn, 'General analysis: ')
      .replace(hasVerifiedPrefixAr, 'تحليل عام: ')
      .replace(hasFoundationalPrefixAr, 'تحليل عام: ');
  }

  const hasDirectOrSupporting = academicCited.some(
    (c) => c.src.evidenceTier === 'direct' || c.src.evidenceTier === 'supporting' || !c.src.evidenceTier
  );
  const onlyContextual = academicCited.every((c) => c.src.evidenceTier === 'contextual');
  const onlyOlder = academicCited.every(
    (c) => c.src.recency === 'foundational' || c.src.recency === 'archive'
  );

  const citeNums = Array.from(new Set(academicCited.map((c) => c.num))).sort((a, b) => a - b);
  const yearLabel = /^\d{4}$/.test(academicCited[0].src.year) ? ` (${academicCited[0].src.year})` : '';

  if (isClaimingVerified && onlyContextual) {
    if (onlyOlder) {
      const prefix = replyInArabic
        ? `دراسة تأسيسية [${citeNums.join(', ')}]${yearLabel}: `
        : `Foundational context [${citeNums.join(', ')}]${yearLabel}: `;
      return finding
        .replace(hasVerifiedPrefixEn, prefix)
        .replace(hasVerifiedPrefixAr, prefix);
    }
    const prefix = replyInArabic
      ? `سياق عام [${citeNums.join(', ')}]: `
      : `Contextual background [${citeNums.join(', ')}]: `;
    return finding
      .replace(hasVerifiedPrefixEn, prefix)
      .replace(hasVerifiedPrefixAr, prefix);
  }

  if (isClaimingVerified && onlyOlder && hasDirectOrSupporting) {
    const isFoundational = academicCited.some((c) => c.src.recency === 'foundational');
    const prefix = replyInArabic
      ? `${isFoundational ? 'دراسة تأسيسية' : 'دراسة سابقة'} [${citeNums.join(', ')}]${yearLabel}: `
      : `${isFoundational ? 'Foundational study' : 'Earlier study'} [${citeNums.join(', ')}]${yearLabel}: `;
    return finding
      .replace(hasVerifiedPrefixEn, prefix)
      .replace(hasVerifiedPrefixAr, prefix);
  }

  return finding;
}

export function buildDiagnosticsSummary(params: {
  discoveredTotal: number;
  foundTotal: number;
  acceptedTotal: number;
  unrelated: number;
  lowQualityOrWiki: number;
  duplicate: number;
  invalidMetadata: number;
}): {
  discoveredTotal: number;
  uniqueTotal: number;
  uniqueRejectedTotal: number;
  rawAccountedMatches: boolean;
  uniqueAccountedMatches: boolean;
} {
  const uniqueRejectedTotal = params.unrelated + params.lowQualityOrWiki;
  return {
    discoveredTotal: params.discoveredTotal,
    uniqueTotal: params.foundTotal,
    uniqueRejectedTotal,
    rawAccountedMatches:
      params.discoveredTotal === params.foundTotal + params.duplicate + params.invalidMetadata,
    uniqueAccountedMatches: params.foundTotal === params.acceptedTotal + uniqueRejectedTotal,
  };
}
