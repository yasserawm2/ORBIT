import {
  AnalyzedFile,
  ChatThread,
  ResearchBrief,
  SmartTask,
  WorkspaceNote,
} from '../types/orbit';

export function getOffsetDate(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toISOString().split('T')[0];
}

export const SAMPLE_FILE_CONTENTS = {
  brief: {
    name: 'q4-product-brief.md',
    content: `# ORBIT Mobile Launch Strategy

## Objective
Ship a streamlined bilingual AI workspace optimized for iPhone and Android devices with full RTL and LTR parity.

## Core Priorities
- Fast thumb-first navigation with bottom tab anchoring
- Seamless switching between English and Arabic typography
- Instant client-side document inspection for Markdown, CSV, and JSON
- Unified workflow connecting conversations directly to tasks and notes

## Action Items
- Validate Arabic RTL spacing and chevron mirroring on 375px viewports
- Finalize weekly KPI summary template from operations CSV
- Publish executive launch brief for stakeholders by Friday
- Run usability review with 12 bilingual team members

## Target Outcomes
- Reduce context switching across notes, chat, and tasks by 35%
- Achieve sub-second navigation between all workspace views
- Maintain clean WCAG AA readability on dark navy surfaces
`,
  },
  metrics: {
    name: 'workspace-metrics.csv',
    content: `week,active_users,tasks_completed,files_analyzed,avg_session_min,retention_pct
Week 1,420,1180,290,8.4,61
Week 2,495,1460,342,9.1,64
Week 3,580,1790,418,9.8,67
Week 4,660,2110,496,10.5,71
Week 5,745,2480,572,11.2,74
Week 6,860,2940,685,12.1,78`,
  },
};

export function createSeedThreads(): ChatThread[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'thread-welcome',
      title: 'Mobile Launch Roadmap',
      updatedAt: now,
      pinned: true,
      messages: [
        {
          id: 'msg-1',
          role: 'user',
          mode: 'plan',
          content: 'Outline a crisp 3-phase roadmap for launching a bilingual mobile AI workspace.',
          createdAt: now,
        },
        {
          id: 'msg-2',
          role: 'assistant',
          mode: 'plan',
          createdAt: now,
          content: `Here is a focused 3-phase launch plan built for speed and bilingual clarity:

1. **Foundation (Week 1–2)**
   - Lock mobile-first navigation with bottom tabs and safe-area spacing for iPhone and Android.
   - Establish complete English LTR and Arabic RTL typography pairing using IBM Plex Sans Arabic.
   - Validate contrast ratios across dark navy surfaces and muted metadata.

2. **Core Workflows (Week 3–4)**
   - Connect the central Assistant directly to Research Briefs, File Analysis, and Smart Tasks.
   - Enable one-tap conversion from chat answers into prioritized action items.
   - Persist workspace state reliably on-device so users return immediately to their work.

3. **Polish & Rollout (Week 5–6)**
   - Conduct bilingual usability reviews with real mobile users testing thumb reach.
   - Trim visual noise and optimize instant view transitions.
   - Ship with ready-to-explore sample files and structured templates.`,
          suggestions: [
            'Turn phase 1 into Smart Tasks',
            'Draft the announcement in Arabic',
            'Identify key launch risks',
          ],
        },
      ],
    },
    {
      id: 'thread-ar',
      title: 'تحسين تجربة القراءة بالعربية',
      updatedAt: now,
      pinned: false,
      messages: [
        {
          id: 'msg-ar-1',
          role: 'user',
          mode: 'general',
          content: 'ما أهم قواعد تصميم واجهة ذكاء اصطناعي احترافية باللغة العربية؟',
          createdAt: now,
        },
        {
          id: 'msg-ar-2',
          role: 'assistant',
          mode: 'general',
          createdAt: now,
          content: `لتقديم واجهة عربية بمستوى عالمي، ركّز على أربعة مبادئ أساسية:

1. **الخط وتباعد الأسطر:** اختر خطاً هندسياً واضحاً مثل IBM Plex Sans Arabic مع ارتفاع سطر مريح (1.65–1.8) لمنع تداخل النقاط والتشكيل.
2. **الاتجاه المنطقي الكامل (RTL):** اعكس ترتيب القوائم، والأيقونات الاتجاهية، وحواف الإدخال باستخدام خصائص CSS المنطقية بدلاً من التثبيت اليدوي.
3. **الهدوء البصري:** اعتمد خلفية كحلية داكنة بتباين مريح وتجنب المبالغة في الألوان المتوهجة أو الإطارات المتداخلة.
4. **مرونة الجوال:** احرص أن تبلغ مساحة كل زر 44 بكسل على الأقل لسهولة الاستخدام بيد واحدة على أجهزة iPhone وAndroid.`,
          suggestions: [
            'اقترح نظام ألوان متناسق',
            'لخّص هذه النقاط كقائمة مراجعة',
          ],
        },
      ],
    },
  ];
}

