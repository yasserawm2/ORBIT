export type ResearchSourceType =
  | 'peer_reviewed'
  | 'institution'
  | 'preprint'
  | 'encyclopedia'
  | 'web';

export type ResearchRecency = 'recent' | 'archive' | 'foundational';

export const DISALLOWED_RECOVERY_TYPES = new Set([
  'erratum',
  'retraction',
  'correction',
  'peer-review',
  'component',
]);

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&quot;/g, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (full, dec) => {
      const code = Number(dec);
      if (!Number.isInteger(code) || code < 32 || code > 0x10ffff) return full;
      try {
        return String.fromCodePoint(code);
      } catch {
        return full;
      }
    })
    .replace(/&#x([0-9a-f]+);/gi, (full, hex) => {
      const code = parseInt(hex, 16);
      if (!Number.isInteger(code) || code < 32 || code > 0x10ffff) return full;
      try {
        return String.fromCodePoint(code);
      } catch {
        return full;
      }
    })
    .replace(/&amp;/g, '&');
}

// Strips real HTML/XML tags and comments while preserving mathematical/statistical
// inequalities such as "p < 0.05", "Group A < 50%", and "Group B > 80%".
const REAL_HTML_TAG_REGEX =
  /<!--[\s\S]*?-->|<\/[a-zA-Z][a-zA-Z0-9:_-]*\s*>|<[a-zA-Z][a-zA-Z0-9:_-]*(?:\s+[a-zA-Z_:][\w:.-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))*\s*\/?>/g;

export function stripHtmlTags(input: string): string {
  let text = String(input || '');
  // Decode up to 2 passes to handle double-encoded Crossref entities (e.g. &amp;lt;b&amp;gt;)
  for (let i = 0; i < 2; i += 1) {
    const next = decodeHtmlEntities(text);
    if (next === text) break;
    text = next;
  }
  return text
    .replace(REAL_HTML_TAG_REGEX, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const DISALLOWED_RECOVERY_TYPES = new Set([
  'erratum',
  'retraction',
  'correction',
  'peer-review',
  'component',
]);

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&quot;/g, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (full, dec) => {
      const code = Number(dec);
      if (!Number.isInteger(code) || code < 32 || code > 0x10ffff) return full;
      try {
        return String.fromCodePoint(code);
      } catch {
        return full;
      }
    })
    .replace(/&#x([0-9a-f]+);/gi, (full, hex) => {
      const code = parseInt(hex, 16);
      if (!Number.isInteger(code) || code < 32 || code > 0x10ffff) return full;
      try {
        return String.fromCodePoint(code);
      } catch {
        return full;
      }
    })
    .replace(/&amp;/g, '&');
}

// Strips real HTML/XML tags and comments while preserving mathematical/statistical
// inequalities such as "p < 0.05", "Group A < 50%", and "Group B > 80%".
const REAL_HTML_TAG_REGEX =
  /<!--[\s\S]*?-->|<\/[a-zA-Z][a-zA-Z0-9:_-]*\s*>|<[a-zA-Z][a-zA-Z0-9:_-]*(?:\s+[a-zA-Z_:][\w:.-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))*\s*\/?>/g;

