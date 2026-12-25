export type ResearchSourceType =
  | 'peer_reviewed'
  | 'institution'
  | 'preprint'
  | 'encyclopedia'
  | 'web';

export type ResearchRecency = 'recent' | 'archive' | 'foundational';

export type UncertainMetadataField = 'title' | 'authors' | 'publisher' | 'year' | 'doi';

export type DoiVerificationStatus =
  | 'verified_match'
  | 'metadata_mismatch'
  | 'not_found'
  | 'unavailable';

export interface ValidatableSource {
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
}

export interface CrossrefWorkMetadata {
  title?: string;
  authors?: string[];
  year?: string;
  containerTitle?: string;
}

export interface DeduplicationStats {
  rawCount: number;
  uniqueCount: number;
  duplicateCount: number;
  invalidCount: number;
}

export const DOI_REGEX = /^10\.\d{4,9}\/[^\s"<>]+$/i;

const TRACKING_PARAM_NAMES = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'ref',
  'referrer',
  'source',
  'mc_cid',
  'mc_eid',
]);

const GENERIC_PUBLISHERS = new Set([
  'openalex',
  'semantic scholar',
  'doaj',
  'doaj journal',
  'europe pmc',
  'eric',
  'eric (u.s. dept. of education)',
  'eric u s dept of education',
  'web article',
  'online submission',
]);

export function buildDoiUrl(doi?: string): string | undefined {
  const normalized = normalizeDoi(doi);
  return normalized ? `https://doi.org/${normalized}` : undefined;
}

export function isGenericPublisherName(publisher?: string): boolean {
  const norm = normalizeTitleSafe(publisher || '');
  return !norm || GENERIC_PUBLISHERS.has(norm);
}

export function isApiRecordUrl(raw?: string): boolean {
  if (!raw) return false;
  return /^https?:\/\/(?:api\.)?openalex\.org\/W\d+\/?$/i.test(raw.trim());
}

export function resolvePrimarySourceUrl(src: {
  url?: string;
  originalUrl?: string;
  doi?: string;
  doiUrl?: string;
}): string | undefined {
  if (src.originalUrl && isPublicHttpUrl(src.originalUrl) && !isApiRecordUrl(src.originalUrl)) {
    return src.originalUrl.trim();
  }
  if (src.url && isPublicHttpUrl(src.url) && !isApiRecordUrl(src.url)) {
    return src.url.trim();
  }
  return buildDoiUrl(src.doi) ?? (src.doiUrl && isPublicHttpUrl(src.doiUrl) ? src.doiUrl.trim() : undefined);
}

export function normalizeDoi(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  let cleaned = raw.trim();
  if (!cleaned) return undefined;
  cleaned = cleaned
    .replace(/^doi:\s*/i, '')
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  try {
    cleaned = decodeURIComponent(cleaned);
  } catch {
    // keep raw cleaned string if percent-encoding is malformed
  }
  cleaned = cleaned.replace(/[.,;)\]]+$/, '').trim();
  if (!DOI_REGEX.test(cleaned)) return undefined;
  return cleaned;
}

export function isDoiHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^www\./, '');
  return h === 'doi.org' || h === 'dx.doi.org';
}

function parseIpv4(host: string): number[] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

function isPrivateOrLoopbackIp(hostname: string): boolean {
  const raw = hostname.trim().toLowerCase();
  const bare = raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1) : raw;

  if (
    bare === 'localhost' ||
    bare === '0.0.0.0' ||
    bare === '::1' ||
    bare === '::' ||
    bare === '0:0:0:0:0:0:0:1' ||
    bare === '0:0:0:0:0:0:0:0'
  ) {
    return true;
  }

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  const v4MappedMatch = bare.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  const v4Host = v4MappedMatch ? v4MappedMatch[1] : bare;

  const octets = parseIpv4(v4Host);
  if (octets) {
    const [a, b] = octets;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (bare.includes(':')) {
    // Reject unique local (fc00::/7) and link-local (fe80::/10) IPv6
    if (/^(fc|fd|fe8|fe9|fea|feb)/i.test(bare)) {
      return true;
    }
  }

  return false;
}

function isNonPublicHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!h) return true;
  if (isPrivateOrLoopbackIp(h)) return true;
  // Require a public FQDN with at least one dot
  if (!h.includes('.')) return true;
  if (/\.(localhost|local|internal|lan|home\.arpa|test|invalid|example)$/i.test(h)) {
    return true;
  }
  return false;
}

export function isPublicHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  if (parsed.username || parsed.password) return false;
  if (isNonPublicHostname(parsed.hostname)) return false;

  // Reject malformed DOI URLs on doi.org / dx.doi.org
  if (isDoiHost(parsed.hostname)) {
    const validDoi = normalizeDoi(trimmed);
    if (!validDoi) return false;
  }

  return true;
}

export function normalizeArticleUrl(raw: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return trimmed.toLowerCase();
  }

  if (isDoiHost(parsed.hostname)) {
    const doi = normalizeDoi(trimmed);
    if (doi) return `https://doi.org/${doi.toLowerCase()}`;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const protocol = 'https:';
  const pathname = parsed.pathname.replace(/\/+$/, '') || '';
  const keptParams: Array<[string, string]> = [];
  parsed.searchParams.forEach((value, key) => {
    if (!TRACKING_PARAM_NAMES.has(key.toLowerCase())) {
      keptParams.push([key.toLowerCase(), value]);
    }
  });
  keptParams.sort(([a], [b]) => a.localeCompare(b));
  const search =
    keptParams.length > 0
      ? '?' + keptParams.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')
      : '';
  return `${protocol}//${host}${pathname}${search}`.toLowerCase();
}

export function isValidPubYear(yearStr: string): boolean {
  if (!/^\d{4}$/.test(yearStr)) return false;
  const y = Number(yearStr);
  return y >= 1950 && y <= new Date().getFullYear() + 1;
}

export function detectMissingMetadataFields(src: ValidatableSource): UncertainMetadataField[] {
  const missing: UncertainMetadataField[] = [];
  if (!src.title || src.title.trim().length < 6) missing.push('title');
  if (!Array.isArray(src.authors) || src.authors.length === 0) missing.push('authors');
  if (!src.year || src.year === 'N/A' || !isValidPubYear(src.year)) missing.push('year');
  if (isGenericPublisherName(src.publisher)) missing.push('publisher');
  if (!src.doi && src.sourceType === 'peer_reviewed') missing.push('doi');
  return missing;
}

export function verifySourceRecord<T extends ValidatableSource>(src: T): boolean {
  const title = (src.title || '').trim();
  if (title.length < 6) return false;
  if (!isPublicHttpUrl(src.url)) return false;
  if (!src.publisher || src.publisher.trim().length < 2) return false;
  if (src.doi && !DOI_REGEX.test(src.doi)) return false;
  if (isDoiHost(new URL(src.url).hostname) && !normalizeDoi(src.url)) return false;
  if (src.year !== 'N/A' && !isValidPubYear(src.year)) return false;
  if (src.isWikipedia || /wikipedia\.org/i.test(src.url)) {
    src.sourceType = 'encyclopedia';
    src.isWikipedia = true;
  }
  return true;
}

function normalizeArabicText(input: string): string {
  return input
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة(?=$|[^a-zA-Z0-9\u0600-\u06FF])/g, 'ه')
    .replace(/ى(?=$|[^a-zA-Z0-9\u0600-\u06FF])/g, 'ي');
}

