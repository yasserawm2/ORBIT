export type Language = 'en' | 'ar';
export type AssistantMode = 'general' | 'research' | 'analyze' | 'plan';
export type ResearchScope = 'all' | 'market' | 'technical' | 'academic' | 'strategy';
export type ResearchDepth = 'brief' | 'deep';

export interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AttachedFileContext {
  name: string;
  extension?: string;
  content: string;
  wordCount?: number;
}

export interface OpenTaskInput {
  title: string;
  priority: string;
  dueDate: string;
}
