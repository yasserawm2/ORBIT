import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeQueryConstraints,
  buildDiagnosticsSummary,
  classifyAiScope,
  classifyEvidenceAlignedRecency,
  classifyPublicationFormat,
  classifyStudyType,
  computeTemporalCoverageNotice,
  detectResearchDomain,
  detectTargetEducationLevel,
  enforceComparisonEvidenceGuard,
  enforceFindingEvidenceAlignment,
  extractSampleAndDesignDetails,
  parseRequestedDateRange,
  queryRequestsGenerativeAi,
  scoreSemanticRelevance,
  type RelevanceCandidate,
} from '../server/sourceRelevance.ts';

function makeCandidate(overrides: Partial<RelevanceCandidate>): RelevanceCandidate {
  return {
    title: overrides.title ?? 'Sample Research Paper',
    snippet: overrides.snippet ?? '',
    publisher: overrides.publisher ?? 'Journal of Economic Perspectives',
    year: overrides.year ?? '2025',
    url: overrides.url ?? 'https://doi.org/10.1257/jep.2025.001',
    sourceType: overrides.sourceType ?? 'peer_reviewed',
    authorityScore: overrides.authorityScore ?? 10,
    isWikipedia: overrides.isWikipedia,
  };
}

test('employment query rejects unrelated classroom education and medical papers while keeping labor evidence', () => {
  const query =
    'Impact of AI on employment, job displacement, labor-market inequality, and emerging careers 2022-2026';
  const dateRange = parseRequestedDateRange(query, 2026);
  const domain = detectResearchDomain(query, 'all');

  assert.equal(domain.primary, 'labor_economy');
  assert.equal(domain.isEmploymentFocus, true);
  assert.equal(domain.isEducationFocus, false);
  assert.equal(dateRange.startYear, 2022);
  assert.equal(dateRange.endYear, 2026);
  assert.equal(dateRange.explicit, true);

  const tokens = ['ai', 'employment', 'job', 'displacement', 'labor', 'market', 'inequality', 'emerging', 'careers'];

  const educationPapers = [
    makeCandidate({
      title: 'AI-Assisted Reading Comprehension in Elementary Classrooms',
      publisher: 'Computers & Education',
      snippet: 'This study evaluates chatbot scaffolding for grade 4 students learning literacy in classrooms.',
    }),
    makeCandidate({
      title: 'Flipped Classroom Competencies for Undergraduate University Students',
      publisher: 'Higher Education Research',
      snippet: 'Student engagement and academic performance improved in flipped teaching environments.',
    }),
    makeCandidate({
      title: 'Generative AI Tutoring in Higher Education: Faculty Perspectives',
      publisher: 'Journal of Educational Technology',
      snippet: 'Surveys of university teachers examining grading workflows, homework, and curriculum design.',
    }),
  ];

  for (const edu of educationPapers) {
    const res = scoreSemanticRelevance(edu, query, 'all', tokens, dateRange);
    assert.equal(res.score, 0, `Expected education paper rejected: ${edu.title}`);
    assert.equal(res.domainMismatch, true, `Expected domainMismatch=true: ${edu.title}`);
  }

  const medicalPaper = makeCandidate({
    title: 'The Use of Artificial Intelligence in Anesthesiology: Attitudes of Physicians',
    publisher: 'Journal of Clinical Anesthesia',
    snippet: 'Clinical survey of surgical patients and hospital anesthesiologists adopting AI diagnostic tools.',
  });
  const medRes = scoreSemanticRelevance(medicalPaper, query, 'all', tokens, dateRange);
  assert.equal(medRes.score, 0);
  assert.equal(medRes.domainMismatch, true);

  const directDisplacement = makeCandidate({
    title: 'AI Exposure, Job Displacement, and Wage Inequality in OECD Labor Markets',
    publisher: 'OECD Employment Outlook',
    year: '2025',
    sourceType: 'institution',
    snippet:
      'Empirical analysis of automation exposure, task substitution, job loss risks, and wage polarization across occupations.',
  });
  const d1 = scoreSemanticRelevance(directDisplacement, query, 'all', tokens, dateRange);
  assert.ok(d1.score > 10);
  assert.equal(d1.tier, 'direct');
  assert.equal(d1.inRequestedRange, true);
  assert.ok(d1.matchedSubtopics.includes('Job displacement & automation'));
  assert.ok(d1.matchedSubtopics.includes('Labor-market inequality & wages'));

  const directEmerging = makeCandidate({
    title: 'Generative AI, Emerging Careers, and Labor Demand Across Industries',
    publisher: 'World Bank (Policy Research Working Paper)',
    year: '2024',
    sourceType: 'institution',
    snippet: 'Tracks job creation, new occupations, and human-AI complementarity in developing and advanced labor markets.',
  });
  const d2 = scoreSemanticRelevance(directEmerging, query, 'all', tokens, dateRange);
  assert.ok(d2.score > 10);
  assert.equal(d2.tier, 'direct');
  assert.ok(d2.matchedSubtopics.includes('Emerging careers & job creation'));

  const supportingBridge = makeCandidate({
    title: 'Bridging the Education-to-Employment Gap: Workforce Reskilling Under Automation',
    publisher: 'International Labour Review',
    year: '2025',
    snippet: 'Evaluates vocational training, upskilling, and employability programs helping displaced workers transition.',
  });
  const sup = scoreSemanticRelevance(supportingBridge, query, 'all', tokens, dateRange);
  assert.ok(sup.score > 0);
  assert.equal(sup.tier, 'supporting');
  assert.equal(sup.domainMismatch, false);

  const olderFoundational = makeCandidate({
    title: 'Skill-Biased Technological Change and Rising Wage Inequality',
    publisher: 'Quarterly Journal of Economics',
    year: '1998',
    snippet: 'Foundational economic analysis of technological change, labor demand, and earnings inequality.',
  });
  const oldRes = scoreSemanticRelevance(olderFoundational, query, 'all', tokens, dateRange);
  assert.ok(oldRes.score > 0);
  assert.equal(oldRes.inRequestedRange, false);
  assert.equal(oldRes.tier, 'contextual');
  assert.equal(
    classifyEvidenceAlignedRecency(olderFoundational.year, dateRange, true),
    'foundational'
  );
  assert.equal(
    classifyEvidenceAlignedRecency(olderFoundational.year, dateRange, false),
    'archive'
  );
});

