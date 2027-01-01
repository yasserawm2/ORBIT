import { Language } from '../types/orbit';

export interface TranslationSchema {
  brand: string;
  tagline: string;
  founderCredit: string;
  nav: {
    home: string;
    assistant: string;
    research: string;
    files: string;
    tasks: string;
    workspace: string;
    newChat: string;
    recentThreads: string;
    language: string;
    toggleLangLabel: string;
    about: string;
    skipToContent: string;
    collapseSidebar: string;
    expandSidebar: string;
    primaryNavAria: string;
    mobileNavAria: string;
    homeAria: string;
    moreLabel: string;
  };
  home: {
    heroTitle: string;
    heroSubtitle: string;
    promptPlaceholder: string;
    sendPrompt: string;
    exploreModules: string;
    quickPrompts: string[];
    modulesHeading: string;
    modulesSub: string;
    modules: {
      assistantTitle: string;
      assistantMeta: string;
      assistantDesc: string;
      researchTitle: string;
      researchMeta: string;
      researchDesc: string;
      filesTitle: string;
      filesMeta: string;
      filesDesc: string;
      tasksTitle: string;
      tasksMeta: string;
      tasksDesc: string;
    };
    openModule: string;
    snapshotHeading: string;
    snapshotSub: string;
    viewWorkspace: string;
    recentChatsLabel: string;
    openTasksLabel: string;
    analyzedFilesLabel: string;
    savedBriefsLabel: string;
    continueReading: string;
    noRecentChats: string;
    dueLabel: string;
    demoNote: string;
  };
  assistant: {
    title: string;
    subtitle: string;
    newChat: string;
    threads: string;
    inputPlaceholder: string;
    send: string;
    stop: string;
    thinking: string;
    modes: {
      general: string;
      research: string;
      analyze: string;
      plan: string;
    };
    attachFile: string;
    removeFile: string;
    chooseFile: string;
    noFilesToAttach: string;
    copy: string;
    copied: string;
    saveNote: string;
    savedNote: string;
    addTask: string;
    addedTask: string;
    regenerate: string;
    emptyTitle: string;
    emptySub: string;
    starters: string[];
    deleteThread: string;
    pinThread: string;
    unpinThread: string;
    youLabel: string;
    orbitLabel: string;
    demoDisclaimer: string;
    searchThreadsPlaceholder: string;
    filterAll: string;
    filterPinned: string;
    noMatchThreads: string;
    storageWarning: string;
    codeLabel: string;
    copyCode: string;
    copiedCode: string;
    deleteThreadConfirmTitle: string;
    deleteThreadConfirmBody: string;
    streamingDone: string;
  };
  research: {
    title: string;
    subtitle: string;
    queryPlaceholder: string;
    runResearch: string;
    scopes: {
      all: string;
      market: string;
      technical: string;
      academic: string;
      strategy: string;
    };
    depthBrief: string;
    depthDeep: string;
    recentBriefs: string;
    historyTitle: string;
    historySearchPlaceholder: string;
    historyAll: string;
    historySaved: string;
    historyEmptyFilter: string;
    emptyTitle: string;
    emptySub: string;
    executiveSummary: string;
    keyFindings: string;
    analysisTitle: string;
    comparisonTitle: string;
    colDimension: string;
    colPrimary: string;
    colAlternative: string;
    colNote: string;
    followUpsTitle: string;
    sourcesTitle: string;
    sectionAll: string;
    sectionOverview: string;
    sectionFindings: string;
    sectionAnalysis: string;
    sectionSources: string;
    demoBriefNotice: string;
    demoBadge: string;
    liveBadge: string;
    saveBrief: string;
    savedBrief: string;
    exportMarkdown: string;
    turnIntoTasks: string;
    sentToTasks: string;
    diagnosticsToggle: string;
    askAssistant: string;
    sampleQueries: string[];
    generating: string;
    openSource: string;
    noSourcesFound: string;
    verifiedSourcesNote: string;
    retryResearch: string;
    errorTitle: string;
    insufficientSourcesTitle: string;
    sourceTypes: {
      peer_reviewed: string;
      institution: string;
      preprint: string;
      encyclopedia: string;
      web: string;
    };
      diagnostics: {
        title: string;
        discovered: string;
        found: string;
        accepted: string;
        rejected: string;
        preUnique: string;
        academic: string;
        institutional: string;
        preprint: string;
        encyclopedia: string;
        unrelated: string;
        wikiExcluded: string;
        invalid: string;
        duplicate: string;
        rateLimited: string;
      };
      evidenceTierLabels: {
        direct: string;
        supporting: string;
        contextual: string;
        excluded: string;
      };
      studyTypeLabels: {
        empirical: string;
        descriptive_qualitative: string;
        literature_review: string;
        theoretical_framework: string;
        unknown: string;
      };
      recencyLabels: {
        recent: string;
        archive: string;
        foundational: string;
      };
    uncertainMetadataLabel: string;
    missingMetadataLabel: string;
    doiMismatchLabel: string;
    originalLinkLabel: string;
    metadataFieldLabels: {
      title: string;
      authors: string;
      publisher: string;
      year: string;
      doi: string;
    };
  };
  files: {
    title: string;
    subtitle: string;
    uploadTitle: string;
    uploadHint: string;
    browseFiles: string;
    loadSamples: string;
    sampleLoaded: string;
    libraryTitle: string;
    emptyLibrary: string;
    words: string;
    lines: string;
    readTime: string;
    minShort: string;
    characters: string;
    summaryTitle: string;
    keywordsTitle: string;
    tableStatsTitle: string;
    jsonSchemaTitle: string;
    actionItemsTitle: string;
    extractTasks: string;
    askAboutFile: string;
    suggestedQuestions: string;
    previewTitle: string;
    deleteFile: string;
    binaryNotice: string;
    rowsLabel: string;
    columnsLabel: string;
    colHeader: string;
    typeHeader: string;
    uniqueHeader: string;
    rangeHeader: string;
    avgHeader: string;
    numericType: string;
    textType: string;
    analyzing: string;
    uploadSuccess: string;
    uploadErrorSize: string;
    uploadErrorRead: string;
    keysLabel: string;
    localOnlyNotice: string;
    deleteFileConfirmTitle: string;
    deleteFileConfirmBody: string;
    emptyInspectorTitle: string;
    supportedFormats: string;
  };
  tasks: {
    title: string;
    subtitle: string;
    newTaskPlaceholder: string;
    addTask: string;
    searchPlaceholder: string;
    autoPlan: string;
    focusPlanTitle: string;
    closePlan: string;
    filters: {
      all: string;
      active: string;
      completed: string;
      high: string;
    };
    priorities: {
      low: string;
      medium: string;
      high: string;
    };
    categories: {
      focus: string;
      research: string;
      files: string;
      followup: string;
    };
    dueDate: string;
    notesPlaceholder: string;
    markDone: string;
    markUndo: string;
    deleteTask: string;
    editTask: string;
    saveChanges: string;
    cancel: string;
    completedCount: string;
    remainingCount: string;
    emptyTitle: string;
    emptySub: string;
    clearCompleted: string;
    deleteConfirmTitle: string;
    deleteConfirmBody: string;
    confirmDelete: string;
    priorityAria: string;
    categoryAria: string;
    emptyCta: string;
  };
  workspace: {
    title: string;
    subtitle: string;
    progressLabel: string;
    notesHeading: string;
    newNote: string;
    noteTitlePlaceholder: string;
    noteContentPlaceholder: string;
    deleteNote: string;
    noteCategories: {
      general: string;
      research: string;
      meeting: string;
      idea: string;
    };
    savedItemsHeading: string;
    pinnedThreads: string;
    savedBriefs: string;
    filesLabel: string;
    preferencesHeading: string;
    languageSetting: string;
    languageDesc: string;
    directionLabel: string;
    exportBackup: string;
    resetData: string;
    resetConfirmTitle: string;
    resetConfirmBody: string;
    resetConfirmAction: string;
    cancel: string;
    emptyNotes: string;
    openLabel: string;
    noPinned: string;
    noBriefs: string;
    autosaved: string;
    openAbout: string;
    backupNote: string;
    appearanceHeading: string;
    appearanceDesc: string;
    modeLabel: string;
    modeDark: string;
    modeLight: string;
    themeLabel: string;
    livePreviewLabel: string;
    livePreviewTitle: string;
    livePreviewBody: string;
    livePreviewAction: string;
    appearanceSaved: string;
    searchNotesPlaceholder: string;
    noNotesMatch: string;
    deleteNoteConfirmTitle: string;
    deleteNoteConfirmBody: string;
    settingsHeading: string;
    privacyNote: string;
    tabNotesSaved: string;
    tabAppearance: string;
    tabAccountSettings: string;
    noteCategoryAria: string;
    guestProfileName: string;
    guestProfileSub: string;
    emptyNotesInspector: string;
  };
  onboarding: {
    title: string;
    subtitle: string;
    dismiss: string;
    startChat: string;
    startResearch: string;
    tryFiles: string;
    learnMore: string;
    points: Array<{ title: string; desc: string }>;
  };
  about: {
    title: string;
    subtitle: string;
    missionHeading: string;
    missionBody: string;
    capabilitiesHeading: string;
    bilingualHeading: string;
    bilingualBody: string;
    privacyHeading: string;
    privacyBody: string;
    resilienceHeading: string;
    resilienceBody: string;
    quickActionsHeading: string;
    replayOnboarding: string;
    openWorkspace: string;
    openAssistant: string;
    exportBackup: string;
    freeNote: string;
    footerLink: string;
  };
  common: {
    delete: string;
    close: string;
    today: string;
    tomorrow: string;
    copiedToClipboard: string;
    backupDownloaded: string;
    dataReset: string;
    tasksExtracted: string;
    taskAdded: string;
    noteSaved: string;
    onboardingReopened: string;
    cancel: string;
  };
}

