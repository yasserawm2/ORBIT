import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeTitleSimilarity,
  deduplicateAndReconcileSources,
  detectMissingMetadataFields,
  isGenericPublisherName,
  isPublicHttpUrl,
  isStrictDoiRecoveryMatch,
  normalizeArticleUrl,
  normalizeDoi,
  remapInlineCitations,
  resolvePrimarySourceUrl,
  stripHtmlTags,
  validateCitationConsistency,
  verifyDoiMetadataMatch,
  verifySourceRecord,
  type ValidatableSource,
} from '../server/sourceValidation.ts';

function makeSource(overrides: Partial<ValidatableSource>): ValidatableSource {
  return {
    id: overrides.id ?? 'src-1',
    title: overrides.title ?? 'AI-Assisted Learning in Higher Education',
    publisher: overrides.publisher ?? 'Journal of Educational Technology',
    year: overrides.year ?? '2025',
    url: overrides.url ?? 'https://doi.org/10.1007/s44217-025-00981-x',
    snippet: overrides.snippet ?? 'An empirical evaluation of adaptive AI scaffolding in classrooms.',
    authors: overrides.authors ?? ['Alice Smith', 'Bob Jones'],
    doi: overrides.doi,
    sourceType: overrides.sourceType ?? 'peer_reviewed',
    verified: overrides.verified ?? true,
    authorityScore: overrides.authorityScore ?? 10,
    providers: overrides.providers ?? ['DOAJ'],
  };
}

test('deduplicates duplicate DOI records across different URL formats and providers', () => {
  const a = makeSource({
    id: 'a',
    doi: 'http://dx.doi.org/10.1007/S44217-025-00981-X',
    url: 'http://dx.doi.org/10.1007/S44217-025-00981-X',
    providers: ['ERIC'],
    snippet: '',
  });
  const b = makeSource({
    id: 'b',
    doi: 'https://doi.org/10.1007/s44217-025-00981-x.',
    url: 'https://link.springer.com/article/10.1007/s44217-025-00981-x?utm_source=feed',
    providers: ['OpenAlex'],
    snippet: 'Full peer-reviewed abstract describing randomized classroom findings.',
  });

  const { unique, stats } = deduplicateAndReconcileSources([a, b]);
  assert.equal(stats.rawCount, 2);
  assert.equal(stats.uniqueCount, 1);
  assert.equal(stats.duplicateCount, 1);
  assert.equal(stats.invalidCount, 0);
  assert.deepEqual(unique[0].providers, ['ERIC', 'OpenAlex']);
  assert.equal(unique[0].url.toLowerCase(), 'https://doi.org/10.1007/s44217-025-00981-x');
  assert.equal(unique[0].uncertainFields, undefined);
});

test('deduplicates by normalized article URL and by EN/AR title similarity', () => {
  const urlA = makeSource({
    id: 'u1',
    doi: undefined,
    url: 'https://www.eric.ed.gov/?id=EJ1465754&utm_source=newsletter#top',
    title: 'Flipped Classroom Competencies',
  });
  const urlB = makeSource({
    id: 'u2',
    doi: undefined,
    url: 'https://eric.ed.gov/?id=EJ1465754',
    title: 'Flipped Classroom Competencies',
  });

  const arTitleA = makeSource({
    id: 't1',
    doi: undefined,
    url: 'https://journal-a.example.org/paper/1',
    title: 'الذكاء الاصطناعي في التعليم العالي: دراسة تطبيقية',
  });
  const arTitleB = makeSource({
    id: 't2',
    doi: undefined,
    url: 'https://journal-b.example.org/article/99',
    title: 'الذكاء الاصطناعي في التعليم العالي — دراسة تطبيقيه',
  });

  // Note: example.org is rejected as non-public; use realistic public academic domains for title test
  arTitleA.url = 'https://journals.ekb.eg/article_101.html';
  arTitleB.url = 'https://doaj.org/article/abc123';

  assert.equal(
    normalizeArticleUrl(urlA.url),
    normalizeArticleUrl(urlB.url)
  );
  assert.ok(computeTitleSimilarity(arTitleA.title, arTitleB.title) >= 0.86);

  const { unique, stats } = deduplicateAndReconcileSources([urlA, urlB, arTitleA, arTitleB]);
  assert.equal(stats.rawCount, 4);
  assert.equal(stats.uniqueCount, 2);
  assert.equal(stats.duplicateCount, 2);
  assert.equal(unique.length, 2);
});

