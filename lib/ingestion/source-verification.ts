export const QUALIFYING_PRIMARY_SOURCE_TYPES = new Set([
  "official-record",
  "official-transcript",
  "transcript",
  "government-record",
  "parliamentary-record",
  "archive-video",
  "broadcast-video",
  "archive-audio",
  "broadcast-audio",
]);

export function normalizeHttpLocator(value?: string | null): string | null {
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

export interface SourceFetchVerificationRecord {
  sourceId?: string | null;
  url?: string | null;
  sha256?: string | null;
  httpStatus?: number | null;
}

/**
 * Verifies whether a source satisfies the REWiND taxonomy contract for "verified" status:
 * Tier-A primary source with a qualifying primary sourceType, a valid HTTP(S) locator,
 * and recorded fetch verification evidence (2xx HTTP status + SHA-256 content hash) for that locator.
 */
export function isQualifyingPrimaryVerificationSource(
  source?: {
    id?: string | null;
    tier?: string | null;
    sourceType?: string | null;
    url?: string | null;
    archiveUrl?: string | null;
  } | null,
  verifiedFetches?: SourceFetchVerificationRecord[] | null
): boolean {
  if (!source) return false;
  const tier = (source.tier || "").trim().toLowerCase();
  const sourceType = (source.sourceType || "").trim().toLowerCase();
  if (tier !== "tier-a") return false;
  if (!QUALIFYING_PRIMARY_SOURCE_TYPES.has(sourceType)) return false;

  const allowedLocators = new Set(
    [normalizeHttpLocator(source.url), normalizeHttpLocator(source.archiveUrl)].filter(
      (loc): loc is string => Boolean(loc)
    )
  );
  if (allowedLocators.size === 0) return false;
  if (!Array.isArray(verifiedFetches) || verifiedFetches.length === 0) return false;

  const sourceId = source.id ? source.id.trim() : "";
  return verifiedFetches.some((fetchRec) => {
    if (!fetchRec) return false;
    if (sourceId && fetchRec.sourceId && fetchRec.sourceId.trim() !== sourceId) {
      return false;
    }
    const status = fetchRec.httpStatus;
    if (typeof status !== "number" || status < 200 || status >= 300) {
      return false;
    }
    const hash = typeof fetchRec.sha256 === "string" ? fetchRec.sha256.trim() : "";
    if (!hash) {
      return false;
    }
    const fetchLocator = normalizeHttpLocator(fetchRec.url);
    return Boolean(fetchLocator && allowedLocators.has(fetchLocator));
  });
}