test('Arabic employment query rejects Arabic classroom-only paper and accepts Arabic labor-market paper as direct', () => {
  const arQuery =
    'أثر الذكاء الاصطناعي على سوق العمل وإزاحة الوظائف وعدم المساواة في الأجور والمهن الناشئة 2022-2026';
  const dateRange = parseRequestedDateRange(arQuery, 2026);
  const domain = detectResearchDomain(arQuery, 'all');

  assert.equal(domain.isEmploymentFocus, true);
  assert.equal(domain.isEducationFocus, false);
  assert.equal(dateRange.label, '2022–2026');

  const arEduPaper = makeCandidate({
    title: 'تطبيقات الذكاء الاصطناعي في تطوير مهارات القراءة والكتابة لدى طلاب المدرسة الابتدائية',
    publisher: 'مجلة التربية والتعليم',
    year: '2025',
    snippet: 'دراسة تجريبية حول استخدام التعلم المقلوب في الفصل الدراسي وتحسين التحصيل الدراسي للطلاب.',
  });
  const eduRes = scoreSemanticRelevance(arEduPaper, arQuery, 'all', [], dateRange);
  assert.equal(eduRes.score, 0);
  assert.equal(eduRes.domainMismatch, true);

  const arLaborPaper = makeCandidate({
    title: 'أثر الذكاء الاصطناعي والأتمتة على سوق العمل وإزاحة الوظائف وفجوة الأجور',
    publisher: 'مجلة الاقتصاد والعمل',
    year: '2025',
    snippet: 'تحليل اقتصادي لتأثير الأتمتة على العمالة وعدم المساواة وظهور مهن ناشئة في سوق العمل.',
  });
  const labRes = scoreSemanticRelevance(arLaborPaper, arQuery, 'all', [], dateRange);
  assert.ok(labRes.score > 10);
  assert.equal(labRes.tier, 'direct');
});

test('parses explicit English and Arabic requested date ranges', () => {
  const r1 = parseRequestedDateRange('AI labor policy between 2020 and 2025', 2026);
  assert.equal(r1.startYear, 2020);
  assert.equal(r1.endYear, 2025);
  assert.equal(r1.label, '2020–2025');

  const r2 = parseRequestedDateRange('سوق العمل بين 2021 و2026', 2026);
  assert.equal(r2.startYear, 2021);
  assert.equal(r2.endYear, 2026);
  assert.equal(r2.label, '2021–2026');

  const r3 = parseRequestedDateRange('automation employment trends since 2023', 2026);
  assert.equal(r3.startYear, 2023);
  assert.equal(r3.endYear, 2026);

  const r4 = parseRequestedDateRange('future of work studies in the last 3 years', 2026);
  assert.equal(r4.startYear, 2023);
  assert.equal(r4.endYear, 2026);
});