export function createSeedBriefs(): ResearchBrief[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'brief-bilingual-ux',
      query: 'Bilingual RTL/LTR typography best practices for mobile AI apps',
      scope: 'technical',
      depth: 'brief',
      createdAt: now,
      language: 'en',
      saved: true,
      summary:
        'High-performing bilingual interfaces treat RTL as a first-class architectural constraint rather than a stylesheet patch. Combining logical CSS properties, matched Latin-Arabic font metrics, and mirrored directional affordances consistently improves reading comfort and task completion.',
      analysis:
        'When teams bolt RTL overrides onto a finished LTR layout, spacing bugs, inverted icons, and mismatched font weights compound across every mobile breakpoint. Designing with logical CSS properties (`ms-*`, `me-*`, `start`, `end`) and pairing Latin typefaces with IBM Plex Sans Arabic removes those regressions at the source while preserving a single maintainable stylesheet for both iPhone and Android.',
      findings: [
        'Pairing Outfit or Plus Jakarta Sans with IBM Plex Sans Arabic maintains visual weight parity across mixed-script screens.',
        'Arabic body copy benefits from zero letter-spacing and slightly looser line height (1.65x vs 1.5x for Latin).',
        'Tabular numerals keep CSV metrics, dates, and budgets cleanly aligned regardless of active language direction.',
        'Thumb-zone bottom navigation preserves muscle memory when order mirrors naturally in RTL layouts.',
      ],
      comparison: [
        {
          dimension: 'Layout Direction',
          primaryOption: 'CSS logical properties (ms/me, start/end)',
          alternativeOption: 'Separate duplicated RTL stylesheets',
          note: 'Single source of truth eliminates visual drift.',
        },
        {
          dimension: 'Arabic Typeface',
          primaryOption: 'IBM Plex Sans Arabic',
          alternativeOption: 'System fallback serif/sans',
          note: 'Predictable x-height and crisp mobile legibility.',
        },
        {
          dimension: 'Directional Icons',
          primaryOption: 'Auto-mirror chevrons & arrows',
          alternativeOption: 'Static LTR glyphs',
          note: 'Preserves intuitive forward/back semantics.',
        },
      ],
      followUps: [
        'How should mixed Arabic/English code blocks handle directionality?',
        'What touch target spacing prevents accidental taps in compact Arabic toolbars?',
      ],
      sources: [
        {
          id: 'src-1',
          title: 'W3C Structural Markup and Right-to-Left Text',
          publisher: 'W3C Internationalization',
          year: '2025',
          relevance: 'Primary standard for dir attributes and bidirectional isolation',
        },
        {
          id: 'src-2',
          title: 'Mobile Readability & Script Parity Benchmarks',
          publisher: 'ORBIT Research Synthesis (Demo)',
          year: '2026',
          relevance: 'Comparative line-height and font-weight guidance',
        },
      ],
    },
  ];
}

export function createSeedTasks(): SmartTask[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'task-1',
      title: 'Review bilingual mobile layout on 375px screen',
      notes: 'Confirm bottom tab bar clearance and RTL header alignment.',
      priority: 'high',
      category: 'focus',
      dueDate: getOffsetDate(0),
      completed: false,
      source: 'Q4 Product Brief',
      createdAt: now,
    },
    {
      id: 'task-2',
      title: 'Analyze weekly adoption CSV metrics',
      notes: 'Highlight retention progression from Week 1 to Week 6.',
      priority: 'high',
      category: 'files',
      dueDate: getOffsetDate(0),
      completed: false,
      source: 'workspace-metrics.csv',
      createdAt: now,
    },
    {
      id: 'task-3',
      title: 'Finalize Arabic copy for Research overview',
      priority: 'medium',
      category: 'research',
      dueDate: getOffsetDate(1),
      completed: false,
      source: 'Research Brief',
      createdAt: now,
    },
    {
      id: 'task-4',
      title: 'Share summary deck with product stakeholders',
      priority: 'low',
      category: 'followup',
      dueDate: getOffsetDate(2),
      completed: true,
      source: 'Assistant Chat',
      createdAt: now,
    },
  ];
}

export function createSeedNotes(): WorkspaceNote[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'note-1',
      title: 'Design Direction Notes',
      content:
        'Deep midnight navy canvas (#070B17) paired with sapphire blue and muted royal violet accents. Keep metadata quiet and unboxed for a focused editorial feel across desktop and mobile.',
      category: 'idea',
      updatedAt: now,
    },
    {
      id: 'note-2',
      title: 'ملاحظات الإطلاق القادم',
      content:
        'التركيز على سرعة الاستجابة في الهاتف الذكي، وضوح النصوص العربية، وربط نتائج البحث مباشرة بقائمة المهام اليومية.',
      category: 'meeting',
      updatedAt: now,
    },
  ];
}

export function createSeedFilesPlaceholder(): AnalyzedFile[] {
  return [];
}
