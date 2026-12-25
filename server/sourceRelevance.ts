import type { ResearchRecency, ResearchSourceType } from './sourceValidation.ts';

export type ResearchDomain =
  | 'labor_economy'
  | 'education'
  | 'health'
  | 'climate_energy'
  | 'technology'
  | 'general';

export type EvidenceTier = 'direct' | 'supporting' | 'contextual' | 'excluded';

export type EducationLevel =
  | 'higher_education'
  | 'k12'
  | 'vocational'
  | 'general_education'
  | 'unknown';

export type PopulationMatch =
  | 'exact'
  | 'broad'
  | 'adjacent_k12'
  | 'adjacent_higher_ed'
  | 'mismatch'
  | 'not_specified';

export type StudyType =
  | 'empirical'
  | 'descriptive_qualitative'
  | 'literature_review'
  | 'theoretical_framework'
  | 'unknown';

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
  targetEducationLevel: EducationLevel;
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
  providerRawType?: string;
  educationLevels?: string[];
  doi?: string;
  isbn?: string[];
}

export type MatchType =
  | 'exact_constrained'
  | 'exact_general'
  | 'broad_topic_only'
  | 'contextual_only';

export interface ConstraintItem {
  id: string;
  labelEn: string;
  labelAr: string;
  terms: string[];
  category: 'discipline' | 'geography' | 'technical_method';
  required: boolean;
}

export type AiScope = 'generative_ai' | 'general_ai' | 'non_ai';

export type PublicationFormat =
  | 'journal_article'
  | 'edited_book'
  | 'book'
  | 'book_chapter'
  | 'review_article'
  | 'conference_paper'
  | 'report'
  | 'preprint'
  | 'unknown';

export interface SampleAndDesignDetails {
  initialSample?: number;
  finalSample?: number;
  excludedCount?: number;
  caseCount?: number;
  designLabel?: string;
  summaryEn?: string;
  summaryAr?: string;
}

export interface QueryProfile {
  coreTopic: string[];
  disciplines: ConstraintItem[];
  targetAudience: EducationLevel;
  geographies: ConstraintItem[];
  technicalMethodConstraints: ConstraintItem[];
  hasStrictConstraints: boolean;
  aiScopeRequired?: 'generative_ai' | 'general_ai' | 'none';
}