test('flags conflicting author, year, and journal metadata instead of silently discarding disagreement', () => {
  const provider1 = makeSource({
    id: 'p1',
    doi: '10.1080/10872981.2026.2670047',
    authors: ['Qi Wang', 'Cong Hu'],
    year: '2026',
    publisher: 'Medical Education Online',
    providers: ['DOAJ'],
  });
  const provider2 = makeSource({
    id: 'p2',
    doi: '10.1080/10872981.2026.2670047',
    authors: ['Maria Garcia', 'David Chen'],
    year: '2025',
    publisher: 'Journal of Clinical Pedagogy',
    providers: ['OpenAlex'],
  });

  const { unique, stats } = deduplicateAndReconcileSources([provider1, provider2]);
  assert.equal(stats.uniqueCount, 1);
  assert.equal(stats.duplicateCount, 1);
  assert.ok(unique[0].uncertainFields?.includes('authors'));
  assert.ok(unique[0].uncertainFields?.includes('year'));
  assert.ok(unique[0].uncertainFields?.includes('publisher'));
});

test('matches abbreviated and full author names without false conflict', () => {
  const a = makeSource({
    id: 'auth1',
    doi: '10.23971/altarib.v14i1.11513',
    authors: ['A. Smith', 'B. Jones'],
  });
  const b = makeSource({
    id: 'auth2',
    doi: '10.23971/altarib.v14i1.11513',
    authors: ['Alice Smith', 'Bob Jones'],
  });

  const { unique } = deduplicateAndReconcileSources([a, b]);
  assert.equal(unique[0].uncertainFields, undefined);
});

test('rejects localhost, 127.0.0.1, private IPs, credentials, and non-public URLs', () => {
  const badUrls = [
    'http://localhost:3000/paper',
    'https://localhost/article',
    'http://127.0.0.1:8080/study.pdf',
    'http://127.10.20.30/paper',
    'http://10.0.0.5/internal/doc',
    'http://172.16.0.1/report',
    'http://192.168.1.100/paper',
    'http://169.254.169.254/latest/meta-data',
    'http://0.0.0.0/paper',
    'http://[::1]:3000/paper',
    'http://[fd00::1]/paper',
    'http://[fe80::1]/paper',
    'http://[::ffff:127.0.0.1]/paper',
    'https://intranet/research',
    'https://paper.local/study',
    'https://docs.internal/report',
    'https://user:pass@publisher.org/article',
    'javascript:alert(1)',
    'ftp://publisher.org/file.pdf',
    'https://journal.example/paper',
  ];

  for (const url of badUrls) {
    assert.equal(isPublicHttpUrl(url), false, `Expected rejected URL: ${url}`);
  }

  const goodUrls = [
    'https://doi.org/10.1007/s44217-025-00981-x',
    'https://eric.ed.gov/?id=EJ1465754',
    'https://doaj.org/article/12345',
    'https://www.nature.com/articles/s41586-024-00001-1',
  ];
  for (const url of goodUrls) {
    assert.equal(isPublicHttpUrl(url), true, `Expected valid public URL: ${url}`);
  }
});

test('rejects invalid DOI links and malformed DOI metadata', () => {
  const invalidDois = [
    'not-a-doi',
    'https://doi.org/',
    'https://doi.org/invalid',
    'https://dx.doi.org/12345/abc',
    'doi:10.12/too-short',
  ];
  for (const doi of invalidDois) {
    assert.equal(normalizeDoi(doi), undefined, `Expected invalid DOI: ${doi}`);
    assert.equal(
      verifySourceRecord(makeSource({ doi: undefined, url: doi.startsWith('http') ? doi : `https://doi.org/${doi}` })),
      false,
      `Expected rejected source for invalid DOI: ${doi}`
    );
  }

  const { unique, stats } = deduplicateAndReconcileSources([
    makeSource({ id: 'bad1', doi: undefined, url: 'http://localhost:3000/fake-paper' }),
    makeSource({ id: 'bad2', doi: undefined, url: 'https://doi.org/invalid-link' }),
    makeSource({ id: 'ok1', doi: '10.1002/trtr.2296', url: 'http://dx.doi.org/10.1002/trtr.2296' }),
  ]);
  assert.equal(stats.rawCount, 3);
  assert.equal(stats.uniqueCount, 1);
  assert.equal(stats.invalidCount, 2);
  assert.equal(unique[0].url, 'https://doi.org/10.1002/trtr.2296');
});