test('downgrades contextual-only, uncited, and pre-range findings from Verified finding labels', () => {
  const sources = [
    { sourceType: 'peer_reviewed' as const, evidenceTier: 'direct' as const, recency: 'recent' as const, year: '2025' },
    { sourceType: 'institution' as const, evidenceTier: 'contextual' as const, recency: 'recent' as const, year: '2024' },
    { sourceType: 'peer_reviewed' as const, evidenceTier: 'contextual' as const, recency: 'foundational' as const, year: '1998' },
    { sourceType: 'peer_reviewed' as const, evidenceTier: 'supporting' as const, recency: 'archive' as const, year: '2016' },
  ];

  // Direct recent finding stays Verified finding
  assert.equal(
    enforceFindingEvidenceAlignment('Verified finding [1]: Job exposure is highest in clerical roles.', sources, false),
    'Verified finding [1]: Job exposure is highest in clerical roles.'
  );

  // Contextual-only source cannot support a Verified finding
  assert.equal(
    enforceFindingEvidenceAlignment('Verified finding [2]: Wages rose across all sectors.', sources, false),
    'Contextual background [2]: Wages rose across all sectors.'
  );

  // Older foundational contextual source cannot masquerade as recent verified finding
  assert.equal(
    enforceFindingEvidenceAlignment('Verified finding [3]: Skill bias drove wage gaps.', sources, false),
    'Foundational context [3] (1998): Skill bias drove wage gaps.'
  );

  // Earlier supporting archive source gets relabeled as Earlier study
  assert.equal(
    enforceFindingEvidenceAlignment('Verified finding [4]: Routine tasks declined.', sources, false),
    'Earlier study [4] (2016): Routine tasks declined.'
  );

  // Uncited verified finding downgraded to General analysis
  assert.equal(
    enforceFindingEvidenceAlignment('Verified finding: AI will replace 40% of jobs.', sources, false),
    'General analysis: AI will replace 40% of jobs.'
  );

  // Arabic contextual-only source downgraded to سياق عام
  assert.equal(
    enforceFindingEvidenceAlignment('نتيجة بحثية [2]: تباينت آثار الأتمتة.', sources, true),
    'سياق عام [2]: تباينت آثار الأتمتة.'
  );
});

test('sourceDiagnostics arithmetic reconciles raw discovered, unique, accepted, rejected, and duplicates', () => {
  const summary = buildDiagnosticsSummary({
    discoveredTotal: 20,
    foundTotal: 14,
    acceptedTotal: 7,
    unrelated: 5,
    lowQualityOrWiki: 2,
    duplicate: 4,
    invalidMetadata: 2,
  });

  assert.equal(summary.rawAccountedMatches, true); // 20 === 14 + 4 + 2
  assert.equal(summary.uniqueAccountedMatches, true); // 14 === 7 + (5 + 2)
  assert.equal(summary.uniqueRejectedTotal, 7);
});

test('higher-education query classifies K-12 studies as contextual (retained, never direct) while keeping university studies direct', () => {
  const query = 'Impact of generative AI on university students learning outcomes in higher education 2022-2026';
  const dateRange = parseRequestedDateRange(query, 2026);
  const domain = detectResearchDomain(query, 'academic');

  assert.equal(domain.primary, 'education');
  assert.equal(domain.isEducationFocus, true);
  assert.equal(domain.targetEducationLevel, 'higher_education');

  const tokens = ['generative', 'ai', 'university', 'students', 'learning', 'outcomes', 'higher', 'education'];

  const universityStudy = makeCandidate({
    title: 'Generative AI Tutoring and Learning Outcomes Among Undergraduate University Students',
    publisher: 'Computers & Education',
    year: '2025',
    snippet: 'A quasi-experimental pretest-posttest study with a control group (n = 140) evaluating adaptive AI tutoring in undergraduate courses.',
    educationLevels: ['Higher Education'],
  });
  const uRes = scoreSemanticRelevance(universityStudy, query, 'academic', tokens, dateRange);
  assert.ok(uRes.score > 0);
  assert.equal(uRes.tier, 'direct');
  assert.equal(uRes.sourceEducationLevel, 'higher_education');
  assert.equal(uRes.populationMatch, 'exact');
  assert.equal(uRes.studyType, 'empirical');

  const elementaryStudy = makeCandidate({
    title: 'Generative AI Learning Tools in Elementary School Classrooms',
    publisher: 'Primary Education Journal',
    year: '2025',
    snippet: 'Evaluates AI reading assistants with grade 4 primary school pupils.',
    educationLevels: ['Elementary Education'],
  });
  const kRes = scoreSemanticRelevance(elementaryStudy, query, 'academic', tokens, dateRange);
  assert.ok(kRes.score > 0, 'Useful K-12 study should be preserved as contextual, not silently deleted');
  assert.equal(kRes.tier, 'contextual');
  assert.equal(kRes.populationMatch, 'adjacent_k12');
  assert.equal(kRes.sourceEducationLevel, 'k12');

  const arQuery = 'أثر الذكاء الاصطناعي في التعليم الجامعي على تحصيل طلاب الجامعات';
  assert.equal(detectTargetEducationLevel(arQuery), 'higher_education');
  const arSecondaryPaper = makeCandidate({
    title: 'توظيف الذكاء الاصطناعي في التعليم الثانوي وأثره على التلاميذ',
    publisher: 'مجلة التربية',
    year: '2025',
    snippet: 'دراسة حول تطبيقات الذكاء الاصطناعي في المدرسة الثانوية.',
  });
  const arKRes = scoreSemanticRelevance(arSecondaryPaper, arQuery, 'academic', ['الذكاء', 'الاصطناعي', 'التعليم', 'الجامعي'], dateRange);
  assert.ok(arKRes.score > 0);
  assert.equal(arKRes.tier, 'contextual');
  assert.equal(arKRes.populationMatch, 'adjacent_k12');

  const arUnspecifiedPaper = makeCandidate({
    title: 'تطبيقات الذكاء الاصطناعي في تطوير العملية التعليمية',
    publisher: 'مجلة تكنولوجيا التعليم',
    year: '2025',
    snippet: 'يتناول البحث استخدامات الذكاء الاصطناعي في التعليم بشكل عام دون تحديد المرحلة.',
  });
  const arUnkRes = scoreSemanticRelevance(arUnspecifiedPaper, arQuery, 'academic', ['الذكاء', 'الاصطناعي', 'التعليم', 'الجامعي'], dateRange);
  assert.ok(arUnkRes.score > 0);
  assert.notEqual(arUnkRes.tier, 'direct', 'Unspecified population must not be promoted to direct for university query');
  assert.equal(arUnkRes.populationMatch, 'not_specified');
});