export function stripHtmlTags(input: string): string {
  let text = String(input || '');
  // Decode up to 2 passes to handle double-encoded Crossref entities (e.g. &amp;lt;b&amp;gt;)
  for (let i = 0; i < 2; i += 1) {
    const next = decodeHtmlEntities(text);
    if (next === text) break;
    text = next;
  }
  return text
    .replace(REAL_HTML_TAG_REGEX, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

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
  isbn?: string[];
  doiRecovered?: boolean;
}

export interface CrossrefWorkMetadata {
  title?: string;
  authors?: string[];
  year?: string;
  containerTitle?: string;
  type?: string;
  abstract?: string;
  doi?: string;
  url?: string;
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

interface ParsedAuthor {
  surname: string;
  firstToken: string; // normalized full given name or single initial ('' if absent)
}

function parseAuthorName(raw: string): ParsedAuthor | null {
  const original = String(raw || '').trim();
  if (!original) return null;
  const cleanedComma = original.replace(/\bet\s+al\.?\b/gi, '').trim();
  let surnamePart = '';
  let givenPart = '';

  if (cleanedComma.includes(',')) {
    const [last, ...rest] = cleanedComma.split(',');
    surnamePart = last || '';
    givenPart = rest.join(' ');
  } else {
    const normalized = normalizeArabicText(cleanedComma.toLowerCase())
      .replace(/[^a-z\u0600-\u06FF\s]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const parts = normalized.split(' ').filter((p) => p.length >= 1);
    if (parts.length === 0) return null;
    if (parts.length === 1) {
      return parts[0].length >= 2 ? { surname: parts[0], firstToken: '' } : null;
    }
    surnamePart = parts[parts.length - 1];
    givenPart = parts.slice(0, -1).join(' ');
  }

  const normSurnameTokens = normalizeArabicText(surnamePart.toLowerCase())
    .replace(/[^a-z\u0600-\u06FF\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter((p) => p.length >= 2);
  if (normSurnameTokens.length === 0) return null;
  const surname = normSurnameTokens[normSurnameTokens.length - 1];

  const normGivenTokens = normalizeArabicText(givenPart.toLowerCase())
    .replace(/[^a-z\u0600-\u06FF\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter((p) => p.length >= 1);
  const firstToken = normGivenTokens[0] || '';

  return { surname, firstToken };
}

function parseAuthorsList(authors?: string[]): ParsedAuthor[] {
  if (!Array.isArray(authors)) return [];
  const parsed: ParsedAuthor[] = [];
  for (const raw of authors) {
    const p = parseAuthorName(raw);
    if (p) parsed.push(p);
  }
  return parsed;
}

function authorMatches(a: ParsedAuthor, b: ParsedAuthor): boolean {
  if (a.surname !== b.surname) return false;
  if (!a.firstToken || !b.firstToken) return true;
  if (a.firstToken.length === 1 || b.firstToken.length === 1) {
    return a.firstToken[0] === b.firstToken[0];
  }
  if (a.firstToken === b.firstToken) return true;
  const shorter = a.firstToken.length <= b.firstToken.length ? a.firstToken : b.firstToken;
  const longer = a.firstToken.length <= b.firstToken.length ? b.firstToken : a.firstToken;
  return shorter.length >= 3 && longer.startsWith(shorter);
}

function authorsConflict(a?: string[], b?: string[], strictFirstAuthor = false): boolean {
  const listA = parseAuthorsList(a);
  const listB = parseAuthorsList(b);
  if (listA.length === 0 || listB.length === 0) return false;

  const usedB = new Set<number>();
  let overlap = 0;
  for (const itemA of listA) {
    const matchIdx = listB.findIndex((itemB, idx) => !usedB.has(idx) && authorMatches(itemA, itemB));
    if (matchIdx !== -1) {
      usedB.add(matchIdx);
      overlap += 1;
    }
  }
  const minSize = Math.min(listA.length, listB.length);
  const maxSize = Math.max(listA.length, listB.length);
  if (overlap / minSize < 0.5) return true;

  // In strict recovery mode, if list lengths differ sharply (e.g. 1 vs 5 authors),
  // require the first author to match so one accidental shared surname cannot pass.
  if (strictFirstAuthor && minSize < maxSize * 0.5 && !authorMatches(listA[0], listB[0])) {
    return true;
  }
  return false;
}

function publishersConflict(a: string, b: string): boolean {
  const normA = normalizeTitleSafe(a);
  const normB = normalizeTitleSafe(b);
  if (!normA || !normB) return false;
  if (GENERIC_PUBLISHERS.has(normA) || GENERIC_PUBLISHERS.has(normB)) return false;
  if (normA === normB || normA.includes(normB) || normB.includes(normA)) return false;
  return computeTitleSimilarity(normA, normB) < 0.5;
}

const SECONDARY_PUBLICATION_CUE_REGEX =
  /\b(book review|erratum|corrigendum|retraction|retracted|correction|commentary on|reply to|response to)\b/i;

function computeTokenJaccard(titleA: string, titleB: string): {
  jaccard: number;
  containment: number;
  overlap: number;
  sizeMin: number;
  sizeMax: number;
  exact: boolean;
} {
  const normA = normalizeTitleSafe(titleA);
  const normB = normalizeTitleSafe(titleB);
  if (!normA || !normB) {
    return { jaccard: 0, containment: 0, overlap: 0, sizeMin: 0, sizeMax: 0, exact: false };
  }
  if (normA === normB) {
    return { jaccard: 1, containment: 1, overlap: 1, sizeMin: 1, sizeMax: 1, exact: true };
  }
  const tokensA = new Set(
    normA.split(' ').filter((t) => t.length >= 2 && !TITLE_STOPWORDS.has(t))
  );
  const tokensB = new Set(
    normB.split(' ').filter((t) => t.length >= 2 && !TITLE_STOPWORDS.has(t))
  );
  if (tokensA.size === 0 || tokensB.size === 0) {
    return { jaccard: 0, containment: 0, overlap: 0, sizeMin: 0, sizeMax: 0, exact: false };
  }
  let overlap = 0;
  for (const tok of tokensA) {
    if (tokensB.has(tok)) overlap += 1;
  }
  const union = tokensA.size + tokensB.size - overlap;
  const sizeMin = Math.min(tokensA.size, tokensB.size);
  const sizeMax = Math.max(tokensA.size, tokensB.size);
  return {
    jaccard: union > 0 ? overlap / union : 0,
    containment: sizeMin > 0 ? overlap / sizeMin : 0,
    overlap,
    sizeMin,
    sizeMax,
    exact: false,
  };
}

/**
 * Verifies whether DOI registry metadata (e.g. from Crossref) actually matches
 * the retrieved source's title, authors, and publication year (tolerance ±1 year
 * for online-first vs issue year). When authors are missing on either side,
 * checks publisher/containerTitle if available.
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

  const candidateAuthors = parseAuthorsList(candidate.authors);
  const registryAuthors = parseAuthorsList(registry.authors);
  if (candidateAuthors.length > 0 && registryAuthors.length > 0) {
    if (authorsConflict(candidate.authors, registry.authors, false)) {
      mismatchFields.push('authors');
    }
  } else if (
    candidate.publisher &&
    !isGenericPublisherName(candidate.publisher) &&
    registry.containerTitle &&
    !isGenericPublisherName(registry.containerTitle)
  ) {
    if (publishersConflict(candidate.publisher, registry.containerTitle)) {
      mismatchFields.push('publisher');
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

/**
 * Stricter gate specifically for recovering a MISSING DOI via Crossref bibliographic search.
 * Prevents attaching DOIs from errata/retractions/corrections/peer-reviews/components,
 * book-review or short-title containment false positives, and uncorroborated authorless matches.
 */
export function isStrictDoiRecoveryMatch(
  candidate: Pick<ValidatableSource, 'title' | 'authors' | 'year' | 'publisher'>,
  registry: CrossrefWorkMetadata
): boolean {
  if (!registry.doi || !registry.title || !candidate.title) return false;
  if (registry.type && DISALLOWED_RECOVERY_TYPES.has(registry.type.toLowerCase())) {
    return false;
  }

  // Reject asymmetric book-review / erratum / correction / retraction titles
  if (
    SECONDARY_PUBLICATION_CUE_REGEX.test(candidate.title) !==
    SECONDARY_PUBLICATION_CUE_REGEX.test(registry.title)
  ) {
    return false;
  }

  // Strict title similarity: high Jaccard (>= 0.85), or near-complete containment ONLY
  // for substantial titles (>= 6 overlapping tokens and >= 80% coverage of the longer title).
  const stats = computeTokenJaccard(candidate.title, registry.title);
  const titleStrongEnough =
    stats.exact ||
    stats.jaccard >= 0.85 ||
    (stats.containment >= 0.92 &&
      stats.overlap >= 6 &&
      stats.sizeMin / Math.max(1, stats.sizeMax) >= 0.8);
  if (!titleStrongEnough) return false;

  // Run standard metadata mismatch check (title, authors/publisher fallback, year ±1)
  const check = verifyDoiMetadataMatch(candidate, registry);
  if (check.status !== 'verified_match') return false;

  const candidateAuthors = parseAuthorsList(candidate.authors);
  const registryAuthors = parseAuthorsList(registry.authors);
  if (candidateAuthors.length > 0 && registryAuthors.length > 0) {
    if (authorsConflict(candidate.authors, registry.authors, true)) {
      return false;
    }
    return true;
  }

  // Authors missing on at least one side: require non-generic, matching journal/publisher corroboration.
  if (
    !candidate.publisher ||
    isGenericPublisherName(candidate.publisher) ||
    !registry.containerTitle ||
    isGenericPublisherName(registry.containerTitle)
  ) {
    return false;
  }
  return !publishersConflict(candidate.publisher, registry.containerTitle);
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

  if (secondary.isbn && secondary.isbn.length > 0) {
    base.isbn = Array.from(new Set([...(base.isbn || []), ...secondary.isbn]));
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