export const TRANSLATIONS: Record<Language, TranslationSchema> = {
  en: {
    brand: 'ORBIT',
    tagline: 'Think Smarter. Work Beyond.',
    founderCredit: 'Founded & Developed by Yasser Lotfi',
    nav: {
      home: 'Home',
      assistant: 'Assistant',
      research: 'Research',
      files: 'Files',
      tasks: 'Tasks',
      workspace: 'Workspace',
      newChat: 'New Chat',
      recentThreads: 'Recent Threads',
      language: 'Language',
      toggleLangLabel: 'العربية',
      about: 'About ORBIT',
      skipToContent: 'Skip to main content',
      collapseSidebar: 'Collapse sidebar',
      expandSidebar: 'Expand sidebar',
      primaryNavAria: 'Primary navigation',
      mobileNavAria: 'Mobile navigation',
      homeAria: 'ORBIT Home',
      moreLabel: 'More',
    },
    home: {
      heroTitle: 'Calm intelligence for focused work.',
      heroSubtitle:
        'A unified bilingual workspace bringing together conversational assistance, structured research, private local file analysis, and focused task execution.',
      promptPlaceholder: 'Ask anything, plan a sprint, or synthesize a topic...',
      sendPrompt: 'Launch Chat',
      exploreModules: 'Explore Modules',
      quickPrompts: [
        'Draft a 30-day mobile product launch plan',
        'Compare edge computing vs cloud inference',
        'Summarize key metrics from my workspace files',
        'Translate a brief into refined Arabic prose',
      ],
      modulesHeading: 'Core Capabilities',
      modulesSub: 'Switch seamlessly between tools without losing context.',
      modules: {
        assistantTitle: 'AI Assistant',
        assistantMeta: 'Multi-thread · Bilingual',
        assistantDesc:
          'Central chat interface with streaming responses, focus modes, file attachment context, and one-tap task capture.',
        researchTitle: 'Research Tools',
        researchMeta: 'Structured briefs · Exportable',
        researchDesc:
          'Generate executive summaries, side-by-side comparison matrices, follow-up questions, and clean Markdown exports.',
        filesTitle: 'File Analysis',
        filesMeta: 'Local parsing · Instant stats',
        filesDesc:
          'Inspect TXT, Markdown, CSV, JSON, and code files directly in the browser with keyword extraction and numeric summaries.',
        tasksTitle: 'Smart Tasks',
        tasksMeta: 'Priorities · Daily focus',
        tasksDesc:
          'Organize work linked from chats, research, and files, then auto-generate a balanced daily focus schedule.',
      },
      openModule: 'Open',
      snapshotHeading: 'Workspace Snapshot',
      snapshotSub: 'Live summary stored locally on your device.',
      viewWorkspace: 'Open Workspace',
      recentChatsLabel: 'Active Threads',
      openTasksLabel: 'Open Tasks',
      analyzedFilesLabel: 'Analyzed Files',
      savedBriefsLabel: 'Research Briefs',
      continueReading: 'Resume thread',
      noRecentChats: 'Start your first conversation above.',
      dueLabel: 'Due',
      demoNote: 'Powered by Gemini on the server. Supports English and Arabic with your API key stored in environment secrets.',
    },
    assistant: {
      title: 'Assistant',
      subtitle: 'Central conversational workspace',
      newChat: 'New Chat',
      threads: 'Threads',
      inputPlaceholder: 'Message ORBIT...',
      send: 'Send',
      stop: 'Stop',
      thinking: 'Thinking...',
      modes: {
        general: 'General',
        research: 'Research',
        analyze: 'Analyze',
        plan: 'Plan',
      },
      attachFile: 'Attach file',
      removeFile: 'Remove attachment',
      chooseFile: 'Select a workspace file',
      noFilesToAttach: 'Upload a file in the Files tab to attach it here.',
      copy: 'Copy',
      copied: 'Copied',
      saveNote: 'Save note',
      savedNote: 'Saved',
      addTask: 'Create task',
      addedTask: 'Added',
      regenerate: 'Regenerate',
      emptyTitle: 'Where should we start?',
      emptySub: 'Select a focus mode or try one of the prompts below. Prompts in Arabic or English automatically receive matching replies.',
      starters: [
        'Design an executive summary structure for a board deck',
        'Build a focused weekly routine for deep engineering work',
        'Compare SQLite, Postgres, and local-first storage for mobile apps',
        'اكتب خطة مختصرة لإطلاق تطبيق إنتاجية للهاتف الذكي',
      ],
      deleteThread: 'Delete thread',
      pinThread: 'Pin thread',
      unpinThread: 'Unpin thread',
      youLabel: 'You',
      orbitLabel: 'ORBIT',
      demoDisclaimer: 'Powered by Gemini · Responses generated securely on the server',
      searchThreadsPlaceholder: 'Search conversations...',
      filterAll: 'All',
      filterPinned: 'Pinned',
      noMatchThreads: 'No conversations match your filter.',
      storageWarning: 'Browser storage is nearly full. Your latest chats are still mirrored safely, and we recommend exporting a JSON backup from Workspace.',
      codeLabel: 'code',
      copyCode: 'Copy',
      copiedCode: 'Copied',
      deleteThreadConfirmTitle: 'Delete this conversation?',
      deleteThreadConfirmBody: 'This conversation and its messages will be permanently removed from your local workspace.',
      streamingDone: 'Response complete',
    },
    research: {
      title: 'Research',
      subtitle: 'Structured synthesis and side-by-side comparisons',
      queryPlaceholder: 'Enter a topic, market shift, or technical question...',
      runResearch: 'Synthesize',
      scopes: {
        all: 'All',
        market: 'Market',
        technical: 'Technical',
        academic: 'Academic',
        strategy: 'Strategy',
      },
      depthBrief: 'Concise Brief',
      depthDeep: 'Deep Dive',
      recentBriefs: 'Research History',
      historyTitle: 'History',
      historySearchPlaceholder: 'Search research history...',
      historyAll: 'All',
      historySaved: 'Saved',
      historyEmptyFilter: 'No research items match your filter.',
      emptyTitle: 'Start a structured research brief',
      emptySub: 'Ask a research question above to generate an Overview, Key Findings, Analysis, and Sources.',
      executiveSummary: 'Overview',
      keyFindings: 'Key Findings',
      analysisTitle: 'Analysis',
      comparisonTitle: 'Comparative Trade-Offs',
      colDimension: 'Dimension',
      colPrimary: 'Recommended for Criterion',
      colAlternative: 'Alternative',
      colNote: 'Takeaway',
      followUpsTitle: 'Follow-Up Questions',
      sourcesTitle: 'Sources',
      sectionAll: 'All',
      sectionOverview: 'Overview',
      sectionFindings: 'Findings',
      sectionAnalysis: 'Analysis',
      sectionSources: 'Sources',
      demoBriefNotice: 'Simulated result generated in Demo Mode because Gemini API was unavailable or rate-limited. Live research resumes automatically when Gemini is available.',
      demoBadge: 'Demo Mode',
      liveBadge: 'Gemini',
      saveBrief: 'Save to Workspace',
      savedBrief: 'Saved in Workspace',
      exportMarkdown: 'Export Markdown',
      turnIntoTasks: 'Send to Tasks',
      sentToTasks: 'Sent to Tasks',
      diagnosticsToggle: 'View source verification details',
      askAssistant: 'Discuss in Chat',
      sampleQueries: [
        'Mobile-first AI workspace adoption in MENA enterprises',
        'Local-first sync vs cloud-only architecture for productivity apps',
        'Bilingual RTL/LTR typography best practices for iOS and Android',
      ],
      generating: 'Researching...',
      openSource: 'Open source',
      noSourcesFound:
        'No verified, topic-relevant academic or institutional publications were found in live public indexes (DOAJ, ERIC, OpenAlex, Europe PMC, arXiv, Semantic Scholar) for this query. ORBIT never fabricates citations or substitutes Wikipedia as primary academic evidence.',
      verifiedSourcesNote:
        'Source titles, authors, venues, years, DOIs, and URLs are retrieved live and validated against DOAJ, ERIC, OpenAlex, Europe PMC, arXiv, and Semantic Scholar, ranked by relevance and scholarly authority.',
      retryResearch: 'Retry research',
      errorTitle: 'Research could not be completed',
      insufficientSourcesTitle: 'Insufficient academic evidence',
      sourceTypes: {
        peer_reviewed: 'Peer-reviewed',
        institution: 'Institution',
        preprint: 'Preprint',
        encyclopedia: 'Encyclopedia',
        web: 'Web',
      },
      diagnostics: {
        title: 'Source-quality diagnostic',
        discovered: 'Discovered',
        found: 'Unique',
        accepted: 'Accepted',
        rejected: 'Rejected',
        preUnique: 'Pre-unique filtered',
        academic: 'Academic',
        institutional: 'Institutional',
        preprint: 'Preprint',
        encyclopedia: 'Encyclopedia',
        unrelated: 'Unrelated',
        wikiExcluded: 'Wikipedia/weak excluded',
        invalid: 'Invalid metadata',
        duplicate: 'Duplicates',
        rateLimited: 'rate-limited',
      },
      evidenceTierLabels: {
        direct: 'Direct evidence',
        supporting: 'Supporting',
        contextual: 'Contextual',
        excluded: 'Excluded',
      },
      studyTypeLabels: {
        empirical: 'Empirical study',
        descriptive_qualitative: 'Descriptive / Qualitative',
        literature_review: 'Literature review',
        theoretical_framework: 'Theoretical / Proposal',
        unknown: 'Methodology unspecified',
      },
      recencyLabels: {
        recent: 'Recent',
        archive: 'Earlier',
        foundational: 'Foundational',
      },
      uncertainMetadataLabel: 'Unverified conflict across providers',
      missingMetadataLabel: 'Missing metadata',
      doiMismatchLabel: 'DOI metadata mismatch',
      originalLinkLabel: 'Original source',
      metadataFieldLabels: {
        title: 'title',
        authors: 'authors',
        publisher: 'journal',
        year: 'year',
        doi: 'DOI',
      },
    },
    files: {
      title: 'File Analysis',
      subtitle: 'Instant local inspection for notes, data tables, and code',
      uploadTitle: 'Drop a file or tap to browse',
      uploadHint: 'Supports TXT, MD, CSV, JSON, JS, TS, HTML · Binary metadata for PDF/DOCX/Images',
      browseFiles: 'Choose File',
      loadSamples: 'Add Sample Files',
      sampleLoaded: 'Sample files added',
      libraryTitle: 'Workspace Files',
      emptyLibrary: 'No files analyzed yet. Upload a document or load sample files to inspect instant metrics.',
      words: 'Words',
      lines: 'Lines',
      readTime: 'Read Time',
      minShort: 'min',
      characters: 'Characters',
      summaryTitle: 'Key Highlights',
      keywordsTitle: 'Frequent Terms',
      tableStatsTitle: 'Column Profile',
      jsonSchemaTitle: 'JSON Structure',
      actionItemsTitle: 'Detected Action Items',
      extractTasks: 'Add to Smart Tasks',
      askAboutFile: 'Ask in Assistant',
      suggestedQuestions: 'Suggested Prompts',
      previewTitle: 'Content Preview',
      deleteFile: 'Remove file',
      binaryNotice: 'Binary format detected. File metadata is available locally; upload plain text, Markdown, CSV, or JSON for full content extraction.',
      rowsLabel: 'rows',
      columnsLabel: 'columns',
      colHeader: 'Column',
      typeHeader: 'Type',
      uniqueHeader: 'Unique',
      rangeHeader: 'Range',
      avgHeader: 'Average',
      numericType: 'Number',
      textType: 'Text',
      analyzing: 'Analyzing file...',
      uploadSuccess: 'File analyzed locally and added to your workspace.',
      uploadErrorSize: 'File exceeds the 2 MB text analysis limit. Please upload a smaller file.',
      uploadErrorRead: 'Unable to read this file. Try a plain text, Markdown, CSV, or JSON document.',
      keysLabel: 'keys',
      localOnlyNotice: '100% local processing. Uploaded files and summaries stay strictly on your device and are never sent to cloud sync or Firebase.',
      deleteFileConfirmTitle: 'Remove this file?',
      deleteFileConfirmBody: 'This analyzed file and its local summary will be removed from your browser workspace.',
      emptyInspectorTitle: 'Ready to inspect a file locally',
      supportedFormats: 'TXT · MD · CSV · JSON · JS · TS · HTML · SQL · PY',
    },
    tasks: {
      title: 'Smart Tasks',
      subtitle: 'Prioritized execution linked to your workspace',
      newTaskPlaceholder: 'Add a task or action item...',
      addTask: 'Add',
      searchPlaceholder: 'Filter tasks...',
      autoPlan: 'Build Focus Plan',
      focusPlanTitle: 'Recommended Focus Schedule',
      closePlan: 'Dismiss',
      filters: {
        all: 'All',
        active: 'Active',
        completed: 'Completed',
        high: 'High Priority',
      },
      priorities: {
        low: 'Low',
        medium: 'Medium',
        high: 'High',
      },
      categories: {
        focus: 'Focus',
        research: 'Research',
        files: 'Files',
        followup: 'Follow-up',
      },
      dueDate: 'Due Date',
      notesPlaceholder: 'Optional details or context...',
      markDone: 'Complete task',
      markUndo: 'Reopen task',
      deleteTask: 'Delete task',
      editTask: 'Edit task',
      saveChanges: 'Save',
      cancel: 'Cancel',
      completedCount: 'completed',
      remainingCount: 'remaining',
      emptyTitle: 'Clear runway',
      emptySub: 'No tasks match your current filter. Add a task above or extract action items from a file.',
      clearCompleted: 'Clear completed',
      deleteConfirmTitle: 'Delete this task?',
      deleteConfirmBody: 'This task will be removed from your local workspace.',
      confirmDelete: 'Delete',
      priorityAria: 'Task priority',
      categoryAria: 'Task category',
      emptyCta: 'Focus on adding a task above',
    },
    workspace: {
      title: 'Workspace',
      subtitle: 'Personal notes, saved items, and preferences',
      progressLabel: 'Task Completion',
      notesHeading: 'Personal Notes',
      newNote: 'New Note',
      noteTitlePlaceholder: 'Note title...',
      noteContentPlaceholder: 'Capture thoughts, meeting decisions, or drafts...',
      deleteNote: 'Delete note',
      noteCategories: {
        general: 'General',
        research: 'Research',
        meeting: 'Meeting',
        idea: 'Idea',
      },
      savedItemsHeading: 'Saved Collections',
      pinnedThreads: 'Pinned Threads',
      savedBriefs: 'Saved Research Briefs',
      filesLabel: 'Files',
      preferencesHeading: 'Preferences',
      languageSetting: 'Display Language',
      languageDesc: 'Switching language updates layout direction automatically between LTR and RTL.',
      directionLabel: 'Active layout direction: Left-to-Right (LTR)',
      exportBackup: 'Export Backup (JSON)',
      resetData: 'Reset Demo Workspace',
      resetConfirmTitle: 'Reset local workspace?',
      resetConfirmBody: 'This clears your local edits and restores the initial ORBIT prototype items.',
      resetConfirmAction: 'Reset Workspace',
      cancel: 'Cancel',
      emptyNotes: 'No notes yet. Create your first note to start organizing.',
      openLabel: 'Open',
      noPinned: 'Pin a conversation from the Assistant view to keep it here.',
      noBriefs: 'Save a brief from the Research view to reference it here.',
      autosaved: 'Saved locally',
      openAbout: 'About ORBIT',
      backupNote: 'All workspace data stays on your device. Export a JSON copy anytime for safe keeping.',
      appearanceHeading: 'Appearance',
      appearanceDesc: 'Choose a color theme and appearance mode. Changes apply instantly and save automatically.',
      modeLabel: 'Appearance Mode',
      modeDark: 'Dark',
      modeLight: 'Light',
      themeLabel: 'Color Theme',
      livePreviewLabel: 'Live Preview',
      livePreviewTitle: 'Think Smarter. Work Beyond.',
      livePreviewBody: 'Preview how ORBIT surfaces, typography, and accent controls adapt to your selected theme.',
      livePreviewAction: 'Primary Action',
      appearanceSaved: 'Saved automatically',
      searchNotesPlaceholder: 'Search notes...',
      noNotesMatch: 'No notes match your search.',
      deleteNoteConfirmTitle: 'Delete this note?',
      deleteNoteConfirmBody: 'This note will be permanently removed from your local workspace.',
      settingsHeading: 'Settings',
      privacyNote: 'File Analysis stays 100% local on your device and is never uploaded to Firebase or cloud sync.',
      tabNotesSaved: 'Notes & Saved',
      tabAppearance: 'Appearance',
      tabAccountSettings: 'Account & Settings',
      noteCategoryAria: 'Note category',
      guestProfileName: 'Guest Workspace',
      guestProfileSub: 'Local-first · Saved on this device',
      emptyNotesInspector: 'Select a note from the list or create a new note to start writing.',
    },
    onboarding: {
      title: 'Welcome to ORBIT',
      subtitle: 'A quick guide to getting started in your private bilingual workspace.',
      dismiss: 'Dismiss',
      startChat: 'Start a Chat',
      startResearch: 'Run Research',
      tryFiles: 'Analyze Files',
      learnMore: 'About ORBIT',
      points: [
        {
          title: 'Four Connected Tools',
          desc: 'Move between Assistant, Research, File Analysis, and Smart Tasks without losing context.',
        },
        {
          title: 'Full Bilingual Parity',
          desc: 'Switch between English (LTR) and Arabic (RTL) anytime from the sidebar or mobile header.',
        },
        {
          title: 'Private & Resilient',
          desc: 'Everything saves locally in your browser. If live AI quota is busy, Demo Mode keeps you moving.',
        },
      ],
    },
    about: {
      title: 'About ORBIT',
      subtitle: 'Product overview, privacy principles, and how your workspace stays resilient.',
      missionHeading: 'Designed for Calm, Focused Work',
      missionBody:
        'ORBIT brings conversational assistance, structured four-section research, instant local file inspection, and smart task planning into a single mobile-first workspace. It is built to stay fast, readable, and clutter-free on both phones and desktops.',
      capabilitiesHeading: 'Core Capabilities',
      bilingualHeading: 'English LTR & Arabic RTL Parity',
      bilingualBody:
        'Every view, navigation rail, table, form, and typography scale adapts automatically when switching between English and Arabic so both reading directions feel native.',
      privacyHeading: 'Local-First Privacy',
      privacyBody:
        'Conversations, research briefs, notes, tasks, and analyzed file metrics are saved locally in your browser (with IndexedDB mirroring for reliability). All live AI requests run through the server—no API keys are ever sent to the browser, and no accounts or paid subscriptions are required.',
      resilienceHeading: 'Live AI with Automatic Fallback',
      resilienceBody:
        'ORBIT routes live requests to Gemini free-tier models with automatic recovery. If a quota limit or temporary upstream outage occurs, ORBIT clearly labels simulated results in Demo Mode so your workflow never breaks.',
      quickActionsHeading: 'Helpful Actions',
      replayOnboarding: 'Replay Welcome Guide',
      openWorkspace: 'Open Workspace',
      openAssistant: 'Open Assistant',
      exportBackup: 'Export Local Backup',
      freeNote: 'No paid subscriptions or external account sign-in required.',
      footerLink: 'About ORBIT',
    },
    common: {
      delete: 'Delete',
      close: 'Close',
      today: 'Today',
      tomorrow: 'Tomorrow',
      copiedToClipboard: 'Copied to clipboard',
      backupDownloaded: 'Workspace backup exported',
      dataReset: 'Demo workspace restored',
      tasksExtracted: 'Action items added to Smart Tasks',
      taskAdded: 'Task added to Smart Tasks',
      noteSaved: 'Saved to Personal Notes',
      onboardingReopened: 'Welcome guide restored on Home',
      cancel: 'Cancel',
    },
  },
  ar: {
    brand: 'ORBIT',
    tagline: 'Think Smarter. Work Beyond.',
    founderCredit: 'تأسيس وتطوير: ياسر لطفي',
    nav: {
      home: 'الرئيسية',
      assistant: 'المساعد',
      research: 'البحث',
      files: 'الملفات',
      tasks: 'المهام',
      workspace: 'المساحة',
      newChat: 'محادثة جديدة',
      recentThreads: 'المحادثات الأخيرة',
      language: 'اللغة',
      toggleLangLabel: 'English',
      about: 'عن ORBIT',
      skipToContent: 'الانتقال إلى المحتوى الرئيسي',
      collapseSidebar: 'طيّ القائمة الجانبية',
      expandSidebar: 'توسيع القائمة الجانبية',
      primaryNavAria: 'التنقل الرئيسي',
      mobileNavAria: 'التنقل على الهاتف',
      homeAria: 'الصفحة الرئيسية لـ ORBIT',
      moreLabel: 'المزيد',
    },
    home: {
      heroTitle: 'ذكاء هادئ لإنجاز أكثر تركيزاً.',
      heroSubtitle:
        'مساحة عمل موحدة ثنائية اللغة تجمع بين المساعد الذكي، والبحث المنظم، وتحليل الملفات المحلي بخصوصية تامة، وإدارة المهام.',
      promptPlaceholder: 'اسأل أي سؤال، أو خطط لمشروعك، أو لخّص موضوعاً...',
      sendPrompt: 'ابدأ المحادثة',
      exploreModules: 'استكشف الأدوات',
      quickPrompts: [
        'ضع خطة إطلاق لمدة 30 يوماً لتطبيق هاتف ذكي',
        'قارن بين الحوسبة الطرفية والسحابية لتطبيقات الذكاء الاصطناعي',
        'لخّص أهم المؤشرات من ملفات مساحة العمل',
        'اكتب ملخصاً تنفيذياً واضحاً باللغة العربية الفصحى',
      ],
      modulesHeading: 'الأدوات الأساسية',
      modulesSub: 'تنقّل بسلاسة بين الأدوات مع الحفاظ على سياق عملك.',
      modules: {
        assistantTitle: 'المساعد الذكي',
        assistantMeta: 'محادثات متعددة · ثنائي اللغة',
        assistantDesc:
          'واجهة محادثة مركزية بإجابات فورية متدفقة، وأوضاع تركيز، وربط الملفات، وتحويل الردود إلى مهام.',
        researchTitle: 'أدوات البحث',
        researchMeta: 'ملخصات منظمة · قابلة للتصدير',
        researchDesc:
          'إعداد ملخصات تنفيذية، وجداول مقارنة واضحة، وأسئلة متابعة، وتصدير مباشر بصيغة Markdown.',
        filesTitle: 'تحليل الملفات',
        filesMeta: 'معالجة محلية · إحصاءات فورية',
        filesDesc:
          'فحص ملفات TXT وMarkdown وCSV وJSON والكود مباشرة داخل المتصفح مع استخراج الكلمات المفتاحية والإحصاءات.',
        tasksTitle: 'المهام الذكية',
        tasksMeta: 'أولويات واضحة · خطة يومية',
        tasksDesc:
          'تنظيم المهام المرتبطة بالمحادثات والأبحاث والملفات مع إنشاء جدول تركيز يومي تلقائي.',
      },
      openModule: 'فتح',
      snapshotHeading: 'لمحة عن مساحتك',
      snapshotSub: 'ملخص مباشر محفوظ محلياً على جهازك.',
      viewWorkspace: 'فتح المساحة',
      recentChatsLabel: 'المحادثات النشطة',
      openTasksLabel: 'المهام المفتوحة',
      analyzedFilesLabel: 'الملفات المحللة',
      savedBriefsLabel: 'ملخصات البحث',
      continueReading: 'متابعة المحادثة',
      noRecentChats: 'ابدأ أول محادثة لك من الأعلى.',
      dueLabel: 'الاستحقاق',
      demoNote: 'يعمل عبر Gemini من الخادم بشكل آمن مع دعم العربية والإنجليزية وحفظ المفتاح في المتغيرات السرية.',
    },
    assistant: {
      title: 'المساعد',
      subtitle: 'مساحة المحادثة المركزية',
      newChat: 'محادثة جديدة',
      threads: 'المحادثات',
      inputPlaceholder: 'اكتب رسالتك إلى ORBIT...',
      send: 'إرسال',
      stop: 'إيقاف',
      thinking: 'جارٍ التفكير...',
      modes: {
        general: 'عام',
        research: 'بحث',
        analyze: 'تحليل',
        plan: 'تخطيط',
      },
      attachFile: 'إرفاق ملف',
      removeFile: 'إزالة المرفق',
      chooseFile: 'اختر ملفاً من المساحة',
      noFilesToAttach: 'ارفع ملفاً من قسم الملفات لإرفاقه هنا.',
      copy: 'نسخ',
      copied: 'تم النسخ',
      saveNote: 'حفظ كملاحظة',
      savedNote: 'تم الحفظ',
      addTask: 'إضافة كمهمة',
      addedTask: 'أُضيفت',
      regenerate: 'إعادة التوليد',
      emptyTitle: 'من أين نبدأ اليوم؟',
      emptySub: 'اختر وضع العمل أو جرّب أحد الاقتراحات أدناه. يتعرّف النظام تلقائياً على اللغة العربية والإنجليزية.',
      starters: [
        'اقترح هيكلاً لملخص تنفيذي موجه لمجلس الإدارة',
        'صمّم جدولاً أسبوعياً متوازناً للعمل العميق والتطوير',
        'قارن بين SQLite وPostgreSQL والتخزين المحلي لتطبيقات الهاتف',
        'Draft a crisp 3-step launch checklist for a bilingual app',
      ],
      deleteThread: 'حذف المحادثة',
      pinThread: 'تثبيت المحادثة',
      unpinThread: 'إلغاء التثبيت',
      youLabel: 'أنت',
      orbitLabel: 'ORBIT',
      demoDisclaimer: 'مدعوم بـ Gemini · تُعالج الردود بأمان عبر الخادم',
      searchThreadsPlaceholder: 'ابحث في المحادثات...',
      filterAll: 'الكل',
      filterPinned: 'المثبتة',
      noMatchThreads: 'لا توجد محادثات مطابقة للتصفية الحالية.',
      storageWarning: 'مساحة التخزين في المتصفح أوشكت على الامتلاء. محادثاتك محفوظة بأمان في النسخة الاحتياطية الداخلية؛ نوصي بتصدير نسخة JSON من المساحة الشخصية.',
      codeLabel: 'كود',
      copyCode: 'نسخ',
      copiedCode: 'تم النسخ',
      deleteThreadConfirmTitle: 'حذف هذه المحادثة؟',
      deleteThreadConfirmBody: 'ستُحذف هذه المحادثة وجميع رسائلها نهائياً من مساحة عملك المحلية.',
      streamingDone: 'اكتمل الرد',
    },
    research: {
      title: 'البحث',
      subtitle: 'تركيب معرفي منظم ومقارنات واضحة',
      queryPlaceholder: 'أدخل موضوعاً أو سؤالاً تقنياً أو اتجاهاً سوقياً...',
      runResearch: 'تحليل الموضوع',
      scopes: {
        all: 'الكل',
        market: 'السوق',
        technical: 'تقني',
        academic: 'أكاديمي',
        strategy: 'استراتيجية',
      },
      depthBrief: 'ملخص موجز',
      depthDeep: 'دراسة معمقة',
      recentBriefs: 'سجل الأبحاث',
      historyTitle: 'السجل',
      historySearchPlaceholder: 'ابحث في سجل الأبحاث...',
      historyAll: 'الكل',
      historySaved: 'المحفوظة',
      historyEmptyFilter: 'لا توجد أبحاث مطابقة للتصفية الحالية.',
      emptyTitle: 'ابدأ بحثاً منظماً',
      emptySub: 'اطرح سؤالاً بحثياً بالأعلى للحصول على نظرة عامة، ونتائج رئيسية، وتحليل، ومصادر.',
      executiveSummary: 'نظرة عامة',
      keyFindings: 'النتائج الرئيسية',
      analysisTitle: 'التحليل',
      comparisonTitle: 'مقارنة الخيارات',
      colDimension: 'المعيار',
      colPrimary: 'الأنسب لهذا المعيار',
      colAlternative: 'البديل',
      colNote: 'الخلاصة',
      followUpsTitle: 'أسئلة متابعة مقترحة',
      sourcesTitle: 'المصادر',
      sectionAll: 'الكل',
      sectionOverview: 'نظرة عامة',
      sectionFindings: 'النتائج',
      sectionAnalysis: 'التحليل',
      sectionSources: 'المصادر',
      demoBriefNotice: 'نتيجة محاكاة تم إنشاؤها في الوضع التجريبي لتعذّر الوصول إلى Gemini API مؤقتاً. سيعود البحث المباشر تلقائياً فور توفر الخدمة.',
      demoBadge: 'وضع تجريبي',
      liveBadge: 'Gemini',
      saveBrief: 'حفظ في المساحة',
      savedBrief: 'محفوظ في المساحة',
      exportMarkdown: 'تصدير Markdown',
      turnIntoTasks: 'إرسال إلى المهام',
      sentToTasks: 'أُرسلت إلى المهام',
      diagnosticsToggle: 'عرض تفاصيل التحقق من المصادر',
      askAssistant: 'مناقشة في المساعد',
      sampleQueries: [
        'اعتماد مساحات العمل الذكية للهواتف في شركات الشرق الأوسط',
        'المقارنة بين المعمارية المحلية والسحابية لتطبيقات الإنتاجية',
        'أفضل ممارسات الخطوط العربية RTL وتجربة المستخدم على iOS وAndroid',
      ],
      generating: 'جارٍ إعداد البحث...',
      openSource: 'فتح المصدر',
      noSourcesFound:
        'لم يتم العثور على مصادر أكاديمية أو مؤسسية موثّقة ومرتبطة مباشرة بهذا الاستعلام في الفهارس العامة المباشرة (DOAJ وERIC وOpenAlex وEurope PMC وarXiv وSemantic Scholar). لا يختلق ORBIT مراجع ولا يستخدم ويكيبيديا كدليل أكاديمي أساسي.',
      verifiedSourcesNote:
        'يتم جلب عناوين المصادر والمؤلفين والجهات الناشرة والسنوات ومعرفات DOI والروابط والتحقق منها مباشرة من DOAJ وERIC وOpenAlex وEurope PMC وarXiv وSemantic Scholar، مع ترتيبها حسب الصلة والموثوقية الأكاديمية.',
      retryResearch: 'إعادة المحاولة',
      errorTitle: 'تعذّر إكمال البحث',
      insufficientSourcesTitle: 'أدلة أكاديمية غير كافية',
      sourceTypes: {
        peer_reviewed: 'محكّم علمياً',
        institution: 'مؤسسة رسمية',
        preprint: 'مسودة بحثية',
        encyclopedia: 'موسوعة عامة',
        web: 'ويب',
      },
      diagnostics: {
        title: 'تشخيص جودة المصادر',
        discovered: 'المكتشف خام',
        found: 'الفريدة',
        accepted: 'المقبولة',
        rejected: 'المستبعدة',
        preUnique: 'مصفّاة قبل التفرد',
        academic: 'أكاديمي محكّم',
        institutional: 'مؤسسي',
        preprint: 'مسودة بحثية',
        encyclopedia: 'موسوعة',
        unrelated: 'غير مرتبط',
        wikiExcluded: 'ويكيبيديا/ضعيف مستبعد',
        invalid: 'بيانات غير صالحة',
        duplicate: 'مكررة',
        rateLimited: 'تجاوز حد الطلبات',
      },
      evidenceTierLabels: {
        direct: 'دليل مباشر',
        supporting: 'دليل داعم',
        contextual: 'مصدر سياقي',
        excluded: 'مستبعد',
      },
      studyTypeLabels: {
        empirical: 'دراسة تجريبية',
        descriptive_qualitative: 'وصفية / نوعية',
        literature_review: 'مراجعة أدبية',
        theoretical_framework: 'إطار نظري / مقترح',
        unknown: 'منهجية غير محددة',
      },
      recencyLabels: {
        recent: 'حديث',
        archive: 'سابق',
        foundational: 'تأسيسي',
      },
      uncertainMetadataLabel: 'بيانات متعارضة بين المصادر',
      missingMetadataLabel: 'بيانات ناقصة',
      doiMismatchLabel: 'عدم تطابق بيانات DOI',
      originalLinkLabel: 'رابط المصدر الأصلي',
      metadataFieldLabels: {
        title: 'العنوان',
        authors: 'المؤلفون',
        publisher: 'المجلة',
        year: 'السنة',
        doi: 'DOI',
      },
    },
    files: {
      title: 'تحليل الملفات',
      subtitle: 'فحص محلي فوري للمستندات والجداول والكود',
      uploadTitle: 'أسقط ملفاً أو انقر للاختيار',
      uploadHint: 'يدعم TXT وMD وCSV وJSON وJS وTS وHTML · بيانات وصفية لملفات PDF وDOCX والصور',
      browseFiles: 'اختيار ملف',
      loadSamples: 'إضافة ملفات تجريبية',
      sampleLoaded: 'تمت إضافة الملفات التجريبية',
      libraryTitle: 'ملفات المساحة',
      emptyLibrary: 'لا توجد ملفات محللة بعد. ارفع ملفاً أو حمّل الملفات التجريبية للاطلاع على التحليل الفوري.',
      words: 'الكلمات',
      lines: 'الأسطر',
      readTime: 'مدة القراءة',
      minShort: 'د',
      characters: 'الأحرف',
      summaryTitle: 'أبرز النقاط',
      keywordsTitle: 'الكلمات الأكثر تكراراً',
      tableStatsTitle: 'تحليل الأعمدة',
      jsonSchemaTitle: 'بنية JSON',
      actionItemsTitle: 'بنود العمل المكتشفة',
      extractTasks: 'إضافة إلى المهام',
      askAboutFile: 'اسأل المساعد',
      suggestedQuestions: 'أسئلة مقترحة',
      previewTitle: 'معاينة المحتوى',
      deleteFile: 'حذف الملف',
      binaryNotice: 'تم اكتشاف ملف ثنائي. تعرض البيانات الوصفية محلياً؛ ارفع ملفات نصية أو Markdown أو CSV أو JSON للتحليل الكامل.',
      rowsLabel: 'صف',
      columnsLabel: 'عمود',
      colHeader: 'العمود',
      typeHeader: 'النوع',
      uniqueHeader: 'قيم فريدة',
      rangeHeader: 'النطاق',
      avgHeader: 'المتوسط',
      numericType: 'رقمي',
      textType: 'نصي',
      analyzing: 'جارٍ تحليل الملف...',
      uploadSuccess: 'تم تحليل الملف محلياً وإضافته إلى مساحتك.',
      uploadErrorSize: 'يتجاوز الملف حد 2 ميجابايت للتحليل النصي. يرجى اختيار ملف أصغر.',
      uploadErrorRead: 'تعذّرت قراءة هذا الملف. جرّب ملفاً نصياً أو Markdown أو CSV أو JSON.',
      keysLabel: 'حقل',
      localOnlyNotice: 'معالجة محلية 100%. تبقى جميع الملفات وملخصاتها على جهازك فقط ولا تُرفع إطلاقاً إلى السحابة أو Firebase.',
      deleteFileConfirmTitle: 'إزالة هذا الملف؟',
      deleteFileConfirmBody: 'ستُزال بيانات هذا الملف وملخصه المحلي من مساحة عملك في المتصفح.',
      emptyInspectorTitle: 'جاهز لفحص ملف محلياً',
      supportedFormats: 'TXT · MD · CSV · JSON · JS · TS · HTML · SQL · PY',
    },
    tasks: {
      title: 'المهام الذكية',
      subtitle: 'تنفيذ منظم مرتبط بمساحة عملك',
      newTaskPlaceholder: 'أضف مهمة جديدة أو خطوة عملية...',
      addTask: 'إضافة',
      searchPlaceholder: 'تصفية المهام...',
      autoPlan: 'إنشاء خطة التركيز',
      focusPlanTitle: 'جدول التركيز المقترح لليوم',
      closePlan: 'إخفاء',
      filters: {
        all: 'الكل',
        active: 'النشطة',
        completed: 'المكتملة',
        high: 'أولوية عالية',
      },
      priorities: {
        low: 'منخفضة',
        medium: 'متوسطة',
        high: 'عالية',
      },
      categories: {
        focus: 'تركيز',
        research: 'بحث',
        files: 'ملفات',
        followup: 'متابعة',
      },
      dueDate: 'تاريخ الاستحقاق',
      notesPlaceholder: 'تفاصيل أو ملاحظات إضافية...',
      markDone: 'إكمال المهمة',
      markUndo: 'إعادة فتح المهمة',
      deleteTask: 'حذف المهمة',
      editTask: 'تعديل المهمة',
      saveChanges: 'حفظ',
      cancel: 'إلغاء',
      completedCount: 'مكتملة',
      remainingCount: 'متبقية',
      emptyTitle: 'كل شيء منظم',
      emptySub: 'لا توجد مهام مطابقة للتصفية الحالية. أضف مهمة بالأعلى أو استخرج بنود العمل من ملف.',
      clearCompleted: 'مسح المكتملة',
      deleteConfirmTitle: 'حذف هذه المهمة؟',
      deleteConfirmBody: 'ستُزال هذه المهمة من مساحة عملك المحلية.',
      confirmDelete: 'حذف',
      priorityAria: 'أولوية المهمة',
      categoryAria: 'تصنيف المهمة',
      emptyCta: 'أضف أول مهمة من الحقل أعلاه',
    },
    workspace: {
      title: 'المساحة الشخصية',
      subtitle: 'ملاحظاتك والعناصر المحفوظة والتفضيلات',
      progressLabel: 'نسبة الإنجاز',
      notesHeading: 'الملاحظات الشخصية',
      newNote: 'ملاحظة جديدة',
      noteTitlePlaceholder: 'عنوان الملاحظة...',
      noteContentPlaceholder: 'دوّن أفكارك أو قرارات الاجتماعات أو المسودات...',
      deleteNote: 'حذف الملاحظة',
      noteCategories: {
        general: 'عام',
        research: 'بحث',
        meeting: 'اجتماع',
        idea: 'فكرة',
      },
      savedItemsHeading: 'العناصر المحفوظة',
      pinnedThreads: 'المحادثات المثبتة',
      savedBriefs: 'ملخصات البحث المحفوظة',
      filesLabel: 'الملفات',
      preferencesHeading: 'التفضيلات',
      languageSetting: 'لغة الواجهة',
      languageDesc: 'تغيير اللغة يُحدّث اتجاه الواجهة تلقائياً بين العربية (RTL) والإنجليزية (LTR).',
      directionLabel: 'الاتجاه النشط: من اليمين إلى اليسار (RTL)',
      exportBackup: 'تصدير نسخة احتياطية (JSON)',
      resetData: 'إعادة تعيين النموذج',
      resetConfirmTitle: 'إعادة تعيين مساحة العمل؟',
      resetConfirmBody: 'سيؤدي ذلك إلى مسح تعديلاتك المحلية واستعادة المحتوى الافتراضي لنموذج ORBIT.',
      resetConfirmAction: 'إعادة التعيين',
      cancel: 'إلغاء',
      emptyNotes: 'لا توجد ملاحظات بعد. أنشئ أول ملاحظة للبدء.',
      openLabel: 'فتح',
      noPinned: 'ثبّت أي محادثة من قسم المساعد لإظهارها هنا.',
      noBriefs: 'احفظ أي ملخص من قسم البحث للرجوع إليه هنا.',
      autosaved: 'محفوظ محلياً',
      openAbout: 'عن ORBIT',
      backupNote: 'تبقى جميع بيانات مساحتك على جهازك. يمكنك تصدير نسخة احتياطية بصيغة JSON في أي وقت.',
      appearanceHeading: 'المظهر',
      appearanceDesc: 'اختر السمة اللونية ووضع الإضاءة. تُطبّق التغييرات فوراً وتُحفظ تلقائياً.',
      modeLabel: 'وضع الإضاءة',
      modeDark: 'داكن',
      modeLight: 'فاتح',
      themeLabel: 'السمة اللونية',
      livePreviewLabel: 'معاينة فورية',
      livePreviewTitle: 'Think Smarter. Work Beyond.',
      livePreviewBody: 'معاينة لتناسق الأسطح والخطوط وعناصر التمييز مع السمة والوضع المختارين.',
      livePreviewAction: 'إجراء رئيسي',
      appearanceSaved: 'محفوظ تلقائياً',
      searchNotesPlaceholder: 'ابحث في الملاحظات...',
      noNotesMatch: 'لا توجد ملاحظات مطابقة للبحث.',
      deleteNoteConfirmTitle: 'حذف هذه الملاحظة؟',
      deleteNoteConfirmBody: 'ستُحذف هذه الملاحظة نهائياً من مساحة عملك المحلية.',
      settingsHeading: 'الإعدادات',
      privacyNote: 'تحليل الملفات يبقى محلياً 100% على جهازك ولا يُرفع إطلاقاً إلى Firebase أو المزامنة السحابية.',
      tabNotesSaved: 'الملاحظات والمحفوظات',
      tabAppearance: 'المظهر',
      tabAccountSettings: 'الحساب والإعدادات',
      noteCategoryAria: 'تصنيف الملاحظة',
      guestProfileName: 'مساحة ضيف محلية',
      guestProfileSub: 'محلي أولاً · محفوظ على هذا الجهاز',
      emptyNotesInspector: 'اختر ملاحظة من القائمة أو أنشئ ملاحظة جديدة لبدء الكتابة.',
    },
    onboarding: {
      title: 'مرحباً بك في ORBIT',
      subtitle: 'دليل سريع للبدء داخل مساحتك الشخصية ثنائية اللغة.',
      dismiss: 'إخفاء',
      startChat: 'ابدأ محادثة',
      startResearch: 'ابدأ بحثاً',
      tryFiles: 'تحليل الملفات',
      learnMore: 'عن ORBIT',
      points: [
        {
          title: 'أربع أدوات مترابطة',
          desc: 'تنقّل بين المساعد والبحث وتحليل الملفات والمهام الذكية دون فقدان سياق عملك.',
        },
        {
          title: 'دعم كامل للعربية والإنجليزية',
          desc: 'بدّل بين العربية (RTL) والإنجليزية (LTR) في أي لحظة من القائمة أو الشريط العلوي.',
        },
        {
          title: 'خصوصية واستمرارية',
          desc: 'تُحفظ بياناتك محلياً في المتصفح، وعند ازدحام حصة الذكاء الاصطناعي يعمل الوضع التجريبي بوضوح.',
        },
      ],
    },
    about: {
      title: 'عن ORBIT',
      subtitle: 'نظرة عامة على المنتج ومبادئ الخصوصية وآلية استمرارية الخدمة.',
      missionHeading: 'مصمم لعمل هادئ ومركز',
      missionBody:
        'يجمع ORBIT بين المساعد الذكي، والبحث المنظم في أربعة أقسام واضحة، والتحليل المحلي الفوري للملفات، وإدارة المهام الذكية ضمن مساحة واحدة مصممة للهاتف أولاً وسطح المكتب دون تعقيد أو تشتيت.',
      capabilitiesHeading: 'الأدوات الأساسية',
      bilingualHeading: 'تجربة أصلية بالعربية (RTL) والإنجليزية (LTR)',
      bilingualBody:
        'تتكيف جميع الصفحات والقوائم والجداول والنماذج والخطوط تلقائياً عند التبديل بين العربية والإنجليزية لتوفير قراءة مريحة وطبيعية في كلا الاتجاهين.',
      privacyHeading: 'خصوصية محلية أولاً',
      privacyBody:
        'تُحفظ المحادثات وملخصات البحث والملاحظات والمهام ونتائج تحليل الملفات محلياً داخل جهازك (مع نسخة احتياطية عبر IndexedDB). جميع طلبات الذكاء الاصطناعي تمر بأمان عبر الخادم دون كشف أي مفاتيح في المتصفح ودون الحاجة لحسابات أو اشتراكات مدفوعة.',
      resilienceHeading: 'ذكاء اصطناعي مباشر مع وضع احتياطي مرن',
      resilienceBody:
        'يعتمد ORBIT على نماذج Gemini المجانية مع استعادة تلقائية للاتصال. عند بلوغ حدود الحصة أو حدوث انقطاع مؤقت، يعرض النظام النتائج التجريبية بوضوح لضمان عدم توقف عملك.',
      quickActionsHeading: 'إجراءات سريعة',
      replayOnboarding: 'إعادة عرض دليل البداية',
      openWorkspace: 'فتح المساحة الشخصية',
      openAssistant: 'فتح المساعد',
      exportBackup: 'تصدير نسخة احتياطية',
      freeNote: 'لا يتطلب اشتراكات مدفوعة أو إنشاء حساب خارجي.',
      footerLink: 'عن ORBIT',
    },
    common: {
      delete: 'حذف',
      close: 'إغلاق',
      today: 'اليوم',
      tomorrow: 'غداً',
      copiedToClipboard: 'تم النسخ إلى الحافظة',
      backupDownloaded: 'تم تصدير النسخة الاحتياطية',
      dataReset: 'تمت استعادة البيانات الافتراضية',
      tasksExtracted: 'تمت إضافة بنود العمل إلى المهام الذكية',
      taskAdded: 'تمت إضافة المهمة بنجاح',
      noteSaved: 'تم الحفظ في الملاحظات الشخصية',
      onboardingReopened: 'تمت إعادة عرض دليل البداية في الرئيسية',
      cancel: 'إلغاء',
    },
  },
};