test('classifyStudyType strictly separates methodologies and returns unknown when ambiguous', () => {
  assert.equal(
    classifyStudyType({
      title: 'Effects of AI Tutors: A Randomized Controlled Trial',
      snippet: 'Undergraduate participants completed a pretest-posttest evaluation with a control group (n = 180, p < 0.01).',
    }).studyType,
    'empirical'
  );

  assert.equal(
    classifyStudyType({
      title: 'Faculty Perspectives on ChatGPT: A Qualitative Study',
      snippet: 'We conducted semi-structured interviews and thematic analysis across 22 lecturers.',
    }).studyType,
    'descriptive_qualitative'
  );

  assert.equal(
    classifyStudyType({
      title: 'AI in Higher Education: A Systematic Review and Meta-Analysis',
      snippet: 'Following PRISMA guidelines, 48 peer-reviewed papers were synthesized.',
    }).studyType,
    'literature_review'
  );

  assert.equal(
    classifyStudyType({
      title: 'A Conceptual Framework for Responsible Generative AI Integration',
      snippet: 'This position paper presents a proposed architecture for institutional governance.',
    }).studyType,
    'theoretical_framework'
  );

  // Generic words MUST return unknown — never guess!
  assert.equal(
    classifyStudyType({
      title: 'Analysis of AI Impact and Research Trends in Universities',
      snippet: 'This study discusses the role and effect of artificial intelligence in modern education.',
    }).studyType,
    'unknown'
  );
  assert.equal(
    classifyStudyType({
      title: 'دراسة حول أثر الذكاء الاصطناعي وتحليل تحدياته في الجامعات',
      snippet: 'يتناول هذا البحث دور الذكاء الاصطناعي وتأثيره العام على التعليم.',
    }).studyType,
    'unknown'
  );
});

test('enforceFindingEvidenceAlignment blocks theoretical-as-empirical and overgeneralization claims', () => {
  const sources = [
    {
      sourceType: 'peer_reviewed' as const,
      evidenceTier: 'direct' as const,
      recency: 'recent' as const,
      year: '2025',
      studyType: 'theoretical_framework' as const,
    },
    {
      sourceType: 'peer_reviewed' as const,
      evidenceTier: 'direct' as const,
      recency: 'recent' as const,
      year: '2025',
      studyType: 'empirical' as const,
    },
  ];

  assert.equal(
    enforceFindingEvidenceAlignment('Verified finding [1]: Adaptive tutoring improves retention.', sources, false),
    'Theoretical framework [1]: Adaptive tutoring improves retention.'
  );
  assert.equal(
    enforceFindingEvidenceAlignment('نتيجة بحثية [1]: الإطار المقترح يحسّن الفهم.', sources, true),
    'إطار نظري / مقترح [1]: الإطار المقترح يحسّن الفهم.'
  );

  assert.equal(
    enforceFindingEvidenceAlignment('Verified finding [2]: AI improves grades at all universities.', sources, false),
    'Scoped finding [2] (do not generalize beyond study context): AI improves grades at all universities.'
  );
  assert.equal(
    enforceFindingEvidenceAlignment('نتيجة بحثية [2]: يرفع الذكاء الاصطناعي تحصيل جميع الطلاب.', sources, true),
    'نتيجة محدودة النطاق [2] (لا تُعمَّم على جميع المؤسسات): يرفع الذكاء الاصطناعي تحصيل جميع الطلاب.'
  );
});

