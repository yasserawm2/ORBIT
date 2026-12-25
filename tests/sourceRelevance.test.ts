import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDiagnosticsSummary,
  classifyEvidenceAlignedRecency,
  detectResearchDomain,
  enforceFindingEvidenceAlignment,
  parseRequestedDateRange,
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