function normalizeTitleSafe(title: string): string {
  return normalizeArabicText(title.toLowerCase())
    .replace(/<[^>]+>/g, ' ')
    .replace(/[^a-z0-9\u0600-\u06FF\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TITLE_STOPWORDS = new Set([
  'the', 'a', 'an', 'of', 'in', 'on', 'for', 'to', 'and', 'or', 'with', 'by', 'from', 'as', 'at',
  'في', 'من', 'على', 'إلى', 'عن', 'مع', 'و', 'أو',
]);

export function computeTitleSimilarity(titleA: string, titleB: string): number {
  const normA = normalizeTitleSafe(titleA);
  const normB = normalizeTitleSafe(titleB);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const tokensA = new Set(
    normA.split(' ').filter((t) => t.length >= 2 && !TITLE_STOPWORDS.has(t))
  );
  const tokensB = new Set(
    normB.split(' ').filter((t) => t.length >= 2 && !TITLE_STOPWORDS.has(t))
  );
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let overlap = 0;
  for (const tok of tokensA) {
    if (tokensB.has(tok)) overlap += 1;
  }
  const union = tokensA.size + tokensB.size - overlap;
  const jaccard = union > 0 ? overlap / union : 0;
  const containment = overlap / Math.min(tokensA.size, tokensB.size);

  if (containment >= 0.9 && overlap >= 4) {
    return Math.max(jaccard, 0.88);
  }
  return jaccard;
}

function normalizeAuthorSet(authors?: string[]): Set<string> {
  const result = new Set<string>();
  if (!Array.isArray(authors)) return result;
  for (const raw of authors) {
    const cleaned = normalizeArabicText(String(raw || '').toLowerCase())
      .replace(/\bet\s+al\.?\b/g, '')
      .replace(/[^a-z\u0600-\u06FF\s]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) continue;
    const parts = cleaned.split(' ').filter((p) => p.length >= 2);
    if (parts.length === 0) continue;
    // Use surname/final token so "J. Smith" and "John Smith" match as the same author
    result.add(parts[parts.length - 1]);
  }
  return result;
}

function authorsConflict(a?: string[], b?: string[]): boolean {
  const setA = normalizeAuthorSet(a);
  const setB = normalizeAuthorSet(b);
  if (setA.size === 0 || setB.size === 0) return false;
  let overlap = 0;
  for (const tok of setA) {
    if (setB.has(tok)) overlap += 1;
  }
  const minSize = Math.min(setA.size, setB.size);
  return overlap / minSize < 0.5;
}

function publishersConflict(a: string, b: string): boolean {
  const normA = normalizeTitleSafe(a);
  const normB = normalizeTitleSafe(b);
  if (!normA || !normB) return false;
  if (GENERIC_PUBLISHERS.has(normA) || GENERIC_PUBLISHERS.has(normB)) return false;
  if (normA === normB || normA.includes(normB) || normB.includes(normA)) return false;
  return computeTitleSimilarity(normA, normB) < 0.5;
}

/**
 * Verifies whether DOI registry metadata (e.g. from Crossref) actually matches
 * the retrieved source's title, authors, and publication year (tolerance ±1 year
 * for online-first vs issue year).
 */
export function verifyDoiMetadataMatch(
  candidate: Pick<ValidatableSource, 'title' | 'authors' | 'year' | 'publisher'>,
  registry: CrossrefWorkMetadata
): { status: 'verified_match' | 'metadata_mismatch'; mismatchFields: UncertainMetadataField[] } {
  const mismatchFields: UncertainMetadataField[] = [];

  if (registry.title && candidate.title) {
    const sim = computeTitleSimilarity(candidate.title, registry.title);
    if (sim < 0.72) {
      mismatchFields.push('title');
    }
  }

  if (registry.authors && registry.authors.length > 0 && candidate.authors && candidate.authors.length > 0) {
    if (authorsConflict(candidate.authors, registry.authors)) {
      mismatchFields.push('authors');
    }
  }

  if (
    registry.year &&
    isValidPubYear(registry.year) &&
    candidate.year &&
    candidate.year !== 'N/A' &&
    isValidPubYear(candidate.year)
  ) {
    const diff = Math.abs(Number(candidate.year) - Number(registry.year));
    if (diff > 1) {
      mismatchFields.push('year');
    }
  }

  return {
    status: mismatchFields.length === 0 ? 'verified_match' : 'metadata_mismatch',
    mismatchFields,
  };
}

function addUncertain(target: ValidatableSource, field: UncertainMetadataField): void {
  if (!target.uncertainFields) {
    target.uncertainFields = [field];
  } else if (!target.uncertainFields.includes(field)) {
    target.uncertainFields.push(field);
  }
}

function sourceQualityRank(src: ValidatableSource): number {
  let rank = src.authorityScore * 2;
  if (src.doi) rank += 4;
  if (src.authors && src.authors.length > 0) rank += 3;
  if (src.snippet && src.snippet.length > 40) rank += 2;
  if (src.year !== 'N/A') rank += 1;
  if (src.url.startsWith('https://')) rank += 1;
  if (src.originalUrl && isPublicHttpUrl(src.originalUrl) && !isDoiHost(safeHostname(src.originalUrl))) {
    rank += 1;
  }
  return rank;
}

function pickPreferredOriginalUrl(a?: string, b?: string): string | undefined {
  const candidates = [a, b].filter(
    (u): u is string => Boolean(u && isPublicHttpUrl(u) && !isDoiHost(safeHostname(u)) && !isApiRecordUrl(u))
  );
  return candidates[0];
}

export function reconcileDuplicateMetadata<T extends ValidatableSource>(
  primary: T,
  incoming: T
): T {
  const base: T =
    sourceQualityRank(incoming) > sourceQualityRank(primary)
      ? {
          ...incoming,
          providers: Array.from(new Set([...(primary.providers || []), ...(incoming.providers || [])])),
          uncertainFields: [...(primary.uncertainFields || []), ...(incoming.uncertainFields || [])],
        }
      : {
          ...primary,
          providers: Array.from(new Set([...(primary.providers || []), ...(incoming.providers || [])])),
          uncertainFields: [...(primary.uncertainFields || []), ...(incoming.uncertainFields || [])],
        };
  const secondary = sourceQualityRank(incoming) > sourceQualityRank(primary) ? primary : incoming;

  const preservedOriginal = pickPreferredOriginalUrl(
    base.originalUrl ?? base.url,
    secondary.originalUrl ?? secondary.url
  );
  if (preservedOriginal) {
    base.originalUrl = preservedOriginal;
  }

  // Merge missing complementary fields without discarding valid data
  if (!base.doi && secondary.doi && DOI_REGEX.test(secondary.doi)) {
    base.doi = secondary.doi;
    base.doiUrl = `https://doi.org/${secondary.doi}`;
    if (base.url && !isDoiHost(new URL(base.url).hostname)) {
      base.url = `https://doi.org/${secondary.doi}`;
    }
  } else if (base.doi && secondary.doi && base.doi.toLowerCase() !== secondary.doi.toLowerCase()) {
    addUncertain(base, 'doi');
  }

  if (base.doi && !base.doiUrl) {
    base.doiUrl = buildDoiUrl(base.doi);
  }

  if ((!base.authors || base.authors.length === 0) && secondary.authors && secondary.authors.length > 0) {
    base.authors = secondary.authors;
  } else if (authorsConflict(base.authors, secondary.authors)) {
    addUncertain(base, 'authors');
  }

  if (base.year === 'N/A' && secondary.year !== 'N/A' && isValidPubYear(secondary.year)) {
    base.year = secondary.year;
  } else if (
    base.year !== 'N/A' &&
    secondary.year !== 'N/A' &&
    isValidPubYear(base.year) &&
    isValidPubYear(secondary.year) &&
    base.year !== secondary.year
  ) {
    addUncertain(base, 'year');
  }

  if (
    GENERIC_PUBLISHERS.has(normalizeTitleSafe(base.publisher)) &&
    !GENERIC_PUBLISHERS.has(normalizeTitleSafe(secondary.publisher))
  ) {
    base.publisher = secondary.publisher;
  } else if (publishersConflict(base.publisher, secondary.publisher)) {
    addUncertain(base, 'publisher');
  }

  if (computeTitleSimilarity(base.title, secondary.title) < 0.82) {
    addUncertain(base, 'title');
  }

  if ((!base.snippet || base.snippet.length < 40) && secondary.snippet && secondary.snippet.length >= 40) {
    base.snippet = secondary.snippet;
  } else if (secondary.snippet && base.snippet && secondary.snippet.length > base.snippet.length + 120) {
    base.snippet = secondary.snippet;
  }

  if (secondary.educationLevels && secondary.educationLevels.length > 0) {
    base.educationLevels = Array.from(
      new Set([...(base.educationLevels || []), ...secondary.educationLevels])
    );
  }

  if (!base.providerRawType && secondary.providerRawType) {
    base.providerRawType = secondary.providerRawType;
  }

  base.isGenericPublisher = isGenericPublisherName(base.publisher);
  const missing = detectMissingMetadataFields(base);
  if (missing.length > 0) {
    base.missingFields = missing;
  } else {
    delete base.missingFields;
  }

  if (base.uncertainFields && base.uncertainFields.length === 0) {
    delete base.uncertainFields;
  } else if (base.uncertainFields) {
    base.uncertainFields = Array.from(new Set(base.uncertainFields));
  }

  return base;
}

export function deduplicateAndReconcileSources<T extends ValidatableSource>(
  rawItems: T[]
): { unique: T[]; stats: DeduplicationStats } {
  const unique: T[] = [];
  let duplicateCount = 0;
  let invalidCount = 0;

  for (const item of rawItems) {
    const normalizedDoi = item.doi
      ? normalizeDoi(item.doi)
      : normalizeDoi(isDoiHost(safeHostname(item.url)) ? item.url : undefined);
    const doiUrl = buildDoiUrl(normalizedDoi);
    const originalUrl = pickPreferredOriginalUrl(item.originalUrl, item.url);
    const candidate: T = {
      ...item,
      doi: normalizedDoi,
      doiUrl,
      originalUrl,
      url: doiUrl ?? item.url.trim(),
      isGenericPublisher: isGenericPublisherName(item.publisher),
    };

    if (!verifySourceRecord(candidate)) {
      invalidCount += 1;
      continue;
    }

    const missing = detectMissingMetadataFields(candidate);
    if (missing.length > 0) {
      candidate.missingFields = missing;
    }

    const candDoiKey = candidate.doi ? candidate.doi.toLowerCase() : null;
    const candUrlKey = normalizeArticleUrl(candidate.url);

    let matchIdx = -1;
    for (let i = 0; i < unique.length; i++) {
      const existing = unique[i];
      const existDoiKey = existing.doi ? existing.doi.toLowerCase() : null;
      // 1. Primary identifier: normalized DOI
      if (candDoiKey && existDoiKey && candDoiKey === existDoiKey) {
        matchIdx = i;
        break;
      }
      // 2. Secondary identifier: normalized article URL
      if (normalizeArticleUrl(existing.url) === candUrlKey) {
        matchIdx = i;
        break;
      }
      // 3. Tertiary identifier: title similarity
      if (computeTitleSimilarity(existing.title, candidate.title) >= 0.86) {
        matchIdx = i;
        break;
      }
    }

    if (matchIdx >= 0) {
      duplicateCount += 1;
      unique[matchIdx] = reconcileDuplicateMetadata(unique[matchIdx], candidate);
    } else {
      unique.push(candidate);
    }
  }

  return {
    unique,
    stats: {
      rawCount: rawItems.length,
      uniqueCount: unique.length,
      duplicateCount,
      invalidCount,
    },
  };
}

function safeHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

export function remapInlineCitations(text: string, indexMap: Map<number, number>): string {
  if (!text) return text;
  return text
    .replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, (_match, group: string) => {
      const remapped = group
        .split(',')
        .map((n) => Number(n.trim()))
        .map((origIdx) => indexMap.get(origIdx))
        .filter((v): v is number => typeof v === 'number');
      const unique = Array.from(new Set(remapped)).sort((a, b) => a - b);
      return unique.length > 0 ? `[${unique.join(', ')}]` : '';
    })
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .trim();
}

export function validateCitationConsistency(
  texts: string[],
  sourceCount: number
): { valid: boolean; citedIndices: number[]; invalidIndices: number[] } {
  const cited = new Set<number>();
  const invalid = new Set<number>();
  for (const text of texts) {
    const matches = Array.from(text.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g));
    for (const m of matches) {
      for (const rawNum of m[1].split(',')) {
        const n = Number(rawNum.trim());
        if (!Number.isInteger(n) || n < 1 || n > sourceCount) {
          invalid.add(n);
        } else {
          cited.add(n);
        }
      }
    }
  }
  return {
    valid: invalid.size === 0,
    citedIndices: Array.from(cited).sort((a, b) => a - b),
    invalidIndices: Array.from(invalid).sort((a, b) => a - b),
  };
}