test('general university query has no strict constraints and keeps university AI study direct', () => {
  const query = 'أثر الذكاء الاصطناعي في التعليم الجامعي على تحصيل طلاب الجامعات 2022-2026';
  const profile = analyzeQueryConstraints(query, 'academic');
  assert.equal(profile.hasStrictConstraints, false);
  assert.equal(profile.targetAudience, 'higher_education');
  assert.equal(profile.disciplines.length, 0);
  assert.equal(profile.geographies.length, 0);
  assert.equal(profile.technicalMethodConstraints.length, 0);

  const study = makeCandidate({
    title: 'Evaluating Generative AI Tutoring Among Undergraduate University Students',
    publisher: 'Computers & Education',
    year: '2025',
    snippet: 'A quasi-experimental evaluation of AI tutoring on learning outcomes in university courses.',
  });
  const res = scoreSemanticRelevance(
    study,
    query,
    'academic',
    ['artificial', 'intelligence', 'higher', 'education', 'university', 'students'],
    parseRequestedDateRange(query, 2026)
  );
  assert.equal(res.tier, 'direct');
  assert.equal(res.constraintEval?.matchType, 'exact_general');
  assert.equal(res.constraintEval?.allRequiredConstraintsMatched, true);
});

test('specialized university query promotes exact discipline/method matches to direct and downgrades generic studies', () => {
  const query = 'AI tutoring using virtual reality in undergraduate engineering education 2022-2026';
  const profile = analyzeQueryConstraints(query, 'academic');
  assert.equal(profile.hasStrictConstraints, true);
  assert.deepEqual(profile.disciplines.map((d) => d.id), ['engineering']);
  assert.deepEqual(profile.technicalMethodConstraints.map((t) => t.id), ['vr_ar_metaverse']);
  assert.equal(profile.targetAudience, 'higher_education');

  const tokens = ['ai', 'tutoring', 'virtual', 'reality', 'engineering', 'undergraduate', 'education'];
  const dateRange = parseRequestedDateRange(query, 2026);

  const exactMatch = makeCandidate({
    title: 'AI Tutoring in Virtual Reality for Undergraduate Engineering Students',
    publisher: 'Journal of Engineering Education',
    year: '2025',
    snippet: 'Evaluates an AI-assisted virtual reality lab with 120 undergraduate engineering students.',
  });
  const partialMatch = makeCandidate({
    title: 'Generative AI Tutors in Undergraduate Engineering Courses',
    publisher: 'Engineering Education Review',
    year: '2025',
    snippet: 'Examines AI homework assistants with university engineering cohorts.',
  });
  const genericHigherEd = makeCandidate({
    title: 'AI Adoption Among University Students: A Survey',
    publisher: 'Higher Education Quarterly',
    year: '2025',
    snippet: 'Surveys university students on their general attitudes toward generative AI tools.',
  });

  const exactRes = scoreSemanticRelevance(exactMatch, query, 'academic', tokens, dateRange);
  const partialRes = scoreSemanticRelevance(partialMatch, query, 'academic', tokens, dateRange);
  const genericRes = scoreSemanticRelevance(genericHigherEd, query, 'academic', tokens, dateRange);

  assert.equal(exactRes.tier, 'direct');
  assert.equal(exactRes.constraintEval?.matchType, 'exact_constrained');
  assert.equal(partialRes.tier, 'supporting');
  assert.equal(partialRes.constraintEval?.matchType, 'broad_topic_only');
  assert.ok(partialRes.constraintEval?.missingIds.includes('vr_ar_metaverse'));
  assert.equal(genericRes.tier, 'contextual', 'Generic higher-ed AI study must be retained as contextual, never direct');
  assert.ok(genericRes.score > 0);
  assert.equal(genericRes.constraintEval?.matchType, 'contextual_only');
});