test('remaps inline citations 1-to-1 and rejects dangling or duplicate indices', () => {
  // Original refs: [1] kept -> 1, [2] dropped, [3] kept -> 2, [4] dropped
  const indexMap = new Map<number, number>([
    [1, 1],
    [3, 2],
  ]);

  const summary = remapInlineCitations('Recent work [1, 2] and [3, 3, 9] highlights trade-offs [4].', indexMap);
  assert.equal(summary, 'Recent work [1] and [2] highlights trade-offs.');

  const validCheck = validateCitationConsistency([summary], 2);
  assert.equal(validCheck.valid, true);
  assert.deepEqual(validCheck.citedIndices, [1, 2]);
  assert.deepEqual(validCheck.invalidIndices, []);

  const invalidCheck = validateCitationConsistency(['Unsupported claim [1, 3].'], 2);
  assert.equal(invalidCheck.valid, false);
  assert.deepEqual(invalidCheck.invalidIndices, [3]);
});

test('preserves originalUrl alongside doiUrl and prefers non-API landing page', () => {
  const fromPublisher = makeSource({
    id: 'orig1',
    doi: '10.1007/s44217-025-00981-x',
    url: 'https://link.springer.com/article/10.1007/s44217-025-00981-x',
    providers: ['DOAJ'],
  });
  const fromDoiOnly = makeSource({
    id: 'orig2',
    doi: '10.1007/s44217-025-00981-x',
    url: 'https://doi.org/10.1007/s44217-025-00981-x',
    providers: ['OpenAlex'],
  });

  const { unique, stats } = deduplicateAndReconcileSources([fromDoiOnly, fromPublisher]);
  assert.equal(stats.uniqueCount, 1);
  assert.equal(unique[0].doiUrl, 'https://doi.org/10.1007/s44217-025-00981-x');
  assert.equal(unique[0].originalUrl, 'https://link.springer.com/article/10.1007/s44217-025-00981-x');
  assert.equal(
    resolvePrimarySourceUrl(unique[0]),
    'https://link.springer.com/article/10.1007/s44217-025-00981-x'
  );
  assert.equal(
    resolvePrimarySourceUrl({ url: 'https://openalex.org/W12345678', doi: '10.1007/s44217-025-00981-x' }),
    'https://doi.org/10.1007/s44217-025-00981-x'
  );
});

test('detects missing metadata fields and generic publisher names', () => {
  const incomplete = makeSource({
    authors: [],
    publisher: 'OpenAlex',
    year: 'N/A',
    doi: undefined,
    sourceType: 'peer_reviewed',
  });
  assert.equal(isGenericPublisherName('OpenAlex'), true);
  assert.equal(isGenericPublisherName('Computers & Education'), false);
  const missing = detectMissingMetadataFields(incomplete);
  assert.ok(missing.includes('authors'));
  assert.ok(missing.includes('publisher'));
  assert.ok(missing.includes('year'));
  assert.ok(missing.includes('doi'));
});

test('verifyDoiMetadataMatch verifies title, authors, and year (±1 tolerance) and flags mismatches', () => {
  const candidate = {
    title: 'Adaptive AI Tutoring in Undergraduate Mathematics',
    authors: ['Alice Smith', 'Bob Jones'],
    year: '2024',
    publisher: 'Computers & Education',
  };

  const matchOk = verifyDoiMetadataMatch(candidate, {
    title: 'Adaptive AI Tutoring in Undergraduate Mathematics',
    author: undefined,
    authors: ['A. Smith', 'Robert Jones'],
    year: '2025', // +1 year online-first vs print tolerance
  } as { title: string; authors: string[]; year: string });
  assert.equal(matchOk.status, 'verified_match');
  assert.deepEqual(matchOk.mismatchFields, []);

  const mismatch = verifyDoiMetadataMatch(candidate, {
    title: 'Deep Neural Networks for Seismic Imaging',
    authors: ['Carlos Mendez'],
    year: '2019',
  });
  assert.equal(mismatch.status, 'metadata_mismatch');
  assert.ok(mismatch.mismatchFields.includes('title'));
  assert.ok(mismatch.mismatchFields.includes('authors'));
  assert.ok(mismatch.mismatchFields.includes('year'));
});

