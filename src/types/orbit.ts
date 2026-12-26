export type Language = 'en' | 'ar';

export type OrbitTheme =
  | 'ocean-blue'
  | 'midnight-black'
  | 'burgundy'
  | 'emerald'
  | 'violet'
  | 'silver';

export type OrbitAppearance = 'dark' | 'light';

export type NavSection =
  | 'home'
  | 'assistant'
  | 'research'
  | 'files'
  | 'tasks'
  | 'workspace'
  | 'about';

export type AssistantMode = 'general' | 'research' | 'analyze' | 'plan';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode: AssistantMode;
  createdAt: string;
  attachedFileName?: string;
  suggestions?: string[];
  savedToNotes?: boolean;
  isStreaming?: boolean;
  isError?: boolean;
  source?: 'gemini' | 'demo';
  fallbackNotice?: string;
}

export interface ChatThread {
  id: string;
  title: string;
  updatedAt: string;
  pinned?: boolean;
  messages: ChatMessage[];
}

export type ResearchScope = 'all' | 'market' | 'technical' | 'academic' | 'strategy';
export type ResearchDepth = 'brief' | 'deep';

export interface ResearchComparisonRow {
  dimension: string;
  primaryOption: string;
  alternativeOption: string;
  note: string;
}

export type ResearchSourceType =
  | 'peer_reviewed'
  | 'institution'
  | 'preprint'
  | 'encyclopedia'
  | 'web';

export type ResearchRecency = 'recent' | 'archive' | 'foundational';
export type ResearchEvidenceTier = 'direct' | 'supporting' | 'contextual' | 'excluded';
export type ResearchStudyType =
  | 'empirical'
  | 'descriptive_qualitative'
  | 'literature_review'
  | 'theoretical_framework'
  | 'unknown';
export type ResearchEducationLevel =
  | 'higher_education'
  | 'k12'
  | 'vocational'
  | 'general_education'
  | 'unknown';
export type ResearchPopulationMatch =
  | 'exact'
  | 'broad'
  | 'adjacent_k12'
  | 'adjacent_higher_ed'
  | 'mismatch'
  | 'not_specified';
export type ResearchDoiVerification =
  | 'verified_match'
  | 'metadata_mismatch'
  | 'not_found'
  | 'unavailable';
export type ResearchMetadataField = 'title' | 'authors' | 'publisher' | 'year' | 'doi';

export interface ResearchSource {
  id: string;
  title: string;
  publisher: string;
  year: string;
  relevance: string;
  url?: string;
  originalUrl?: string;
  doiUrl?: string;
  authors?: string[];
  doi?: string;
  sourceType?: ResearchSourceType;
  recency?: ResearchRecency;
  evidenceTier?: ResearchEvidenceTier;
  studyType?: ResearchStudyType;
  studyTypeReason?: string;
  sourceEducationLevel?: ResearchEducationLevel;
  populationMatch?: ResearchPopulationMatch;
  contextNote?: string;
  matchedSubtopics?: string[];
  uncertainFields?: ResearchMetadataField[];
  missingFields?: ResearchMetadataField[];
  doiVerification?: ResearchDoiVerification;
  doiMismatchFields?: ResearchMetadataField[];
  isGenericPublisher?: boolean;
  verified?: boolean;
}

export interface ResearchSourceDiagnostics {
  discoveredTotal?: number;
  found: {
    total: number;
    peer_reviewed: number;
    institution: number;
    preprint: number;
    encyclopedia: number;
    web: number;
  };
  accepted: {
    total: number;
    peer_reviewed: number;
    institution: number;
    preprint: number;
    encyclopedia: number;
    web: number;
  };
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

export interface ResearchBrief {
  id: string;
  query: string;
  scope: ResearchScope;
  depth: ResearchDepth;
  createdAt: string;
  language: Language;
  summary: string;
  findings: string[];
  analysis?: string;
  comparison: ResearchComparisonRow[];
  followUps: string[];
  sources: ResearchSource[];
  dateRangeLabel?: string;
  insufficientSourcesNotice?: string;
  sourceDiagnostics?: ResearchSourceDiagnostics;
  saved?: boolean;
  source?: 'gemini' | 'demo';
}

export interface CsvColumnStat {
  name: string;
  type: 'numeric' | 'text';
  nonEmpty: number;
  uniqueCount: number;
  min?: number;
  max?: number;
  avg?: number;
}

export interface AnalyzedFile {
  id: string;
  name: string;
  extension: string;
  sizeBytes: number;
  uploadedAt: string;
  isReadableText: boolean;
  previewText: string;
  wordCount: number;
  charCount: number;
  lineCount: number;
  readingMinutes: number;
  topKeywords: Array<{ term: string; count: number }>;
  summaryBullets: string[];
  actionItems: string[];
  suggestedQuestions: string[];
  csvStats?: {
    rowCount: number;
    columnCount: number;
    columns: CsvColumnStat[];
    sampleRows: string[][];
  };
  jsonStats?: {
    topLevelType: string;
    keyCount: number;
    keys: string[];
  };
}

export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskCategory = 'focus' | 'research' | 'files' | 'followup';

export interface SmartTask {
  id: string;
  title: string;
  notes?: string;
  priority: TaskPriority;
  category: TaskCategory;
  dueDate: string;
  completed: boolean;
  source?: string;
  createdAt: string;
}

export interface WorkspaceNote {
  id: string;
  title: string;
  content: string;
  category: 'general' | 'research' | 'meeting' | 'idea';
  updatedAt: string;
}

export interface ToastNotice {
  id: string;
  message: string;
  kind: 'info' | 'success';
}