test('discipline plus geography query requires both constraints for direct classification', () => {
  const query = 'استخدام الذكاء الاصطناعي في تعليم الطب في الجامعات السعودية 2022-2026';
  const profile = analyzeQueryConstraints(query, 'academic');
  assert.equal(profile.hasStrictConstraints, true);
  assert.equal(profile.targetAudience, 'higher_education');
  assert.deepEqual(profile.disciplines.map((d) => d.id), ['medicine']);
  assert.deepEqual(profile.geographies.map((g) => g.id), ['saudi_arabia']);

  const tokens = ['artificial', 'intelligence', 'medical', 'education', 'saudi', 'arabia', 'university'];
  const dateRange = parseRequestedDateRange(query, 2026);

  const exactPaper = makeCandidate({
    title: 'Artificial Intelligence in Medical Education at Saudi Arabian Universities',
    publisher: 'BMC Medical Education',
    year: '2025',
    snippet: 'Evaluates AI diagnostic training tools with medical students in Saudi Arabia.',
  });
  const medicineOnlyPaper = makeCandidate({
    title: 'Artificial Intelligence Tools in Medical Education: A Multicenter Study',
    publisher: 'Academic Medicine',
    year: '2025',
    snippet: 'Explores AI tutoring for medical students across European hospitals.',
  });
  const saudiOnlyPaper = makeCandidate({
    title: 'Generative AI Acceptance Among University Students in Saudi Arabia',
    publisher: 'Education and Information Technologies',
    year: '2025',
    snippet: 'Surveys undergraduate students in Saudi universities regarding ChatGPT adoption.',
  });
  const genericPaper = makeCandidate({
    title: 'Generative AI in Higher Education Classrooms in China',
    publisher: 'Computers & Education',
    year: '2025',
    snippet: 'Examines general university student outcomes with AI assistants.',
  });

  const exactRes = scoreSemanticRelevance(exactPaper, query, 'academic', tokens, dateRange);
  const medRes = scoreSemanticRelevance(medicineOnlyPaper, query, 'academic', tokens, dateRange);
  const saudiRes = scoreSemanticRelevance(saudiOnlyPaper, query, 'academic', tokens, dateRange);
  const genRes = scoreSemanticRelevance(genericPaper, query, 'academic', tokens, dateRange);

  assert.equal(exactRes.tier, 'direct');
  assert.equal(exactRes.constraintEval?.allRequiredConstraintsMatched, true);
  assert.equal(medRes.tier, 'supporting');
  assert.equal(medRes.constraintEval?.matchType, 'broad_topic_only');
  assert.equal(saudiRes.tier, 'supporting');
  assert.equal(saudiRes.constraintEval?.matchType, 'broad_topic_only');
  assert.equal(genRes.tier, 'contextual');
  assert.ok(genRes.score > 0);
});

test('multi-constraint query with no direct studies (quantum AI + philosophy + Andorra) preserves general studies without labeling them direct', () => {
  const query = 'الذكاء الاصطناعي الكمي في تعليم الفلسفة بأندورا';
  const profile = analyzeQueryConstraints(query, 'academic');
  assert.equal(profile.hasStrictConstraints, true);
  assert.deepEqual(profile.disciplines.map((d) => d.id), ['philosophy']);
  assert.deepEqual(profile.geographies.map((g) => g.id), ['andorra']);
  assert.deepEqual(profile.technicalMethodConstraints.map((t) => t.id), ['quantum']);

  const tokens = ['quantum', 'artificial', 'intelligence', 'philosophy', 'andorra', 'education', 'university'];
  const dateRange = parseRequestedDateRange(query, 2026);

  const generalHigherEdStudies = [
    makeCandidate({
      title: 'Evaluating the use of AI in the design of learning situations by university students',
      publisher: 'Frontiers in Psychology',
      year: '2025',
      snippet: 'Studies 238 undergraduate students using AI tools for learning design.',
    }),
    makeCandidate({
      title: 'Is Artificial Intelligence Use Related to Self-Control among University Students?',
      publisher: 'Education and Information Technologies',
      year: '2025',
      snippet: 'Examines general university AI adoption and self-control in education.',
    }),
  ];

  const results = generalHigherEdStudies.map((s) =>
    scoreSemanticRelevance(s, query, 'academic', tokens, dateRange)
  );

  for (const r of results) {
    assert.ok(r.score > 0, 'Useful broader university studies must be retained, not deleted');
    assert.notEqual(r.tier, 'direct', 'General higher-ed AI studies must NEVER be classified as direct');
    assert.equal(r.tier, 'contextual');
    assert.equal(r.constraintEval?.allRequiredConstraintsMatched, false);
    assert.equal(r.constraintEval?.missingIds.length, 3);
  }

  // Verify partial match (philosophy only) becomes supporting, NOT direct
  const philosophyAiStudy = makeCandidate({
    title: 'Teaching Philosophy with Generative AI in Higher Education',
    publisher: 'Teaching Philosophy',
    year: '2025',
    snippet: 'Discusses undergraduate philosophy seminars using AI assistants.',
  });
  const philRes = scoreSemanticRelevance(philosophyAiStudy, query, 'academic', tokens, dateRange);
  assert.equal(philRes.tier, 'supporting');
  assert.equal(philRes.constraintEval?.matchedRequiredCount, 1);
  assert.equal(philRes.constraintEval?.allRequiredConstraintsMatched, false);

  // Zero exact constrained direct matches => academicEvidenceSufficient must be false
  const exactConstrainedDirectCount = [...results, philRes].filter(
    (r) => r.tier === 'direct' && r.constraintEval?.matchType === 'exact_constrained'
  ).length;
  assert.equal(exactConstrainedDirectCount, 0);
});