test('strict DOI recovery matches exact ERIC article (EJ1475752) to 10.22521/edupij.2025.15.99 and rejects near-miss', () => {
  const ericRecord = makeSource({
    title: 'A Vision for Leveraging Artificial Intelligence to Nurture Gifted Students in Higher Education Institutions',
    authors: ['Houda Abdullah Mohammed Al-Housni', 'Fathi M. Abunaser', 'Asma Mubarak Nasser Bani-Oraba'],
    year: '2025',
    publisher: 'Educational Process: International Journal',
    url: 'https://eric.ed.gov/?id=EJ1475752',
    originalUrl: 'https://eric.ed.gov/?id=EJ1475752',
  });

  const exactCrossref = {
    doi: '10.22521/edupij.2025.15.99',
    title: 'A Vision for Leveraging Artificial Intelligence to Nurture Gifted Students in Higher Education Institutions',
    authors: ['Houda Abdullah Mohammed Al-Housni', 'Fathi M. Abunaser', 'Asma Mubarak Nasser Bani-Oraba'],
    year: '2025',
    type: 'journal-article',
  };
  assert.equal(verifyDoiMetadataMatch(ericRecord, exactCrossref).status, 'verified_match');
  assert.equal(isStrictDoiRecoveryMatch(ericRecord, exactCrossref), true);

  const wrongCrossref = {
    doi: '10.37497/rev.artif.intell.educ.v5i00.32',
    title: 'Leveraging AI to enhance quality for Higher Education Institutions (HEIS)',
    authors: ['Sebopelo'],
    year: '2024',
    type: 'journal-article',
  };
  assert.equal(verifyDoiMetadataMatch(ericRecord, wrongCrossref).status, 'metadata_mismatch');
  assert.equal(isStrictDoiRecoveryMatch(ericRecord, wrongCrossref), false);
});

test('stripHtmlTags strips real/escaped/double-encoded HTML tags while preserving math inequalities and numeric entities', () => {
  assert.equal(
    stripHtmlTags('&lt;b&gt;Examining the Relationships between Students&lt;/b&gt;&lt;b&gt;&lt;/b&gt;'),
    'Examining the Relationships between Students'
  );
  assert.equal(stripHtmlTags('&amp;lt;b&amp;gt;Title&amp;lt;/b&amp;gt;'), 'Title');
  assert.equal(
    stripHtmlTags('<jats:p>Results showed <jats:italic>p</jats:italic> &lt; 0.05 vs Control &gt; 0.10.</jats:p>'),
    'Results showed p < 0.05 vs Control > 0.10.'
  );
  assert.equal(
    stripHtmlTags('Performance Scores: Group A < 50% and Group B > 80%'),
    'Performance Scores: Group A < 50% and Group B > 80%'
  );
  assert.equal(
    stripHtmlTags('Caf&#233; &amp; Na&#239;ve Bayes &#8212; Study'),
    'Café & Naïve Bayes — Study'
  );
  assert.equal(stripHtmlTags('Zeliha Canan Özkan &amp; Asma Bani-Oraba'), 'Zeliha Canan Özkan & Asma Bani-Oraba');
});