export interface ConstraintEvaluation {
  matchedIds: string[];
  missingIds: string[];
  missingLabelsEn: string[];
  missingLabelsAr: string[];
  matchedRequiredCount: number;
  requiredCount: number;
  allRequiredConstraintsMatched: boolean;
  matchType: MatchType;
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
  sourceEducationLevel: EducationLevel;
  populationMatch: PopulationMatch;
  studyType: StudyType;
  studyTypeReason: string;
  queryProfile?: QueryProfile;
  constraintEval?: ConstraintEvaluation;
  aiScope?: AiScope;
  publicationFormat?: PublicationFormat;
  sampleDetails?: SampleAndDesignDetails;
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
    if (textLower.includes(term.toLowerCase())) return true;
    if (tNorm.length < 2) return false;
    // Short Arabic terms (<= 3 chars, e.g. طب, مصر) use loose boundary matching to avoid false substrings
    if (tNorm.length <= 3) {
      const rx = new RegExp(`(?:^|[^a-z0-9\\u0600-\\u06FF])(?:و|ف|ب|ل|ك)?(?:ال)?${escapeRegex(tNorm)}(?:$|[^a-z0-9\\u0600-\\u06FF])`, 'i');
      return rx.test(textArNorm);
    }
    return textArNorm.includes(tNorm);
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

const HIGHER_ED_TERMS = [
  'higher education',
  'tertiary education',
  'university',
  'universities',
  'college',
  'colleges',
  'undergraduate',
  'undergraduates',
  'postgraduate',
  'graduate student',
  'graduate students',
  'doctoral',
  'phd student',
  'faculty',
  'professor',
  'lecturer',
  'campus',
  'bachelor',
  'master degree',
  "master's",
  'college student',
  'college students',
  'university student',
  'university students',
  'academic staff',
  'stem undergraduate',
  'medical student',
  'engineering student',
  'التعليم الجامعي',
  'التعليم العالي',
  'الجامعي',
  'الجامعية',
  'الجامعة',
  'الجامعات',
  'طلاب الجامعات',
  'طلبة الجامعات',
  'طالب جامعي',
  'طلاب الجامعة',
  'المرحلة الجامعية',
  'البكالوريوس',
  'الماجستير',
  'الدراسات العليا',
  'أعضاء هيئة التدريس',
  'كلية',
  'كليات',
];

const K12_TERMS = [
  'k-12',
  'k12',
  'kindergarten',
  'preschool',
  'pre-school',
  'elementary school',
  'elementary classroom',
  'elementary classrooms',
  'elementary student',
  'elementary students',
  'primary school',
  'primary education',
  'primary classroom',
  'middle school',
  'junior high',
  'secondary school',
  'secondary education',
  'high school',
  'schoolchild',
  'schoolchildren',
  'school student',
  'school students',
  'pupils',
  'pupil',
  'grade 1',
  'grade 2',
  'grade 3',
  'grade 4',
  'grade 5',
  'grade 6',
  'grade 7',
  'grade 8',
  'grade 9',
  'grade 10',
  'grade 11',
  'grade 12',
  'grades k-12',
  'early childhood',
  'المدرسة الابتدائية',
  'المرحلة الابتدائية',
  'طلاب الابتدائية',
  'تلاميذ الابتدائية',
  'التعليم الابتدائي',
  'المدرسة الإعدادية',
  'المرحلة الإعدادية',
  'المرحلة المتوسطة',
  'المدرسة الثانوية',
  'المرحلة الثانوية',
  'طلاب الثانوية',
  'التعليم الثانوي',
  'المدارس الابتدائية',
  'المدارس الثانوية',
  'رياض الأطفال',
  'التعليم العام',
  'التعليم المدرسي',
  'الصف الرابع',
  'الصف الخامس',
  'الصف السادس',
  'التلاميذ',
];

const VOCATIONAL_TERMS = [
  'vocational education',
  'vocational training',
  'tvet',
  'technical education',
  'apprenticeship',
  'community college',
  'trade school',
  'التعليم المهني',
  'التدريب المهني',
  'التعليم التقني',
];

export function detectTargetEducationLevel(text: string): EducationLevel {
  if (!text) return 'unknown';
  const lower = text.toLowerCase();
  const arNorm = normalizeArabicLoose(text);
  const higherHits = countDistinctMatches(lower, arNorm, HIGHER_ED_TERMS);
  const k12Hits = countDistinctMatches(lower, arNorm, K12_TERMS);
  const vocHits = countDistinctMatches(lower, arNorm, VOCATIONAL_TERMS);

  if (higherHits.length > 0 && k12Hits.length === 0) return 'higher_education';
  if (k12Hits.length > 0 && higherHits.length === 0) return 'k12';
  if (vocHits.length > 0 && higherHits.length === 0 && k12Hits.length === 0) return 'vocational';
  if (higherHits.length > 0 && k12Hits.length > 0) {
    return higherHits.length >= k12Hits.length ? 'higher_education' : 'k12';
  }
  if (EDU_QUERY_REGEX.test(text)) return 'general_education';
  return 'unknown';
}

export function detectSourceEducationLevel(src: Pick<RelevanceCandidate, 'title' | 'snippet' | 'publisher' | 'educationLevels'>): EducationLevel {
  // 1. Trust official structured educationlevel tags from ERIC when available
  if (Array.isArray(src.educationLevels) && src.educationLevels.length > 0) {
    const joined = src.educationLevels.join(' ').toLowerCase();
    const hasHigher = /(higher education|postsecondary|undergraduate|graduate|two year colleges|adult education|college)/i.test(joined);
    const hasK12 = /(elementary|secondary|kindergarten|preschool|early childhood|primary|middle school|high school|grade \d|junior high)/i.test(joined);
    if (hasHigher && !hasK12) return 'higher_education';
    if (hasK12 && !hasHigher) return 'k12';
  }

  // 2. Strong title signals
  const titleLower = (src.title || '').toLowerCase().replace(/[-_]+/g, ' ');
  const titleAr = normalizeArabicLoose(titleLower);
  const titleHigher = countDistinctMatches(titleLower, titleAr, HIGHER_ED_TERMS);
  const titleK12 = countDistinctMatches(titleLower, titleAr, K12_TERMS);
  if (titleHigher.length > 0 && titleK12.length === 0) return 'higher_education';
  if (titleK12.length > 0 && titleHigher.length === 0) return 'k12';

  // 3. Venue / journal signals
  const pubLower = (src.publisher || '').toLowerCase();
  const pubHigher = /(higher education|university|college|undergraduate|postgraduate|التعليم العالي|الجامعي)/.test(pubLower);
  const pubK12 = /(elementary|primary school|secondary school|high school|early childhood|k-12|childhood education)/.test(pubLower);
  if (pubHigher && !pubK12 && titleK12.length === 0) return 'higher_education';
  if (pubK12 && !pubHigher && titleHigher.length === 0) return 'k12';

  // 4. Abstract/snippet signals
  const snipLower = (src.snippet || '').toLowerCase().replace(/[-_]+/g, ' ');
  const snipAr = normalizeArabicLoose(snipLower);
  const snipHigher = countDistinctMatches(snipLower, snipAr, HIGHER_ED_TERMS);
  const snipK12 = countDistinctMatches(snipLower, snipAr, K12_TERMS);
  const snipVoc = countDistinctMatches(snipLower, snipAr, VOCATIONAL_TERMS);

  if (snipHigher.length > 0 && snipK12.length === 0) return 'higher_education';
  if (snipK12.length > 0 && snipHigher.length === 0) return 'k12';
  if (snipVoc.length > 0 && snipHigher.length === 0 && snipK12.length === 0) return 'vocational';
  if (snipHigher.length > 0 && snipK12.length > 0) {
    return snipHigher.length >= snipK12.length ? 'higher_education' : 'k12';
  }
  return 'unknown';
}

const GENAI_REGEX =
  /\b(generative ai|generative artificial intelligence|gen\s*ai|genai|chatgpt|gpt[- ]?[345o]|large language model|large language models|llms?|foundation model|foundation models|diffusion model|text[- ]to[- ]image|claude|gemini|copilot|prompt engineering)\b|(?:الذكاء الاصطناعي التوليدي|توليدي|النماذج اللغوية الكبيرة|نموذج لغوي كبير|شات جي بي تي|تشات جي بي تي|جي بي تي)/i;

const GENERAL_AI_REGEX =
  /\b(artificial intelligence|\bai\b|machine learning|deep learning|neural network|intelligent tutoring|adaptive learning|ai literacy|ai tool|ai tools|ai adoption)\b|(?:الذكاء الاصطناعي|ذكاء اصطناعي|تعلم الآلة|تعلم آلي|التعلم العميق)/i;

export function queryRequestsGenerativeAi(rawQuery: string): boolean {
  return GENAI_REGEX.test(rawQuery || '');
}

export function classifyAiScope(src: Pick<RelevanceCandidate, 'title' | 'snippet'>): AiScope {
  const text = `${src.title || ''} ${src.snippet || ''}`;
  if (GENAI_REGEX.test(text)) return 'generative_ai';
  if (GENERAL_AI_REGEX.test(text)) return 'general_ai';
  return 'non_ai';
}

export function classifyPublicationFormat(
  src: Pick<RelevanceCandidate, 'title' | 'snippet'> &
    Partial<Pick<RelevanceCandidate, 'publisher' | 'url' | 'providerRawType' | 'doi' | 'isbn' | 'sourceType'>>
): PublicationFormat {
  const rawType = (src.providerRawType || '').toLowerCase();
  const titleAndSnip = `${src.title || ''} ${src.snippet || ''}`.toLowerCase();
  const doi = (src.doi || '').toLowerCase();
  const url = (src.url || '').toLowerCase();

  if (src.sourceType === 'preprint' || /\barxiv\b/.test(url) || /\bpreprint\b/.test(rawType)) {
    return 'preprint';
  }
  if (/\b(book[- ]chapter|chapter|booksection)\b/.test(rawType) || /\b(in this chapter|book chapter|فصل في كتاب)\b/.test(titleAndSnip)) {
    return 'book_chapter';
  }
  if (/\bedited[- ]book\b/.test(rawType) || /\b(collected works|edited volume|edited book|this edited|كتاب محرر|مجلد محرر)\b/.test(rawType + ' ' + titleAndSnip)) {
    return 'edited_book';
  }
  const hasIsbnDoi = /^10\.\d{4,5}\/97[89][-0-9x]+/i.test(doi) || /^10\.1007\/978-/.test(doi) || /^10\.4324\/978/.test(doi);
  const hasIsbnField = Array.isArray(src.isbn) && src.isbn.length > 0;
  const isEricDocument = /eric\.ed\.gov\/\?id=ED\d+/i.test(url);
  if (
    /\b(books?|monograph|reference[- ]book)\b/.test(rawType) ||
    hasIsbnDoi ||
    hasIsbnField ||
    (isEricDocument && /\b(this book|edited|monograph|handbook of|springer|palgrave|routledge)\b/.test(titleAndSnip + ' ' + (src.publisher || '').toLowerCase()))
  ) {
    return /\b(collected|edited|editors?|chapters?)\b/.test(rawType + ' ' + titleAndSnip)
      ? 'edited_book'
      : 'book';
  }
  if (/\b(proceedings[- ]article|conference|proceeding)\b/.test(rawType)) {
    return 'conference_paper';
  }
  if (/\breview\b/.test(rawType) && !/\bpeer[- ]review/.test(rawType)) {
    return 'review_article';
  }
  if (/\b(report|working[- ]paper|policy|guide|official)\b/.test(rawType) || src.sourceType === 'institution') {
    if (!/\bjournal\b/.test(rawType)) return 'report';
  }
  if (/\b(journal[- ]article|journal articles|article)\b/.test(rawType) || /eric\.ed\.gov\/\?id=EJ\d+/i.test(url)) {
    return 'journal_article';
  }
  return 'unknown';
}

export function isBookLikeFormat(format?: PublicationFormat): boolean {
  return format === 'book' || format === 'edited_book' || format === 'book_chapter';
}

function parseLocalizedNumber(raw: string): number | undefined {
  const cleaned = raw.replace(/[,\s\u00A0]+/g, '');
  if (!/^\d+$/.test(cleaned)) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 && n <= 10_000_000 ? n : undefined;
}

/**
 * Deterministically extracts sample sizes (initial vs final after exclusions),
 * excluded counts, explicit case counts, and concise research design labels from
 * the title and abstract so synthesis never confuses initial vs final counts or
 * alters reported case counts (e.g. 18 vs 19).
 */
export function extractSampleAndDesignDetails(text: string): SampleAndDesignDetails {
  const srcText = (text || '').replace(/\u00A0/g, ' ');
  const out: SampleAndDesignDetails = {};

  // Match number token allowing comma or single-space thousands separator (e.g. "1,761" or "1 761")
  const NUM = '(\\d{1,3}(?:[, ]\\d{3})+|\\d{2,6})';

  // Final/analyzed sample after exclusions
  const finalMatch =
    srcText.match(new RegExp(`(?:final|valid|usable|analys?ed|retained|remaining|effective)\\s+(?:sample|dataset|participants?|respondents?|students?|questionnaires?)(?:\\s+(?:of|consisted of|comprised|was|were|included))?\\s*[:=]?\\s*${NUM}`, 'i')) ||
    srcText.match(new RegExp(`${NUM}\\s+(?:valid|usable|analys?ed|final)\\s+(?:participants?|respondents?|students?|responses?|questionnaires?|surveys?)`, 'i')) ||
    srcText.match(new RegExp(`after\\s+(?:exclusions?|excluding\\s+\\d+[^.;,]{0,40}|removing\\s+\\d+[^.;,]{0,40}|filtering)[,;\\s]+(?:the\\s+)?(?:final\\s+)?(?:sample\\s+)?(?:of|was|included|n\\s*=)?\\s*${NUM}`, 'i')) ||
    srcText.match(new RegExp(`(?:العينة النهائية|بعد الاستبعاد|استبياناً صالحاً|استمارة صالحة)\\s*[:=]?\\s*${NUM}`, 'i'));

  // Excluded count
  const excludedMatch =
    srcText.match(new RegExp(`(?:exclud(?:ed|ing)|remov(?:ed|ing)|invalid|dropped)\\s+${NUM}\\s*(?:participants?|respondents?|students?|responses?|questionnaires?|cases?|records?)?`, 'i')) ||
    srcText.match(new RegExp(`${NUM}\\s+(?:were\\s+)?(?:excluded|removed|invalid|dropped)`, 'i')) ||
    srcText.match(new RegExp(`(?:استبعاد|استبعد)\\s+${NUM}`, 'i'));

  // Initial/total recruited/included sample
  const initialMatch =
    srcText.match(new RegExp(`(?:initial(?:ly)?|recruited|distributed|invited|collected|including|surveyed|sample of|total of|n\\s*=)\\s*[:=]?\\s*${NUM}\\s*(?:undergraduate\\s+|university\\s+|college\\s+|medical\\s+|faculty\\s+|school\\s+)?(?:participants?|respondents?|students?|teachers?|lecturers?|questionnaires?|surveys?|adults?|people)?`, 'i')) ||
    srcText.match(new RegExp(`${NUM}\\s+(?:undergraduate\\s+|university\\s+|college\\s+)?(?:participants?|respondents?|students?|teachers?)\\s+(?:were\\s+)?(?:recruited|surveyed|enrolled|invited|completed|participated)`, 'i')) ||
    srcText.match(new RegExp(`(?:عينة أولية|شملت|شارك)\\s+${NUM}\\s*(?:طالباً|طالب|مشاركاً|مشارك|استبياناً)?`, 'i'));

  if (finalMatch) out.finalSample = parseLocalizedNumber(finalMatch[1]);
  if (excludedMatch) out.excludedCount = parseLocalizedNumber(excludedMatch[1]);
  if (initialMatch) out.initialSample = parseLocalizedNumber(initialMatch[1]);

  // If both initial and final exist and are equal, keep only finalSample cleanly
  if (out.initialSample && out.finalSample && out.initialSample === out.finalSample) {
    delete out.initialSample;
  }

  // Ensure initialSample >= finalSample when both present; if reversed, swap sensibly
  if (out.initialSample && out.finalSample && out.initialSample < out.finalSample) {
    const tmp = out.initialSample;
    out.initialSample = out.finalSample;
    out.finalSample = tmp;
  }

  // Explicit case count (e.g. "analyze 18 excellent cases", "18 case studies", "تحليل 18 حالة")
  const caseMatch =
    srcText.match(/\b(?:analy[sz]e[sd]?|examin(?:e[sd]?|ing)|review(?:ed|ing)?|select(?:ed)?|across|of)\s+(\d{1,3})\s+(?:excellent\s+|exemplary\s+|selected\s+|real[- ]world\s+|university\s+|higher education\s+|application\s+)?cases?\b/i) ||
    srcText.match(/\b(\d{1,3})\s+(?:excellent\s+|exemplary\s+)?case\s+studies\b/i) ||
    srcText.match(/(?:تحليل|دراسة|شملت)\s+(\d{1,3})\s+(?:حالة|حالات)/i);
  if (caseMatch) {
    const cc = Number(caseMatch[1]);
    if (Number.isInteger(cc) && cc >= 1 && cc <= 500) {
      out.caseCount = cc;
    }
  }

  // Specific study design label when explicitly stated
  if (/randomized controlled trial|randomised controlled trial|\brct\b/i.test(srcText)) {
    out.designLabel = 'Randomized controlled trial (RCT)';
  } else if (/quasi[- ]experimental/i.test(srcText)) {
    out.designLabel = 'Quasi-experimental';
  } else if (/longitudinal|four[- ]wave|multi[- ]wave/i.test(srcText)) {
    out.designLabel = 'Longitudinal';
  } else if (/cross[- ]sectional/i.test(srcText)) {
    out.designLabel = 'Cross-sectional';
  } else if (/descriptive[- ]analytical/i.test(srcText)) {
    out.designLabel = 'Descriptive-analytical';
  } else if (/systematic review|meta[- ]analysis|prisma/i.test(srcText)) {
    out.designLabel = 'Systematic review / Meta-analysis';
  } else if (/multiple[- ]case|case\s+stud|excellent cases/i.test(srcText)) {
    out.designLabel = 'Case study / Case analysis';
  } else if (/qualitative|semi[- ]structured interview|thematic analysis/i.test(srcText)) {
    out.designLabel = 'Qualitative';
  }

  const partsEn: string[] = [];
  const partsAr: string[] = [];
  if (out.designLabel) {
    partsEn.push(`Design: ${out.designLabel}`);
    partsAr.push(`التصميم: ${out.designLabel}`);
  }
  if (out.initialSample && out.finalSample) {
    partsEn.push(`Initial sample: ${out.initialSample.toLocaleString('en-US')}; Final analyzed sample: ${out.finalSample.toLocaleString('en-US')}${out.excludedCount ? ` (${out.excludedCount.toLocaleString('en-US')} excluded)` : ''}`);
    partsAr.push(`العينة الأولية: ${out.initialSample.toLocaleString('en-US')}؛ العينة النهائية بعد الاستبعاد: ${out.finalSample.toLocaleString('en-US')}${out.excludedCount ? ` (استُبعد ${out.excludedCount.toLocaleString('en-US')})` : ''}`);
  } else if (out.finalSample) {
    partsEn.push(`Final valid sample: ${out.finalSample.toLocaleString('en-US')}`);
    partsAr.push(`العينة النهائية الصالحة: ${out.finalSample.toLocaleString('en-US')}`);
  } else if (out.initialSample) {
    partsEn.push(`Reported sample: ${out.initialSample.toLocaleString('en-US')} (abstract does not specify post-exclusion final count)`);
    partsAr.push(`العينة المذكورة بالملخص: ${out.initialSample.toLocaleString('en-US')} (لا يوضح الملخص إن كانت هناك استبعادات أو عينة نهائية مختلفة)`);
  }
  if (out.caseCount !== undefined) {
    partsEn.push(`Exact case count: ${out.caseCount} (DO NOT alter)`);
    partsAr.push(`عدد الحالات الدقيق: ${out.caseCount} (لا تغيّر الرقم)`);
  }

  if (partsEn.length > 0) {
    out.summaryEn = partsEn.join(' | ');
    out.summaryAr = partsAr.join(' | ');
  }
  return out;
}

/**
 * Classifies study methodology ONLY when explicit methodological evidence exists
 * in structured provider metadata, title, or abstract. Never guesses from generic
 * words such as "study", "analysis", "research", "impact", "دراسة", or "تحليل".
 * Academic books, edited books, and book chapters are NEVER labeled `empirical`.
 */
export function classifyStudyType(
  src: Pick<RelevanceCandidate, 'title' | 'snippet'> &
    Partial<Pick<RelevanceCandidate, 'providerRawType' | 'doi' | 'isbn' | 'url' | 'sourceType' | 'publisher'>>
): { studyType: StudyType; reason: string } {
  const rawType = (src.providerRawType || '').toLowerCase();
  const text = `${src.title || ''} ${src.snippet || ''}`.toLowerCase();
  const format = classifyPublicationFormat(src);

  // Academic books, edited volumes, and book chapters must NEVER be treated as empirical field studies
  if (isBookLikeFormat(format)) {
    const isConceptual =
      /\b(vision|framework|strategies|challenges and opportunities|post[- ]digital|theoretical|conceptual|perspective|handbook|collected works|edited|كتاب|فصل|رؤية|إطار)\b/i.test(
        text + ' ' + rawType
      );
    return {
      studyType: isConceptual ? 'theoretical_framework' : 'unknown',
      reason: `Publication format is ${format}; academic books/chapters are not classified as direct empirical studies.`,
    };
  }

  // 1. Literature reviews / meta-analyses / bibliometric reviews (check structured type first)
  const reviewRegex =
    /\b(systematic review|meta[- ]analysis|meta[- ]analytic|scoping review|umbrella review|narrative review|literature review|integrative review|bibliometric review|bibliometric analysis|rapid review|prisma)\b|(?:مراجعة منهجية|مراجعة أدبية|مراجعة الأدبيات|تحليل بعدي|تحليل تلوي|مراجعة استطلاعية|دراسة ببليومترية|تحليل ببليومتري)/i;
  if (/\breview\b/.test(rawType) && !/\bpeer[- ]review/i.test(rawType)) {
    return { studyType: 'literature_review', reason: 'Provider metadata explicitly identifies this as a review.' };
  }
  if (reviewRegex.test(text)) {
    return { studyType: 'literature_review', reason: 'Explicit review/meta-analysis/PRISMA terminology found.' };
  }

  // 2. Empirical / experimental / quasi-experimental / quantitative evaluations
  const empiricalRegex =
    /\b(randomized controlled trial|randomised controlled trial|rct|quasi[- ]experimental|pre[- ]?test[- ]?post[- ]?test|pretest[- ]posttest|control group|experimental group|treatment group|field experiment|controlled experiment|natural experiment|difference[- ]in[- ]differences|regression analysis|linear regression|logistic regression|structural equation modeling|longitudinal cohort|four[- ]wave|multi[- ]wave|empirical evaluation|empirical investigation|empirical evidence|empirical study|mixed[- ]methods|p\s*[<≤=]\s*0\.\d+|cohen'?s d|effect size|odds ratio|\bn\s*=\s*\d{2,}\b|sample of\s+\d{2,}|participants completed)\b|(?:تجربة عشوائية|شبه تجريبية|شبه تجريبي|منهج تجريبي|دراسة تجريبية|مجموعة ضابطة|مجموعة تجريبية|اختبار قبلي|اختبار بعدي|قياس قبلي|قياس بعدي|دراسة ميدانية|تحليل انحدار|انحدار خطي|انحدار لوجستي|معادلة بنائية|حجم الأثر|دلالة إحصائية|حجم العينة)/i;
  if (empiricalRegex.test(text)) {
    return { studyType: 'empirical', reason: 'Explicit experimental, quasi-experimental, or quantitative statistical methodology found.' };
  }

  // 3. Descriptive / qualitative / interview / case-study / survey-perception studies
  const qualitativeDescriptiveRegex =
    /\b(qualitative study|qualitative research|qualitative analysis|descriptive[- ]analytical|case study|multiple[- ]case study|excellent cases|semi[- ]structured interview|in[- ]depth interview|focus group|focus groups|thematic analysis|grounded theory|phenomenological|ethnograph|content analysis|descriptive study|descriptive research|descriptive survey|cross[- ]sectional study|cross[- ]sectional survey|questionnaire survey|questionnaire was used|likert scale|faculty perspectives|student perceptions|teachers' perceptions|exploratory study)\b|(?:دراسة وصفية|منهج وصفي|وصفي تحليلي|دراسة نوعية|بحث نوعي|منهج نوعي|دراسة حالة|تحليل حالات|مقابلات شبه منظمة|مقابلة معمقة|مجموعات بؤرية|تحليل موضوعي|تحليل المحتوى|نظرية مجذرة|إثنوغراف|استبيان|تصورات الطلاب|تصورات الطلبة|آراء أعضاء هيئة التدريس|آراء المعلمين|اتجاهات الطلاب|دراسة استطلاعية|دراسة استكشافية|دراسة مقطعية)/i;
  if (qualitativeDescriptiveRegex.test(text)) {
    return { studyType: 'descriptive_qualitative', reason: 'Explicit descriptive, qualitative, case-study, cross-sectional survey, or interview methodology found.' };
  }

  // 4. Theoretical / conceptual frameworks & technical design proposals
  const theoreticalRegex =
    /\b(conceptual framework|theoretical framework|proposed framework|proposed architecture|proposed model|reference architecture|proposed vision|develop a vision|position paper|perspective paper|opinion paper|commentary|editorial|thought piece|design proposal|system proposal|architectural proposal|theoretical analysis|theoretical model|conceptual model|conceptual paper)\b|(?:إطار نظري|إطار مفاهيمي|نموذج مفاهيمي|نموذج مقترح|رؤية مقترحة|مقترح تقني|بنية مقترحة|ورقة موقف|رؤية نظرية|تحليل نظري|افتتاحية|مقترح تصميمي)/i;
  if (theoreticalRegex.test(text)) {
    return { studyType: 'theoretical_framework', reason: 'Explicit theoretical/conceptual framework, vision, or technical proposal found.' };
  }

  // Never guess from generic words like "study", "paper", "analysis", "impact"
  return {
    studyType: 'unknown',
    reason: 'Insufficient methodological detail in title, abstract, or provider metadata.',
  };
}

// --- Structured Multi-Constraint Query Decomposition (EN / AR) ---

const DISCIPLINE_CONSTRAINTS: Array<{
  id: string;
  labelEn: string;
  labelAr: string;
  terms: string[];
  skipOnLaborOnly?: boolean;
}> = [
  {
    id: 'philosophy',
    labelEn: 'Philosophy',
    labelAr: 'الفلسفة',
    terms: ['philosophy', 'philosophical', 'epistemology', 'metaphysics', 'logic course', 'ethics education', 'الفلسفة', 'فلسفة', 'فلسفي', 'فلسفية', 'الفلسفي', 'الأخلاق'],
  },
  {
    id: 'medicine',
    labelEn: 'Medicine / Clinical',
    labelAr: 'الطب والعلوم الصحية',
    terms: ['medicine', 'medical', 'medical education', 'medical student', 'medical students', 'clinical education', 'dentistry', 'dental', 'pharmacy', 'nursing', 'surgery', 'surgical', 'الطب', 'طبية', 'طبي', 'طب الأسنان', 'الأسنان', 'الصيدلة', 'التمريض', 'الجراحة', 'سريري', 'كلية الطب'],
  },
  {
    id: 'law',
    labelEn: 'Law / Legal Studies',
    labelAr: 'القانون',
    terms: ['law school', 'legal education', 'legal studies', 'jurisprudence', 'law students', 'law student', 'القانون', 'قانون', 'قانوني', 'الحقوق', 'كلية الحقوق', 'الفقه', 'الشريعة'],
  },
  {
    id: 'engineering',
    labelEn: 'Engineering',
    labelAr: 'الهندسة',
    terms: ['engineering', 'civil engineering', 'mechanical engineering', 'electrical engineering', 'chemical engineering', 'engineering education', 'engineering students', 'الهندسة', 'هندسة', 'هندسي', 'هندسية', 'طلاب الهندسة', 'كلية الهندسة'],
  },
  {
    id: 'mathematics',
    labelEn: 'Mathematics',
    labelAr: 'الرياضيات',
    terms: ['mathematics', 'math education', 'calculus', 'algebra', 'geometry', 'mathematical', 'الرياضيات', 'رياضيات', 'الجبر', 'التفاضل', 'الهندسة الرياضية', 'الإحصاء'],
  },
  {
    id: 'physics',
    labelEn: 'Physics',
    labelAr: 'الفيزياء',
    terms: ['physics', 'physics education', 'الفيزياء', 'فيزياء', 'فيزيائي', 'فيزيائية'],
  },
  {
    id: 'chemistry',
    labelEn: 'Chemistry',
    labelAr: 'الكيمياء',
    terms: ['chemistry', 'chemical', 'chemistry education', 'الكيمياء', 'كيمياء', 'كيميائي'],
  },
  {
    id: 'biology',
    labelEn: 'Biology',
    labelAr: 'الأحياء',
    terms: ['biology', 'biological', 'biochemistry', 'life sciences', 'الأحياء', 'البيولوجيا', 'علم الأحياء', 'بيولوجي'],
  },
  {
    id: 'computer_science',
    labelEn: 'Computer Science / Programming',
    labelAr: 'علوم الحاسب والبرمجة',
    terms: ['computer science', 'software engineering', 'programming', 'coding education', 'علوم الحاسب', 'علوم الحاسوب', 'البرمجة', 'هندسة البرمجيات'],
  },
  {
    id: 'history',
    labelEn: 'History',
    labelAr: 'التاريخ',
    terms: ['history education', 'teaching history', 'history course', 'history students', 'تدريس التاريخ', 'تعليم التاريخ', 'تخصص التاريخ'],
  },
  {
    id: 'literature_languages',
    labelEn: 'Literature & Languages',
    labelAr: 'الأدب واللغات',
    terms: ['literature', 'linguistics', 'translation', 'second language', 'foreign language', 'efl', 'esl', 'language learning', 'arabic language', 'english language', 'الأدب', 'اللغويات', 'اللسانيات', 'الترجمة', 'اللغة العربية', 'اللغة الإنجليزية', 'تعليم اللغات'],
  },
  {
    id: 'business_economics',
    labelEn: 'Business / Economics / Accounting',
    labelAr: 'الأعمال والاقتصاد والمحاسبة',
    terms: ['accounting', 'finance', 'marketing', 'business education', 'business school', 'economics education', 'المحاسبة', 'التمويل', 'التسويق', 'إدارة الأعمال', 'كلية التجارة', 'تعليم الاقتصاد'],
    skipOnLaborOnly: true,
  },
  {
    id: 'psychology',
    labelEn: 'Psychology',
    labelAr: 'علم النفس',
    terms: ['psychology', 'psychological', 'علم النفس', 'النفسي'],
  },
  {
    id: 'fine_arts_architecture',
    labelEn: 'Arts / Architecture / Design',
    labelAr: 'الفنون والعمارة والتصميم',
    terms: ['fine arts', 'architecture', 'architectural', 'music education', 'graphic design', 'الفنون الجميلة', 'العمارة', 'الموسيقى', 'التصميم الجرافيكي', 'تعليم الفنون'],
  },
  {
    id: 'agriculture',
    labelEn: 'Agriculture',
    labelAr: 'الزراعة',
    terms: ['agriculture', 'agricultural', 'agronomy', 'الزراعة', 'زراعي', 'العلوم الزراعية'],
  },
  {
    id: 'social_sciences_media',
    labelEn: 'Sociology / Political Science / Media',
    labelAr: 'علم الاجتماع والعلوم السياسية والإعلام',
    terms: ['sociology', 'political science', 'journalism', 'media studies', 'communication studies', 'علم الاجتماع', 'العلوم السياسية', 'الصحافة', 'الإعلام'],
  },
];

const GEOGRAPHY_CONSTRAINTS: Array<{
  id: string;
  labelEn: string;
  labelAr: string;
  terms: string[];
}> = [
  { id: 'andorra', labelEn: 'Andorra', labelAr: 'أندورا', terms: ['andorra', 'andorran', 'اندورا', 'أندورا'] },
  { id: 'saudi_arabia', labelEn: 'Saudi Arabia', labelAr: 'السعودية', terms: ['saudi arabia', 'saudi', 'ksa', 'السعودية', 'المملكة العربية السعودية', 'سعودي', 'سعودية'] },
  { id: 'egypt', labelEn: 'Egypt', labelAr: 'مصر', terms: ['egypt', 'egyptian', 'مصر', 'المصري', 'المصرية', 'مصرية'] },
  { id: 'uae', labelEn: 'UAE', labelAr: 'الإمارات', terms: ['united arab emirates', 'uae', 'emirati', 'الإمارات', 'الامارات', 'إماراتي', 'إماراتية'] },
  { id: 'qatar', labelEn: 'Qatar', labelAr: 'قطر', terms: ['qatar', 'qatari', 'قطر', 'قطري', 'قطرية'] },
  { id: 'jordan', labelEn: 'Jordan', labelAr: 'الأردن', terms: ['jordan', 'jordanian', 'الأردن', 'الاردن', 'أردني', 'أردنية'] },
  { id: 'morocco', labelEn: 'Morocco', labelAr: 'المغرب', terms: ['morocco', 'moroccan', 'المغرب', 'مغربي', 'مغربية'] },
  { id: 'tunisia', labelEn: 'Tunisia', labelAr: 'تونس', terms: ['tunisia', 'tunisian', 'تونس', 'تونسي', 'تونسية'] },
  { id: 'algeria', labelEn: 'Algeria', labelAr: 'الجزائر', terms: ['algeria', 'algerian', 'الجزائر', 'جزائري', 'جزائرية'] },
  { id: 'iraq', labelEn: 'Iraq', labelAr: 'العراق', terms: ['iraq', 'iraqi', 'العراق', 'عراقي', 'عراقية'] },
  { id: 'kuwait', labelEn: 'Kuwait', labelAr: 'الكويت', terms: ['kuwait', 'kuwaiti', 'الكويت', 'كويتي', 'كويتية'] },
  { id: 'bahrain', labelEn: 'Bahrain', labelAr: 'البحرين', terms: ['bahrain', 'bahraini', 'البحرين', 'بحريني'] },
  { id: 'oman', labelEn: 'Oman', labelAr: 'عُمان', terms: ['oman', 'omani', 'سلطنة عمان', 'عمان', 'عُمان', 'عماني'] },
  { id: 'lebanon', labelEn: 'Lebanon', labelAr: 'لبنان', terms: ['lebanon', 'lebanese', 'لبنان', 'لبناني'] },
  { id: 'palestine', labelEn: 'Palestine', labelAr: 'فلسطين', terms: ['palestine', 'palestinian', 'فلسطين', 'فلسطيني'] },
  { id: 'sudan', labelEn: 'Sudan', labelAr: 'السودان', terms: ['sudan', 'sudanese', 'السودان', 'سوداني'] },
  { id: 'yemen', labelEn: 'Yemen', labelAr: 'اليمن', terms: ['yemen', 'yemeni', 'اليمن', 'يمني'] },
  { id: 'syria', labelEn: 'Syria', labelAr: 'سوريا', terms: ['syria', 'syrian', 'سوريا', 'سورية', 'سوري'] },
  { id: 'libya', labelEn: 'Libya', labelAr: 'ليبيا', terms: ['libya', 'libyan', 'ليبيا', 'ليبي'] },
  { id: 'turkey', labelEn: 'Turkey', labelAr: 'تركيا', terms: ['turkey', 'turkish', 'türkiye', 'تركيا', 'تركي', 'تركية'] },
  { id: 'china', labelEn: 'China', labelAr: 'الصين', terms: ['china', 'chinese', 'الصين', 'صيني', 'صينية'] },
  { id: 'india', labelEn: 'India', labelAr: 'الهند', terms: ['india', 'indian', 'الهند', 'هندي', 'هندية'] },
  { id: 'japan', labelEn: 'Japan', labelAr: 'اليابان', terms: ['japan', 'japanese', 'اليابان', 'ياباني'] },
  { id: 'south_korea', labelEn: 'South Korea', labelAr: 'كوريا الجنوبية', terms: ['south korea', 'korea', 'korean', 'كوريا الجنوبية', 'كوريا', 'كوري'] },
  { id: 'usa', labelEn: 'United States', labelAr: 'الولايات المتحدة', terms: ['united states', 'usa', 'u.s.', 'american', 'الولايات المتحدة', 'أمريكا', 'امريكا', 'أمريكي'] },
  { id: 'uk', labelEn: 'United Kingdom', labelAr: 'المملكة المتحدة', terms: ['united kingdom', 'britain', 'british', 'england', 'scotland', 'wales', 'المملكة المتحدة', 'بريطانيا', 'بريطاني', 'إنجلترا'] },
  { id: 'germany', labelEn: 'Germany', labelAr: 'ألمانيا', terms: ['germany', 'german', 'ألمانيا', 'المانيا', 'ألماني'] },
  { id: 'france', labelEn: 'France', labelAr: 'فرنسا', terms: ['france', 'french', 'فرنسا', 'فرنسي'] },
  { id: 'spain', labelEn: 'Spain', labelAr: 'إسبانيا', terms: ['spain', 'spanish', 'إسبانيا', 'اسبانيا', 'إسباني'] },
  { id: 'italy', labelEn: 'Italy', labelAr: 'إيطاليا', terms: ['italy', 'italian', 'إيطاليا', 'ايطاليا', 'إيطالي'] },
  { id: 'canada', labelEn: 'Canada', labelAr: 'كندا', terms: ['canada', 'canadian', 'كندا', 'كندي'] },
  { id: 'australia', labelEn: 'Australia', labelAr: 'أستراليا', terms: ['australia', 'australian', 'أستراليا', 'استراليا', 'أسترالي'] },
  { id: 'brazil', labelEn: 'Brazil', labelAr: 'البرازيل', terms: ['brazil', 'brazilian', 'البرازيل', 'برازيلي'] },
  { id: 'finland', labelEn: 'Finland', labelAr: 'فنلندا', terms: ['finland', 'finnish', 'فنلندا', 'فنلندي'] },
  { id: 'norway', labelEn: 'Norway', labelAr: 'النرويج', terms: ['norway', 'norwegian', 'النرويج', 'نرويجي'] },
  { id: 'sweden', labelEn: 'Sweden', labelAr: 'السويد', terms: ['sweden', 'swedish', 'السويد', 'سويدي'] },
  { id: 'singapore', labelEn: 'Singapore', labelAr: 'سنغافورة', terms: ['singapore', 'سنغافورة'] },
  { id: 'malaysia', labelEn: 'Malaysia', labelAr: 'ماليزيا', terms: ['malaysia', 'malaysian', 'ماليزيا', 'ماليزي'] },
  { id: 'indonesia', labelEn: 'Indonesia', labelAr: 'إندونيسيا', terms: ['indonesia', 'indonesian', 'إندونيسيا', 'اندونيسيا', 'إندونيسي'] },
  { id: 'pakistan', labelEn: 'Pakistan', labelAr: 'باكستان', terms: ['pakistan', 'pakistani', 'باكستان', 'باكستاني'] },
  { id: 'iran', labelEn: 'Iran', labelAr: 'إيران', terms: ['iran', 'iranian', 'إيران', 'ايران', 'إيراني'] },
  { id: 'russia', labelEn: 'Russia', labelAr: 'روسيا', terms: ['russia', 'russian', 'روسيا', 'روسي'] },
  { id: 'iceland', labelEn: 'Iceland', labelAr: 'آيسلندا', terms: ['iceland', 'icelandic', 'آيسلندا', 'ايسلندا'] },
  { id: 'luxembourg', labelEn: 'Luxembourg', labelAr: 'لوكسمبورغ', terms: ['luxembourg', 'لوكسمبورغ'] },
  { id: 'malta', labelEn: 'Malta', labelAr: 'مالطا', terms: ['malta', 'maltese', 'مالطا'] },
  { id: 'bhutan', labelEn: 'Bhutan', labelAr: 'بوتان', terms: ['bhutan', 'بوتان'] },
  { id: 'nigeria', labelEn: 'Nigeria', labelAr: 'نيجيريا', terms: ['nigeria', 'nigerian', 'نيجيريا'] },
  { id: 'south_africa', labelEn: 'South Africa', labelAr: 'جنوب أفريقيا', terms: ['south africa', 'جنوب أفريقيا', 'جنوب افريقيا'] },
  { id: 'arab_world', labelEn: 'Arab World / MENA', labelAr: 'العالم العربي والشرق الأوسط', terms: ['arab world', 'mena', 'middle east', 'north africa', 'العالم العربي', 'الوطن العربي', 'الشرق الأوسط', 'شمال أفريقيا', 'الدول العربية'] },
  { id: 'gulf', labelEn: 'GCC / Gulf', labelAr: 'دول الخليج', terms: ['gcc', 'gulf cooperation council', 'arabian gulf', 'الخليج العربي', 'دول الخليج', 'مجلس التعاون'] },
  { id: 'europe', labelEn: 'Europe', labelAr: 'أوروبا', terms: ['europe', 'european', 'أوروبا', 'اوروبا', 'أوروبي'] },
  { id: 'africa', labelEn: 'Africa', labelAr: 'أفريقيا', terms: ['africa', 'african', 'sub-saharan', 'أفريقيا', 'افريقيا', 'إفريقيا', 'أفريقي'] },
  { id: 'latin_america', labelEn: 'Latin America', labelAr: 'أمريكا اللاتينية', terms: ['latin america', 'أمريكا اللاتينية', 'امريكا اللاتينية'] },
  { id: 'asia', labelEn: 'Asia', labelAr: 'آسيا', terms: ['asia', 'asian', 'آسيا', 'اسيا', 'آسيوي'] },
  { id: 'rural', labelEn: 'Rural areas', labelAr: 'المناطق الريفية', terms: ['rural', 'countryside', 'remote area', 'remote areas', 'الريفية', 'الريف', 'ريفي', 'ريفية', 'المناطق الريفية', 'الجامعات الريفية', 'النائية'] },
  { id: 'urban', labelEn: 'Urban areas', labelAr: 'المناطق الحضرية', terms: ['urban', 'metropolitan', 'الحضرية', 'الحضر', 'حضرية'] },
  { id: 'developing_countries', labelEn: 'Developing countries', labelAr: 'الدول النامية', terms: ['developing countries', 'developing nations', 'global south', 'low-income countries', 'الدول النامية', 'البلدان النامية'] },
];

const TECH_METHOD_CONSTRAINTS: Array<{
  id: string;
  labelEn: string;
  labelAr: string;
  terms: string[];
  studyTypeMatch?: StudyType[];
}> = [
  {
    id: 'quantum',
    labelEn: 'Quantum computing / Quantum AI',
    labelAr: 'الذكاء الاصطناعي الكمي / الحوسبة الكمية',
    terms: ['quantum', 'quantum ai', 'quantum computing', 'quantum machine learning', 'qubit', 'qubits', 'كمي', 'كمية', 'الكمي', 'الكمية', 'الذكاء الاصطناعي الكمي', 'الحوسبة الكمية', 'تعلم الآلة الكمي'],
  },
  {
    id: 'blockchain',
    labelEn: 'Blockchain',
    labelAr: 'البلوكشين وسلاسل الكتل',
    terms: ['blockchain', 'distributed ledger', 'web3', 'البلوكشين', 'بلوكشين', 'سلاسل الكتل'],
  },
  {
    id: 'vr_ar_metaverse',
    labelEn: 'VR / AR / Metaverse',
    labelAr: 'الواقع الافتراضي والمعزز والميتافيرس',
    terms: ['virtual reality', 'augmented reality', 'mixed reality', 'metaverse', 'extended reality', 'الواقع الافتراضي', 'الواقع المعزز', 'الواقع المختلط', 'الميتافيرس'],
  },
  {
    id: 'iot',
    labelEn: 'Internet of Things (IoT)',
    labelAr: 'إنترنت الأشياء',
    terms: ['internet of things', 'iot', 'إنترنت الأشياء', 'انترنت الاشياء'],
  },
  {
    id: 'robotics',
    labelEn: 'Robotics',
    labelAr: 'الروبوتات',
    terms: ['robotics', 'social robot', 'educational robot', 'humanoid robot', 'الروبوتات', 'روبوت', 'روبوتات'],
  },
  {
    id: 'arabic_nlp',
    labelEn: 'Arabic NLP',
    labelAr: 'معالجة اللغة العربية',
    terms: ['arabic nlp', 'arabic natural language', 'arabic language processing', 'معالجة اللغة العربية', 'المعالجة الآلية للغة العربية'],
  },
  {
    id: 'federated_edge',
    labelEn: 'Federated / Edge AI',
    labelAr: 'التعلم الفيدرالي / الحوسبة الطرفية',
    terms: ['federated learning', 'edge ai', 'edge computing', 'التعلم الفيدرالي', 'الحوسبة الطرفية'],
  },
  {
    id: 'gamification',
    labelEn: 'Gamification / Serious Games',
    labelAr: 'التلعيب / الألعاب التعليمية',
    terms: ['gamification', 'gamified', 'serious game', 'serious games', 'التلعيب', 'الألعاب التعليمية', 'الألعاب الجادة'],
  },
  {
    id: 'voice_speech',
    labelEn: 'Speech / Voice AI',
    labelAr: 'التعرف على الصوت والمساعدات الصوتية',
    terms: ['speech recognition', 'voice assistant', 'voice ai', 'text-to-speech', 'التعرف على الصوت', 'المساعدات الصوتية'],
  },
  {
    id: 'multimodal',
    labelEn: 'Multimodal AI',
    labelAr: 'الذكاء الاصطناعي متعدد الوسائط',
    terms: ['multimodal', 'multi-modal', 'متعدد الوسائط'],
  },
  {
    id: 'method_rct',
    labelEn: 'Randomized controlled trial (RCT)',
    labelAr: 'تجربة عشوائية مضبوطة',
    terms: ['randomized controlled trial', 'randomised controlled trial', 'rct', 'تجربة عشوائية', 'تجارب عشوائية'],
    studyTypeMatch: ['empirical'],
  },
  {
    id: 'method_meta_analysis',
    labelEn: 'Meta-analysis',
    labelAr: 'تحليل بعدي / تلوي',
    terms: ['meta-analysis', 'meta analysis', 'meta-analytic', 'تحليل بعدي', 'تحليل تلوي'],
    studyTypeMatch: ['literature_review'],
  },
  {
    id: 'method_systematic_review',
    labelEn: 'Systematic review',
    labelAr: 'مراجعة منهجية',
    terms: ['systematic review', 'scoping review', 'مراجعة منهجية', 'مراجعة استطلاعية'],
    studyTypeMatch: ['literature_review'],
  },
  {
    id: 'method_longitudinal',
    labelEn: 'Longitudinal study',
    labelAr: 'دراسة طولية',
    terms: ['longitudinal', 'طولية', 'دراسة طولية'],
  },
  {
    id: 'method_qualitative',
    labelEn: 'Qualitative methodology',
    labelAr: 'منهج نوعي',
    terms: ['qualitative study', 'qualitative research', 'ethnographic', 'دراسة نوعية', 'منهج نوعي', 'بحث نوعي'],
    studyTypeMatch: ['descriptive_qualitative'],
  },
  {
    id: 'method_comparative',
    labelEn: 'Cross-cultural / Comparative',
    labelAr: 'دراسة مقارنة / عبر ثقافية',
    terms: ['cross-cultural', 'comparative study', 'international comparison', 'دراسة مقارنة', 'عبر ثقافية'],
  },
];

export function analyzeQueryConstraints(rawQuery: string, scope = 'all'): QueryProfile {
  const lower = (rawQuery || '').toLowerCase();
  const arNorm = normalizeArabicLoose(rawQuery || '');
  const domain = detectResearchDomain(rawQuery || '', scope);

  const coreTopic: string[] = [];
  if (/(artificial intelligence|\bai\b|generative ai|genai|chatgpt|llm|llms|machine learning|ذكاء|اصطناعي|تعلم آلي|توليدي)/i.test(rawQuery)) {
    coreTopic.push('AI');
  }
  if (domain.isEducationFocus) coreTopic.push('Education');
  if (domain.isEmploymentFocus) coreTopic.push('Employment & Labor');
  if (domain.isHealthFocus) coreTopic.push('Health');
  if (domain.primary === 'climate_energy') coreTopic.push('Climate & Energy');
  if (domain.primary === 'technology' && coreTopic.length === 0) coreTopic.push('Technology');

  const disciplines: ConstraintItem[] = [];
  for (const d of DISCIPLINE_CONSTRAINTS) {
    if (d.skipOnLaborOnly && domain.isEmploymentFocus && !domain.isEducationFocus) continue;
    if (d.terms.some((t) => matchesTerm(lower, arNorm, t))) {
      disciplines.push({
        id: d.id,
        labelEn: d.labelEn,
        labelAr: d.labelAr,
        terms: d.terms,
        category: 'discipline',
        required: true,
      });
    }
  }

  const geographies: ConstraintItem[] = [];
  for (const g of GEOGRAPHY_CONSTRAINTS) {
    if (g.terms.some((t) => matchesTerm(lower, arNorm, t))) {
      geographies.push({
        id: g.id,
        labelEn: g.labelEn,
        labelAr: g.labelAr,
        terms: g.terms,
        category: 'geography',
        required: true,
      });
    }
  }

  const technicalMethodConstraints: ConstraintItem[] = [];
  for (const tm of TECH_METHOD_CONSTRAINTS) {
    if (tm.terms.some((t) => matchesTerm(lower, arNorm, t))) {
      technicalMethodConstraints.push({
        id: tm.id,
        labelEn: tm.labelEn,
        labelAr: tm.labelAr,
        terms: tm.terms,
        category: 'technical_method',
        required: true,
      });
    }
  }

  const hasStrictConstraints =
    disciplines.length > 0 ||
    geographies.length > 0 ||
    technicalMethodConstraints.length > 0;

  const aiScopeRequired: 'generative_ai' | 'general_ai' | 'none' = queryRequestsGenerativeAi(rawQuery)
    ? 'generative_ai'
    : coreTopic.includes('AI')
    ? 'general_ai'
    : 'none';

  return {
    coreTopic,
    disciplines,
    targetAudience: domain.targetEducationLevel,
    geographies,
    technicalMethodConstraints,
    hasStrictConstraints,
    aiScopeRequired,
  };
}

export function evaluateCandidateConstraints(
  src: Pick<RelevanceCandidate, 'title' | 'snippet' | 'publisher'>,
  profile: QueryProfile,
  studyType?: StudyType
): ConstraintEvaluation {
  const allConstraints: ConstraintItem[] = [
    ...profile.disciplines,
    ...profile.geographies,
    ...profile.technicalMethodConstraints,
  ];
  const required = allConstraints.filter((c) => c.required);
  if (required.length === 0) {
    return {
      matchedIds: [],
      missingIds: [],
      missingLabelsEn: [],
      missingLabelsAr: [],
      matchedRequiredCount: 0,
      requiredCount: 0,
      allRequiredConstraintsMatched: true,
      matchType: 'exact_general',
    };
  }

  const textLower = `${src.title || ''} ${src.snippet || ''} ${src.publisher || ''}`
    .toLowerCase()
    .replace(/[-_]+/g, ' ');
  const textAr = normalizeArabicLoose(textLower);

  const matchedIds: string[] = [];
  const missingIds: string[] = [];
  const missingLabelsEn: string[] = [];
  const missingLabelsAr: string[] = [];

  for (const c of required) {
    const textHit = c.terms.some((t) => matchesTerm(textLower, textAr, t));
    // Methodological constraints require text evidence; only treat studyType as supporting when text confirms too
    const matched = textHit;
    if (matched) {
      matchedIds.push(c.id);
    } else {
      missingIds.push(c.id);
      missingLabelsEn.push(c.labelEn);
      missingLabelsAr.push(c.labelAr);
    }
  }

  const allRequiredConstraintsMatched = missingIds.length === 0;
  let matchType: MatchType;
  if (allRequiredConstraintsMatched) {
    matchType = 'exact_constrained';
  } else if (matchedIds.length > 0) {
    matchType = 'broad_topic_only';
  } else {
    matchType = 'contextual_only';
  }

  // Keep parameter used cleanly for future strict methodological checks
  void studyType;

  return {
    matchedIds,
    missingIds,
    missingLabelsEn,
    missingLabelsAr,
    matchedRequiredCount: matchedIds.length,
    requiredCount: required.length,
    allRequiredConstraintsMatched,
    matchType,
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
    /(classroom|pedagog|curriculum|school|k-12|student|teacher|tutoring|higher education|university|literacy|فصل|مناهج|تربي|مدرس|طالب|طلاب|معلم|تدريس|التعليم العالي|التعليم الجامعي|جامع)/i.test(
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

  const isEducationFocus =
    primary === 'education' || (primary === 'labor_economy' && strongClassroomCue);

  return {
    primary,
    secondary,
    isEmploymentFocus: primary === 'labor_economy' && (strongLaborCue || hasExplicitLabor),
    isEducationFocus,
    isHealthFocus: primary === 'health',
    activeSubtopics,
    targetEducationLevel: isEducationFocus ? detectTargetEducationLevel(rawQuery) : 'unknown',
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

  const sourceEducationLevel = detectSourceEducationLevel(src);
  const { studyType, reason: studyTypeReason } = classifyStudyType(src);
  const aiScope = classifyAiScope(src);
  const publicationFormat = classifyPublicationFormat(src);
  const sampleDetails = extractSampleAndDesignDetails(`${src.title || ''} ${src.snippet || ''}`);
  const queryProfile = analyzeQueryConstraints(rawQuery, scope);
  const constraintEval = evaluateCandidateConstraints(src, queryProfile, studyType);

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
        tier: 'excluded',
        matchedConcepts: matchedGroups.map((g) => g.id),
        matchedSubtopics,
        domainMismatch: true,
        inRequestedRange,
        isFoundationalCandidate,
        reason: 'Clinical/medical paper unrelated to employment or labor markets.',
        sourceEducationLevel,
        populationMatch: 'mismatch',
        studyType,
        studyTypeReason,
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
        tier: 'excluded',
        matchedConcepts: matchedGroups.map((g) => g.id),
        matchedSubtopics,
        domainMismatch: true,
        inRequestedRange,
        isFoundationalCandidate,
        reason: 'Education/classroom-focused paper lacking direct labor-market or employment evidence.',
        sourceEducationLevel,
        populationMatch: 'mismatch',
        studyType,
        studyTypeReason,
      };
    }

    // 3. Require genuine labor-market / employment relevance (never accept AI-only papers)
    const nonAiGroups = matchedGroups.filter((g) => g.id !== 'ai_tech');
    if (nonAiGroups.length === 0 || (!coreLaborGroupHit && !reskillingOnly)) {
      return {
        score: 0,
        tier: 'excluded',
        matchedConcepts: matchedGroups.map((g) => g.id),
        matchedSubtopics,
        domainMismatch: false,
        inRequestedRange,
        isFoundationalCandidate,
        reason: 'Does not address employment, workforce, wages, displacement, or emerging careers.',
        sourceEducationLevel,
        populationMatch: 'not_specified',
        studyType,
        studyTypeReason,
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
      tier = 'contextual';
    } else if (
      (coreLaborGroupHit && (requestedSubtopicHits >= 1 || nonAiGroups.length >= 1)) ||
      (reskillingOnly && inRequestedRange && (laborTitleHits.length > 0 || laborSnippetHits.length >= 2))
    ) {
      tier = 'supporting';
    } else {
      tier = 'contextual';
    }

    if (
      !inRequestedRange &&
      !effectiveDateRange.isHistorical &&
      tier === 'direct'
    ) {
      tier = 'contextual';
    }

    // Multi-constraint guard: do not label broad labor studies as direct if required geography/method/tech constraints are missing
    if (queryProfile.hasStrictConstraints && !constraintEval.allRequiredConstraintsMatched && tier === 'direct') {
      tier = constraintEval.matchedRequiredCount > 0 ? 'supporting' : 'contextual';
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
          : queryProfile.hasStrictConstraints && !constraintEval.allRequiredConstraintsMatched
          ? `Broad labor-market study retained as ${tier} — missing required constraints: ${constraintEval.missingLabelsEn.join(', ')}.`
          : tier === 'supporting'
          ? 'Addresses a secondary or bridging workforce aspect relevant to the question.'
          : 'Provides broader background or earlier pre-range context only.',
      sourceEducationLevel,
      populationMatch: tier === 'direct' ? 'exact' : 'broad',
      studyType,
      studyTypeReason,
      queryProfile,
      constraintEval,
    };
  }

  // --- Specialized Education semantic & population scoring ---
  if (domain.isEducationFocus) {
    const queryAsksMedicine = queryProfile.disciplines.some((d) => d.id === 'medicine');
    const titleHasEduCue = eduTitleHits.length > 0 || EDU_QUERY_REGEX.test(titleLower);
    // Reject clearly clinical/surgical papers unrelated to education queries
    if (!domain.isHealthFocus && !queryAsksMedicine && healthTitleHits.length > 0 && !titleHasEduCue) {
      return {
        score: 0,
        tier: 'excluded',
        matchedConcepts: [],
        matchedSubtopics: [],
        domainMismatch: true,
        inRequestedRange,
        isFoundationalCandidate,
        reason: 'Clinical/medical paper unrelated to education.',
        sourceEducationLevel,
        populationMatch: 'mismatch',
        studyType,
        studyTypeReason,
      };
    }

    const queryNeedsTech =
      /(artificial intelligence|\bai\b|generative|chatgpt|llm|adaptive|tutoring|digital|technology|ذكاء|اصطناعي|تكيفي|رقمي|تقني|تكنولوجيا)/i.test(
        rawQuery
      );
    const hasEduSignal =
      eduTitleHits.length > 0 ||
      eduSnippetHits.length > 0 ||
      sourceEducationLevel !== 'unknown' ||
      EDU_QUERY_REGEX.test(combinedLower) ||
      EDU_QUERY_REGEX.test(pubLower);
    const hasAiSignal = matchesTerm(
      combinedLower,
      combinedAr,
      'artificial intelligence'
    ) ||
      /\b(ai|genai|generative ai|chatgpt|llm|llms|intelligent tutoring|adaptive learning|machine learning|educational technology|edtech)\b/i.test(
        combinedLower
      ) ||
      /(ذكاء اصطناعي|الذكاء الاصطناعي|تعلم آلي|توليدي|تكنولوجيا التعليم)/.test(combinedAr);

    if (!hasEduSignal && literalMatches === 0) {
      return {
        score: 0,
        tier: 'excluded',
        matchedConcepts: [],
        matchedSubtopics: [],
        domainMismatch: true,
        inRequestedRange,
        isFoundationalCandidate,
        reason: 'No education or query topic match in title or abstract.',
        sourceEducationLevel,
        populationMatch: 'mismatch',
        studyType,
        studyTypeReason,
      };
    }

    // If the user explicitly asked about AI + education, reject papers lacking either AI or education relevance
    if (queryNeedsTech && !hasEduSignal) {
      return {
        score: 0,
        tier: 'excluded',
        matchedConcepts: [],
        matchedSubtopics: [],
        domainMismatch: true,
        inRequestedRange,
        isFoundationalCandidate,
        reason: 'Technology paper without educational context or student population.',
        sourceEducationLevel,
        populationMatch: 'mismatch',
        studyType,
        studyTypeReason,
      };
    }

    if (queryTokens.length >= 3 && literalMatches < 2 && !(hasEduSignal && (!queryNeedsTech || hasAiSignal))) {
      return {
        score: 0,
        tier: 'excluded',
        matchedConcepts: [],
        matchedSubtopics: [],
        domainMismatch: false,
        inRequestedRange,
        isFoundationalCandidate,
        reason: 'Weak single-keyword overlap rejected.',
        sourceEducationLevel,
        populationMatch: 'not_specified',
        studyType,
        studyTypeReason,
      };
    }

    const eduVenueBonus =
      /(higher education|computers & education|educational technology|education sciences|unesco|oecd|british journal of educational|journal of educational|learning and instruction|review of educational|التربية|التعليم العالي|تكنولوجيا التعليم)/i.test(
        pubLower
      )
        ? 2.5
        : 0;

    // Determine exact population alignment against the query's target education level
    let populationMatch: PopulationMatch = 'not_specified';
    if (domain.targetEducationLevel === 'higher_education') {
      if (sourceEducationLevel === 'higher_education') populationMatch = 'exact';
      else if (sourceEducationLevel === 'k12') populationMatch = 'adjacent_k12';
      else if (sourceEducationLevel === 'vocational') populationMatch = 'broad';
      else populationMatch = 'not_specified';
    } else if (domain.targetEducationLevel === 'k12') {
      if (sourceEducationLevel === 'k12') populationMatch = 'exact';
      else if (sourceEducationLevel === 'higher_education') populationMatch = 'adjacent_higher_ed';
      else if (sourceEducationLevel === 'vocational') populationMatch = 'broad';
      else populationMatch = 'not_specified';
    } else if (sourceEducationLevel !== 'unknown') {
      populationMatch = 'broad';
    }

    // Bonus for matching specialized constraints (discipline, geography, technical/methodological)
    const constraintBonus = constraintEval.matchedRequiredCount * 4.5;

    // Score topic match prioritizing title alignment & concept fit
    const topicScore =
      literalScore +
      (hasEduSignal ? 2.5 : 0) +
      (queryNeedsTech && hasAiSignal ? 3.0 : 0) +
      eduVenueBonus +
      constraintBonus +
      (populationMatch === 'exact' ? 6.0 : populationMatch === 'broad' ? 1.5 : 0);

    const coverage = queryTokens.length > 0 ? literalMatches / Math.max(1, Math.min(queryTokens.length, 5)) : 0;
    const titleHitsCount = queryTokens.filter((tok) => {
      const isAr = /[\u0600-\u06FF]/.test(tok);
      const probe = isAr ? normalizeArabicLoose(tok) : tok.toLowerCase();
      return probe.length >= 3 && (isAr ? titleAr.includes(probe) : titleLower.includes(probe));
    }).length;
    const titleHasTopicMatch =
      titleHitsCount >= 1 ||
      (eduTitleHits.length > 0 && (!queryNeedsTech || hasAiSignal));

    let tier: EvidenceTier;
    let reason: string;

    if (src.sourceType === 'encyclopedia' || src.isWikipedia) {
      tier = 'contextual';
      reason = 'Encyclopedia background only.';
    } else if (populationMatch === 'adjacent_k12') {
      // Strictly preserve K-12 studies as CONTEXTUAL only for higher-education queries (never direct/supporting)
      tier = 'contextual';
      reason =
        'K-12 / primary or secondary school study retained as contextual background only — NOT direct evidence for higher education.';
    } else if (populationMatch === 'adjacent_higher_ed') {
      tier = 'contextual';
      reason =
        'Higher-education study retained as contextual background only — NOT direct evidence for K-12 schools.';
    } else if (isBookLikeFormat(publicationFormat)) {
      // Academic books, edited volumes, and book chapters are NOT direct empirical field evidence
      tier =
        constraintEval.allRequiredConstraintsMatched && (inRequestedRange || effectiveDateRange.isHistorical)
          ? 'supporting'
          : 'contextual';
      reason = `Publication format is ${publicationFormat} — retained as secondary academic reference, NOT direct empirical field evidence.`;
    } else if (queryProfile.aiScopeRequired === 'generative_ai' && aiScope === 'general_ai') {
      // Do not treat general AI studies as direct evidence for specifically Generative AI queries
      tier =
        constraintEval.allRequiredConstraintsMatched && (inRequestedRange || effectiveDateRange.isHistorical)
          ? 'supporting'
          : 'contextual';
      reason = 'Addresses general AI rather than Generative AI/LLMs specifically — retained as supporting/contextual background.';
    } else if (queryProfile.hasStrictConstraints && !constraintEval.allRequiredConstraintsMatched) {
      // CRITICAL: Never promote general AI-in-education / university studies to `direct`
      // when required discipline, geography, or technical/methodological constraints are missing.
      // Preserve them usefully as `supporting` (partial constraint match) or `contextual` (general background).
      if (
        constraintEval.matchedRequiredCount > 0 &&
        (!queryNeedsTech || hasAiSignal) &&
        (inRequestedRange || effectiveDateRange.isHistorical)
      ) {
        tier = 'supporting';
        reason = `Partially matches query constraints (${constraintEval.matchedRequiredCount}/${constraintEval.requiredCount}) — missing: ${constraintEval.missingLabelsEn.join(', ')}.`;
      } else {
        tier = 'contextual';
        reason = `General education/AI background retained as context only — missing required constraints: ${constraintEval.missingLabelsEn.join(', ')}.`;
      }
    } else if (domain.targetEducationLevel === 'higher_education' && populationMatch === 'not_specified') {
      // Unknown education level cannot be promoted to direct evidence for a university-specific query
      tier =
        (!queryNeedsTech || hasAiSignal) && (inRequestedRange || effectiveDateRange.isHistorical)
          ? 'supporting'
          : 'contextual';
      reason =
        tier === 'supporting'
          ? 'Relevant education study, but target population (higher education vs school) is not explicitly confirmed in metadata/abstract.'
          : 'General education background without confirmed higher-education population or outside requested date range.';
    } else if (
      populationMatch === 'exact' &&
      titleHasTopicMatch &&
      (!queryNeedsTech || hasAiSignal) &&
      (inRequestedRange || effectiveDateRange.isHistorical) &&
      (queryProfile.hasStrictConstraints
        ? constraintEval.allRequiredConstraintsMatched
        : coverage >= 0.35 || (eduTitleHits.length > 0 && (!queryNeedsTech || hasAiSignal)))
    ) {
      tier = 'direct';
      reason = queryProfile.hasStrictConstraints
        ? 'Directly matches the topic, target education level, and all required query constraints.'
        : 'Directly matches the topic, context, and target education level.';
    } else if (
      (inRequestedRange || effectiveDateRange.isHistorical) &&
      (!queryNeedsTech || hasAiSignal) &&
      (populationMatch === 'exact' || populationMatch === 'broad' || coverage >= 0.35)
    ) {
      tier = 'supporting';
      reason = 'Supports the research topic with related educational evidence or broader population scope.';
    } else {
      tier = 'contextual';
      reason = 'Provides background or pre-range historical context only.';
    }

    const matchedConcepts: string[] = [];
    if (hasEduSignal) matchedConcepts.push('education');
    if (queryNeedsTech && hasAiSignal) matchedConcepts.push('ai_tech');
    if (sourceEducationLevel !== 'unknown') matchedConcepts.push(`level:${sourceEducationLevel}`);

    const matchedSubtopics: string[] = [];
    if (sourceEducationLevel === 'higher_education') matchedSubtopics.push('Higher education');
    if (sourceEducationLevel === 'k12') matchedSubtopics.push('K-12 / School context');
    if (sourceEducationLevel === 'vocational') matchedSubtopics.push('Vocational / Technical education');
    for (const cId of constraintEval.matchedIds) {
      matchedSubtopics.push(`constraint:${cId}`);
    }

    return {
      score: Math.max(0.5, topicScore),
      tier,
      matchedConcepts,
      matchedSubtopics,
      domainMismatch: false,
      inRequestedRange,
      isFoundationalCandidate,
      reason,
      sourceEducationLevel,
      populationMatch,
      studyType,
      studyTypeReason,
      queryProfile,
      constraintEval,
      aiScope,
      publicationFormat,
      sampleDetails,
    };
  }

  // --- General / Health / Technical semantic scoring ---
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
      sourceEducationLevel,
      populationMatch: 'not_specified',
      studyType,
      studyTypeReason,
    };
  }

  if (literalMatches === 0) {
    return {
      score: 0,
      tier: 'excluded',
      matchedConcepts: [],
      matchedSubtopics: [],
      domainMismatch: false,
      inRequestedRange,
      isFoundationalCandidate,
      reason: 'No query keyword match in title or abstract.',
      sourceEducationLevel,
      populationMatch: 'not_specified',
      studyType,
      studyTypeReason,
    };
  }

  if (queryTokens.length >= 3 && literalMatches < 2) {
    return {
      score: 0,
      tier: 'excluded',
      matchedConcepts: [],
      matchedSubtopics: [],
      domainMismatch: false,
      inRequestedRange,
      isFoundationalCandidate,
      reason: 'Single-keyword accidental match rejected.',
      sourceEducationLevel,
      populationMatch: 'not_specified',
      studyType,
      studyTypeReason,
    };
  }
  if (queryTokens.length >= 4 && literalScore < 2.6) {
    return {
      score: 0,
      tier: 'excluded',
      matchedConcepts: [],
      matchedSubtopics: [],
      domainMismatch: false,
      inRequestedRange,
      isFoundationalCandidate,
      reason: 'Weak abstract-only overlap rejected.',
      sourceEducationLevel,
      populationMatch: 'not_specified',
      studyType,
      studyTypeReason,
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
  } else if (queryProfile.hasStrictConstraints && !constraintEval.allRequiredConstraintsMatched) {
    tier =
      constraintEval.matchedRequiredCount > 0 && (inRequestedRange || effectiveDateRange.isHistorical)
        ? 'supporting'
        : 'contextual';
  } else if (coverage >= 0.5 && titleHitsCount >= 1 && (inRequestedRange || effectiveDateRange.isHistorical)) {
    tier = 'direct';
  } else if (coverage >= 0.35 && (inRequestedRange || effectiveDateRange.isHistorical)) {
    tier = 'supporting';
  } else {
    tier = 'contextual';
  }

  return {
    score: literalScore + constraintEval.matchedRequiredCount * 3.0,
    tier,
    matchedConcepts: [],
    matchedSubtopics: constraintEval.matchedIds.map((id) => `constraint:${id}`),
    domainMismatch: false,
    inRequestedRange,
    isFoundationalCandidate,
    reason:
      tier === 'direct'
        ? 'Directly matches the core query terms and required constraints in title and abstract.'
        : queryProfile.hasStrictConstraints && !constraintEval.allRequiredConstraintsMatched
        ? `Broader topic match retained as ${tier} — missing required constraints: ${constraintEval.missingLabelsEn.join(', ')}.`
        : tier === 'supporting'
        ? 'Covers a relevant secondary dimension of the query.'
        : 'Provides background or pre-range historical context only.',
    sourceEducationLevel,
    populationMatch: 'not_specified',
    studyType,
    studyTypeReason,
    queryProfile,
    constraintEval,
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
  studyType?: StudyType;
  publicationFormat?: PublicationFormat;
  title?: string;
  relevance?: string;
  snippet?: string;
}

const OVERGENERALIZATION_REGEX =
  /\b(all universities|every university|all colleges|all students|every student|universally|proves definitively|always outperforms|in all cases|across all institutions)\b|(?:جميع الجامعات|كل الجامعات|كافة الجامعات|جميع الطلاب|كل الطلاب|كافة الطلاب|جميع الطلبة|كل الطلبة|كافة الطلبة|بشكل قاطع|يثبت قطعياً|في جميع الحالات|في كافة الحالات|يتفوق دائماً)/i;

/**
 * Enforces evidence-to-claim alignment:
 * - Never allow "Verified finding" / "نتيجة بحثية" with zero citations or only encyclopedia sources.
 * - Never allow "Verified finding" / "نتيجة بحثية" citing ONLY contextual/excluded sources; downgrade to Contextual background.
 * - Never present pre-range older sources as recent verified findings; relabel as Foundational/Earlier study.
 * - Never present purely theoretical frameworks as empirical findings; label accurately by study methodology.
 * - Flag/qualify overgeneralizing claims ("all universities", "all students", "جميع الجامعات") when not backed by meta-analysis/systematic review.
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
  const onlyContextual = academicCited.every(
    (c) => c.src.evidenceTier === 'contextual' || c.src.evidenceTier === 'excluded'
  );
  const onlyOlder = academicCited.every(
    (c) => c.src.recency === 'foundational' || c.src.recency === 'archive'
  );
  const onlyTheoretical = academicCited.every(
    (c) => c.src.studyType === 'theoretical_framework'
  );
  const onlyReview = academicCited.every(
    (c) => c.src.studyType === 'literature_review'
  );
  const hasBroadGeneralization = OVERGENERALIZATION_REGEX.test(finding);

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

  const onlyBookLike = academicCited.every((c) => isBookLikeFormat(c.src.publicationFormat));

  if (isClaimingVerified && onlyBookLike) {
    const prefix = replyInArabic
      ? `كتاب أكاديمي / فصل مرجعي [${citeNums.join(', ')}]: `
      : `Academic book/chapter [${citeNums.join(', ')}]: `;
    return finding
      .replace(hasVerifiedPrefixEn, prefix)
      .replace(hasVerifiedPrefixAr, prefix);
  }

  if (isClaimingVerified && onlyTheoretical) {
    const prefix = replyInArabic
      ? `إطار نظري / مقترح [${citeNums.join(', ')}]: `
      : `Theoretical framework [${citeNums.join(', ')}]: `;
    return finding
      .replace(hasVerifiedPrefixEn, prefix)
      .replace(hasVerifiedPrefixAr, prefix);
  }

  if (isClaimingVerified && hasBroadGeneralization && !onlyReview && academicCited.length <= 2) {
    const prefix = replyInArabic
      ? `نتيجة محدودة النطاق [${citeNums.join(', ')}] (لا تُعمَّم على جميع المؤسسات): `
      : `Scoped finding [${citeNums.join(', ')}] (do not generalize beyond study context): `;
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

export interface ComparisonRowInput {
  dimension: string;
  primaryOption: string;
  alternativeOption: string;
  note: string;
}

const COMPARATIVE_CUE_REGEX =
  /\b(compar(?:ed|ing|ison|ative)|versus|vs\.?|control group|experimental group|traditional (?:instruction|classroom|teaching|method|resources)|outperform(?:ed|s)?|head[- ]to[- ]head|randomized controlled trial)\b|(?:مقارنة بـ|مقارنة مع|بالمقارنة|التعليم التقليدي|الموارد التقليدية|مجموعة ضابطة|مقابل)/i;

const PREFERENTIAL_JUDGMENT_AR_REGEX =
  /(?:الأنسب|الأفضل|الأكثر فعالية|الأقوى|الخيار الأمثل|أفضل خيار|يتفوق بشكل قاطع|أكثر تفوقاً)/g;

const PREFERENTIAL_JUDGMENT_EN_REGEX =
  /\b(best option|most effective|clearly superior|superior option|optimal choice|clearly outperforms|strongly recommended|best[- ]fit)\b/gi;

/**
 * Checks whether the retrieved sources actually contain enough direct comparative
 * evidence (at least 2 direct journal/review studies with explicit comparison cues)
 * to justify preferential judgments ("best", "most suitable", "الأنسب", "الأفضل").
 */
export function hasDirectComparativeEvidence(sources: ClaimAlignmentSource[]): boolean {
  let comparativeCount = 0;
  for (const s of sources) {
    if (s.sourceType !== 'peer_reviewed' && s.sourceType !== 'institution') continue;
    if (s.evidenceTier !== 'direct') continue;
    if (isBookLikeFormat(s.publicationFormat)) continue;
    if (s.studyType === 'theoretical_framework') continue;
    const text = `${s.title || ''} ${s.snippet || ''} ${s.relevance || ''}`;
    if (COMPARATIVE_CUE_REGEX.test(text)) {
      comparativeCount += 1;
    }
  }
  return comparativeCount >= 2;
}

export function enforceComparisonEvidenceGuard(
  rows: ComparisonRowInput[],
  sources: ClaimAlignmentSource[],
  replyInArabic: boolean
): { rows: ComparisonRowInput[]; warning?: string; sufficient: boolean } {
  const sufficient = hasDirectComparativeEvidence(sources);
  if (sufficient || rows.length === 0) {
    return { rows, sufficient };
  }

  let softenedAny = false;
  const guarded = rows.map((row) => {
    const cleanField = (val: string) => {
      if (PREFERENTIAL_JUDGMENT_AR_REGEX.test(val) || PREFERENTIAL_JUDGMENT_EN_REGEX.test(val)) {
        softenedAny = true;
      }
      PREFERENTIAL_JUDGMENT_AR_REGEX.lastIndex = 0;
      PREFERENTIAL_JUDGMENT_EN_REGEX.lastIndex = 0;
      return val
        .replace(PREFERENTIAL_JUDGMENT_AR_REGEX, 'مرشح سياقي (غير محسوم بمقارنة مباشرة)')
        .replace(PREFERENTIAL_JUDGMENT_EN_REGEX, 'context-dependent option (lacks direct comparative evidence)');
    };
    const nextPrimary = cleanField(row.primaryOption);
    const nextNote = cleanField(row.note);
    const disclaimer = replyInArabic
      ? 'لا تتوفر أدلة مقارنة مباشرة كافية لحسم الأفضلية.'
      : 'Insufficient direct comparative evidence to declare a definitive winner.';
    const finalNote = nextNote
      ? nextNote.includes('غير محسوم') || nextNote.includes('أدلة مقارنة مباشرة') || nextNote.includes('Insufficient direct comparative')
        ? nextNote
        : `${nextNote} (${disclaimer})`
      : disclaimer;
    return {
      ...row,
      primaryOption: nextPrimary,
      note: finalNote,
    };
  });

  const warning = replyInArabic
    ? softenedAny
      ? 'تحذير المقارنة: لا تتوفر دراسات مقارنة مباشرة كافية، لذا عُدّلت الأحكام التفضيلية (مثل «الأنسب/الأفضل») إلى صياغة محايدة مرتبطة بالسياق.'
      : 'تحذير المقارنة: المصادر المتاحة لا تتضمن أدلة مقارنة مباشرة كافية لحسم الأفضلية بين الخيارات.'
    : softenedAny
    ? 'Comparison warning: Direct comparative evidence is insufficient; preferential wording (e.g. "best"/"optimal") was neutralized to context-dependent framing.'
    : 'Comparison warning: Available sources lack sufficient direct head-to-head comparative evidence.';

  return { rows: guarded, warning, sufficient: false };
}

/**
 * Checks whether direct/supporting authoritative sources span the requested date range.
 * Emits a transparent warning if e.g. 2022–2026 was requested but sources only cover 2025–2026.
 */
export function computeTemporalCoverageNotice(
  sources: Array<Pick<ClaimAlignmentSource, 'sourceType' | 'evidenceTier' | 'year'>>,
  dateRange: DateRangeSpec,
  replyInArabic: boolean
): string | undefined {
  if (!dateRange.startYear || !dateRange.endYear) return undefined;
  const span = dateRange.endYear - dateRange.startYear;
  if (span < 2) return undefined;

  const years = sources
    .filter(
      (s) =>
        (s.sourceType === 'peer_reviewed' || s.sourceType === 'institution') &&
        (s.evidenceTier === 'direct' || s.evidenceTier === 'supporting') &&
        /^\d{4}$/.test(s.year)
    )
    .map((s) => Number(s.year))
    .filter((y) => y >= dateRange.startYear! && y <= dateRange.endYear!);

  if (years.length === 0) return undefined;
  const minY = Math.min(...years);
  const maxY = Math.max(...years);

  const missingStartGap = minY - dateRange.startYear;
  const missingEndGap = dateRange.endYear - maxY;

  if (missingStartGap >= 2 || missingEndGap >= 2) {
    const coveredLabel = minY === maxY ? `${minY}` : `${minY}–${maxY}`;
    const reqLabel = `${dateRange.startYear}–${dateRange.endYear}`;
    return replyInArabic
      ? `تغطية الفترة الزمنية جزئية: المصادر المباشرة/الداعمة المتاحة تغطي (${coveredLabel}) فقط ولا تغطي كامل النطاق المطلوب (${reqLabel}).`
      : `Partial temporal coverage: Direct/supporting sources span (${coveredLabel}) only and do not cover the full requested range (${reqLabel}).`;
  }
  return undefined;
}