test('extractSampleAndDesignDetails separates initial vs final sample and preserves exact case count (18 vs 19)', () => {
  const withExclusion = extractSampleAndDesignDetails(
    'This cross-sectional study initially recruited 1,761 undergraduate students. After excluding 74 invalid responses, the final sample of 1,687 students was analyzed.'
  );
  assert.equal(withExclusion.initialSample, 1761);
  assert.equal(withExclusion.finalSample, 1687);
  assert.equal(withExclusion.excludedCount, 74);
  assert.equal(withExclusion.designLabel, 'Cross-sectional');
  assert.ok(withExclusion.summaryAr?.includes('1,761'));
  assert.ok(withExclusion.summaryAr?.includes('1,687'));

  const spaceThousandsOnly = extractSampleAndDesignDetails(
    'This was a cross-sectional study including 1 761 undergraduate students enrolled in education and psychology.'
  );
  assert.equal(spaceThousandsOnly.initialSample, 1761);
  assert.equal(spaceThousandsOnly.finalSample, undefined);
  assert.ok(spaceThousandsOnly.summaryAr?.includes('لا يوضح الملخص'));

  const caseStudy = extractSampleAndDesignDetails(
    'This study applied the UNESCO framework to analyze 18 excellent cases of AI in higher education.'
  );
  assert.equal(caseStudy.caseCount, 18);
  assert.equal(caseStudy.designLabel, 'Case study / Case analysis');
  assert.ok(caseStudy.summaryEn?.includes('18'));

  // Refined methodology classification for descriptive-analytical & case analysis
  assert.equal(
    classifyStudyType({
      title: 'A Vision for AI in Higher Education',
      snippet: 'Data were collected using a descriptive-analytical approach. A questionnaire was used.',
    }).studyType,
    'descriptive_qualitative'
  );
  assert.equal(
    classifyStudyType({
      title: 'Research on Excellent Cases of AI + Higher Education',
      snippet: 'Analyzes 18 excellent cases announced by the Ministry of Education.',
    }).studyType,
    'descriptive_qualitative'
  );
});

test('distinguishes general AI from Generative AI and prevents general AI from being direct evidence for GenAI queries', () => {
  const genAiQuery = 'Impact of Generative AI (ChatGPT) on university students writing skills 2022-2026';
  assert.equal(queryRequestsGenerativeAi(genAiQuery), true);
  assert.equal(queryRequestsGenerativeAi('أثر الذكاء الاصطناعي في التعليم الجامعي'), false);
  assert.equal(queryRequestsGenerativeAi('أثر الذكاء الاصطناعي التوليدي في التعليم الجامعي'), true);

  const profile = analyzeQueryConstraints(genAiQuery, 'academic');
  assert.equal(profile.aiScopeRequired, 'generative_ai');

  const generalAiPaper = makeCandidate({
    title: 'Artificial Intelligence Adoption Among University Students',
    publisher: 'Education and Information Technologies',
    year: '2025',
    snippet: 'Examines general AI tools, self-control, and self-efficacy in undergraduate education.',
  });
  const genAiPaper = makeCandidate({
    title: 'Generative AI and ChatGPT Use Among University Students',
    publisher: 'Computers & Education',
    year: '2025',
    snippet: 'Evaluates large language models and generative AI feedback in university writing courses.',
  });

  assert.equal(classifyAiScope(generalAiPaper), 'general_ai');
  assert.equal(classifyAiScope(genAiPaper), 'generative_ai');

  const tokens = ['generative', 'ai', 'chatgpt', 'university', 'students'];
  const dateRange = parseRequestedDateRange(genAiQuery, 2026);
  const genRes = scoreSemanticRelevance(generalAiPaper, genAiQuery, 'academic', tokens, dateRange);
  const specificRes = scoreSemanticRelevance(genAiPaper, genAiQuery, 'academic', tokens, dateRange);

  assert.equal(genRes.aiScope, 'general_ai');
  assert.notEqual(genRes.tier, 'direct', 'General AI paper must not be labeled direct for a Generative AI query');
  assert.equal(genRes.tier, 'supporting');
  assert.equal(specificRes.aiScope, 'generative_ai');
  assert.equal(specificRes.tier, 'direct');
});