test('isStrictDoiRecoveryMatch rejects erratum, retraction, correction, peer-review, and component types', () => {
  const base = {
    title: 'AI Education Beyond Computer Science: A Humanities-Led Hackathon Case Study',
    authors: ['Jane Doe'],
    year: '2026',
    publisher: 'Cogent Education',
  };
  for (const type of ['erratum', 'retraction', 'correction', 'peer-review', 'component']) {
    assert.equal(
      isStrictDoiRecoveryMatch(base, {
        doi: '10.1080/2331186x.2026.9999999',
        title: base.title,
        authors: base.authors,
        year: base.year,
        containerTitle: base.publisher,
        type,
      }),
      false,
      `Expected type "${type}" to be rejected`
    );
  }
  assert.equal(
    isStrictDoiRecoveryMatch(base, {
      doi: '10.1080/2331186x.2026.2750058',
      title: base.title,
      authors: base.authors,
      year: base.year,
      containerTitle: base.publisher,
      type: 'journal-article',
    }),
    true
  );
});

test('isStrictDoiRecoveryMatch blocks short-title book-review containment, given-name collisions, and uncorroborated missing-author matches', () => {
  // Short title contained inside a book review
  assert.equal(
    isStrictDoiRecoveryMatch(
      {
        title: 'Artificial Intelligence in Higher Education',
        authors: ['John Smith'],
        year: '2024',
        publisher: 'Journal of Higher Education',
      },
      {
        doi: '10.1000/review.2024.1',
        title: 'Artificial Intelligence in Higher Education: A Book Review of Recent Volumes',
        authors: ['John Smith'],
        year: '2024',
        containerTitle: 'Book Review Quarterly',
        type: 'journal-article',
      }
    ),
    false
  );

  // Given-name mismatch on same surname ("John Smith" vs "Mary Smith")
  assert.equal(
    isStrictDoiRecoveryMatch(
      {
        title: 'Adaptive AI Tutoring in Undergraduate Mathematics Courses',
        authors: ['John Smith'],
        year: '2025',
        publisher: 'Computers & Education',
      },
      {
        doi: '10.1000/other.2025.2',
        title: 'Adaptive AI Tutoring in Undergraduate Mathematics Courses',
        authors: ['Mary Smith', 'A. Lee', 'B. Wang', 'C. Ali', 'D. Kim'],
        year: '2025',
        containerTitle: 'Computers & Education',
        type: 'journal-article',
      }
    ),
    false
  );

  // Initial + surname still matches full name ("J. Smith" == "John Smith")
  assert.equal(
    isStrictDoiRecoveryMatch(
      {
        title: 'Adaptive AI Tutoring in Undergraduate Mathematics Courses',
        authors: ['J. Smith'],
        year: '2025',
        publisher: 'Computers & Education',
      },
      {
        doi: '10.1000/exact.2025.3',
        title: 'Adaptive AI Tutoring in Undergraduate Mathematics Courses',
        authors: ['John Smith'],
        year: '2025',
        containerTitle: 'Computers & Education',
        type: 'journal-article',
      }
    ),
    true
  );

  // Missing authors: rejected when journal conflicts or is missing, accepted when journal corroborates
  const authorless = {
    title: 'Adaptive AI Tutoring in Undergraduate Mathematics Courses',
    authors: [],
    year: '2025',
    publisher: 'Computers & Education',
  };
  assert.equal(
    isStrictDoiRecoveryMatch(authorless, {
      doi: '10.1000/diffjournal.2025.4',
      title: authorless.title,
      authors: ['Someone Else'],
      year: '2025',
      containerTitle: 'Completely Different Journal',
      type: 'journal-article',
    }),
    false
  );
  assert.equal(
    isStrictDoiRecoveryMatch(authorless, {
      doi: '10.1000/nojournal.2025.5',
      title: authorless.title,
      authors: ['Someone Else'],
      year: '2025',
      type: 'journal-article',
    }),
    false
  );
  assert.equal(
    isStrictDoiRecoveryMatch(authorless, {
      doi: '10.1000/samejournal.2025.6',
      title: authorless.title,
      authors: ['John Smith'],
      year: '2025',
      containerTitle: 'Computers & Education',
      type: 'journal-article',
    }),
    true
  );

  // verifyDoiMetadataMatch also flags publisher mismatch when authors are missing
  const fallbackCheck = verifyDoiMetadataMatch(authorless, {
    title: authorless.title,
    authors: ['Someone Else'],
    year: '2025',
    containerTitle: 'Journal of Marine Biology',
  });
  assert.equal(fallbackCheck.status, 'metadata_mismatch');
  assert.ok(fallbackCheck.mismatchFields.includes('publisher'));
});