test('academic books and edited volumes are never classified as empirical studies or direct field evidence', () => {
  const editedBook = makeCandidate({
    title: 'Emancipatory Education without Boundaries in the Age of Artificial Intelligence',
    publisher: 'Palgrave Macmillan',
    year: '2025',
    url: 'https://eric.ed.gov/?id=ED678210',
    doi: '10.1007/978-3-031-97999-6',
    isbn: ['978-3-031-97998-9'],
    providerRawType: 'books collected works - general edited-book',
    snippet: 'This edited book explores empirical evidence and strategies for AI in higher education.',
  });

  const format = classifyPublicationFormat(editedBook);
  assert.equal(format, 'edited_book');

  const studyType = classifyStudyType(editedBook);
  assert.notEqual(studyType.studyType, 'empirical');
  assert.equal(studyType.studyType, 'theoretical_framework');

  const query = 'Impact of AI in higher education 2022-2026';
  const rel = scoreSemanticRelevance(
    editedBook,
    query,
    'academic',
    ['ai', 'higher', 'education'],
    parseRequestedDateRange(query, 2026)
  );
  assert.notEqual(rel.tier, 'direct');
  assert.equal(rel.publicationFormat, 'edited_book');

  const aligned = enforceFindingEvidenceAlignment(
    'نتيجة بحثية [1]: يستعرض الكتاب استراتيجيات استخدام الذكاء الاصطناعي في التعليم العالي.',
    [{ sourceType: 'peer_reviewed', evidenceTier: 'supporting', year: '2025', publicationFormat: 'edited_book' }],
    true
  );
  assert.equal(
    aligned,
    'كتاب أكاديمي / فصل مرجعي [1]: يستعرض الكتاب استراتيجيات استخدام الذكاء الاصطناعي في التعليم العالي.'
  );
});

test('enforceComparisonEvidenceGuard neutralizes preferential wording without direct comparative evidence', () => {
  const nonComparativeSources = [
    {
      sourceType: 'peer_reviewed' as const,
      evidenceTier: 'direct' as const,
      year: '2025',
      studyType: 'descriptive_qualitative' as const,
      title: 'University student perceptions of AI',
      snippet: 'Survey of student attitudes toward AI tools.',
    },
  ];
  const rows = [
    {
      dimension: 'التفاعل والتخصيص',
      primaryOption: 'الذكاء الاصطناعي هو الأنسب للتخصيص',
      alternativeOption: 'التدريس التقليدي',
      note: 'الأفضل لتحسين الفهم.',
    },
  ];
  const guarded = enforceComparisonEvidenceGuard(rows, nonComparativeSources, true);
  assert.equal(guarded.sufficient, false);
  assert.ok(guarded.warning);
  assert.equal(guarded.rows[0].primaryOption.includes('الأنسب'), false);
  assert.equal(guarded.rows[0].note.includes('الأفضل'), false);

  const comparativeSources = [
    {
      sourceType: 'peer_reviewed' as const,
      evidenceTier: 'direct' as const,
      year: '2025',
      studyType: 'empirical' as const,
      title: 'AI Tutoring Compared to Traditional Instruction',
      snippet: 'Pretest-posttest study with a control group comparing AI versus traditional resources.',
    },
    {
      sourceType: 'peer_reviewed' as const,
      evidenceTier: 'direct' as const,
      year: '2024',
      studyType: 'literature_review' as const,
      title: 'Meta-analysis of Intelligent Tutoring vs Traditional Classroom',
      snippet: 'Synthesizes 40 studies comparing AI tutoring against traditional teaching.',
    },
  ];
  const allowed = enforceComparisonEvidenceGuard(rows, comparativeSources, true);
  assert.equal(allowed.sufficient, true);
  assert.equal(allowed.warning, undefined);
  assert.equal(allowed.rows[0].primaryOption, rows[0].primaryOption);
});

test('computeTemporalCoverageNotice warns when sources do not span the requested date range', () => {
  const range = parseRequestedDateRange('AI in higher education 2022-2026', 2026);
  const onlyRecent = [
    { sourceType: 'peer_reviewed' as const, evidenceTier: 'direct' as const, year: '2025' },
    { sourceType: 'peer_reviewed' as const, evidenceTier: 'direct' as const, year: '2026' },
  ];
  const noticeAr = computeTemporalCoverageNotice(onlyRecent, range, true);
  assert.ok(noticeAr);
  assert.ok(noticeAr?.includes('2025–2026'));
  assert.ok(noticeAr?.includes('2022–2026'));

  const fullSpan = [
    { sourceType: 'peer_reviewed' as const, evidenceTier: 'direct' as const, year: '2022' },
    { sourceType: 'peer_reviewed' as const, evidenceTier: 'direct' as const, year: '2025' },
    { sourceType: 'peer_reviewed' as const, evidenceTier: 'direct' as const, year: '2026' },
  ];
  assert.equal(computeTemporalCoverageNotice(fullSpan, range, true), undefined);
});

