import { createHash } from "node:crypto";
import { resolveCanonicalCountryName, resolveVenueMetadata } from "@/lib/rewind/places";
import { tokenSimilarity } from "./deduplicate";
import { resolveEntity } from "./resolve";
import { SHA256_HEX_RE, type SourceFetchResult } from "./types";

export { SHA256_HEX_RE };

export const FETCH_PROVENANCE_VERIFIED_HTTP = "verified-http-fetch";
export const FETCH_PROVENANCE_LEGACY_UNVERIFIED = "legacy-unverified";
export const FETCH_PROVENANCE_MANUAL_EXCERPT = "manual-excerpt";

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
  requestedUrl?: string | null;
  sha256?: string | null;
  httpStatus?: number | null;
  fetchProvenance?: string | null;
  rawContent?: string | null;
}

export type LocatorRedirectMappings =
  | ReadonlyMap<string, string | readonly string[] | ReadonlySet<string>>
  | Record<string, string | readonly string[]>;

/**
 * Validated registry of moved primary-source locators (`requestedUrl -> allowed final destinations`).
 * Redirects only substantiate a registered source locator when an explicit validated mapping ties
 * the requested URL to the final URL (host similarity alone never qualifies).
 */
export const VALIDATED_LOCATOR_REDIRECT_MAPPINGS = new Map<string, Set<string>>();

function addMappedDestinations(
  target: Set<string>,
  value: string | readonly string[] | ReadonlySet<string> | undefined
) {
  if (!value) return;
  if (typeof value === "string") {
    const norm = normalizeHttpLocator(value);
    if (norm) target.add(norm);
    return;
  }
  for (const item of value) {
    const norm = normalizeHttpLocator(item);
    if (norm) target.add(norm);
  }
}

export function isValidatedLocatorRedirect(
  requestedUrl: string,
  finalUrl: string,
  extraMappings?: LocatorRedirectMappings
): boolean {
  const normReq = normalizeHttpLocator(requestedUrl);
  const normFinal = normalizeHttpLocator(finalUrl);
  if (!normReq || !normFinal) return false;

  const allowedDestinations = new Set<string>(VALIDATED_LOCATOR_REDIRECT_MAPPINGS.get(normReq) || []);
  if (extraMappings) {
    if (extraMappings instanceof Map || typeof (extraMappings as ReadonlyMap<string, unknown>).get === "function") {
      const map = extraMappings as ReadonlyMap<string, string | readonly string[] | ReadonlySet<string>>;
      addMappedDestinations(allowedDestinations, map.get(normReq));
      addMappedDestinations(allowedDestinations, map.get(requestedUrl));
    } else {
      const rec = extraMappings as Record<string, string | readonly string[]>;
      addMappedDestinations(allowedDestinations, rec[normReq]);
      addMappedDestinations(allowedDestinations, rec[requestedUrl]);
    }
  }

  return allowedDestinations.has(normFinal);
}

/**
 * Verifies whether a source satisfies the REWiND taxonomy contract for "verified" status:
 * Tier-A primary source with a qualifying primary sourceType, a valid HTTP(S) locator,
 * and recorded verified-http-fetch evidence (2xx HTTP status + valid 64-hex SHA-256 digest
 * matching rawContent when present) at the registered locator or a validated redirect destination.
 */
export function isQualifyingPrimaryVerificationSource(
  source?: {
    id?: string | null;
    tier?: string | null;
    sourceType?: string | null;
    url?: string | null;
    archiveUrl?: string | null;
  } | null,
  verifiedFetches?: SourceFetchVerificationRecord[] | null,
  validatedRedirectMappings?: LocatorRedirectMappings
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
    if (fetchRec.fetchProvenance !== FETCH_PROVENANCE_VERIFIED_HTTP) {
      return false;
    }
    if (sourceId && fetchRec.sourceId && fetchRec.sourceId.trim() !== sourceId) {
      return false;
    }
    const status = fetchRec.httpStatus;
    if (typeof status !== "number" || status < 200 || status >= 300) {
      return false;
    }
    const hash = typeof fetchRec.sha256 === "string" ? fetchRec.sha256.trim() : "";
    if (!SHA256_HEX_RE.test(hash)) {
      return false;
    }
    if (typeof fetchRec.rawContent === "string") {
      const computed = createHash("sha256").update(fetchRec.rawContent).digest("hex");
      if (computed !== hash.toLowerCase()) {
        return false;
      }
    }
    const fetchLocator = normalizeHttpLocator(fetchRec.url);
    if (!fetchLocator) {
      return false;
    }
    if (allowedLocators.has(fetchLocator)) {
      return true;
    }
    const requestedLocator = normalizeHttpLocator(fetchRec.requestedUrl);
    if (requestedLocator && allowedLocators.has(requestedLocator) && requestedLocator !== fetchLocator) {
      return isValidatedLocatorRedirect(requestedLocator, fetchLocator, validatedRedirectMappings);
    }
    return false;
  });
}

function decodeUtf8TextSafely(bodyBuf: Buffer, contentType: string): string | undefined {
  const mime = contentType.split(";")[0].trim().toLowerCase();
  const isTextCompatible =
    !mime ||
    /^text\//i.test(mime) ||
    /^application\/(?:json|xml|xhtml\+xml|javascript|ecmascript|x-www-form-urlencoded)$/i.test(mime) ||
    /\+(?:json|xml)$/i.test(mime);
  if (!isTextCompatible || bodyBuf.includes(0)) {
    return undefined;
  }
  try {
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bodyBuf);
    return Buffer.from(decoded, "utf8").equals(bodyBuf) ? decoded : undefined;
  } catch {
    return undefined;
  }
}

async function runWithAbortDeadline<T>(signal: AbortSignal, fn: () => Promise<T>): Promise<T> {
  if (signal.aborted) {
    throw new Error("Source fetch deadline exceeded");
  }
  let onAbort: (() => void) | undefined;
  const abortPromise = new Promise<never>((_, reject) => {
    onAbort = () => reject(new Error("Source fetch deadline exceeded"));
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([fn(), abortPromise]);
  } finally {
    if (onAbort) {
      signal.removeEventListener("abort", onAbort);
    }
  }
}

/**
 * Performs a deadline-bounded HTTP GET against a locator and builds a verifiable
 * SourceFetchResult with actual status, requested & final locator URLs, raw-byte
 * SHA-256 digest, and UTF-8 text body when safely representable.
 */
export async function fetchSourceLocator(
  url: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 15_000
): Promise<SourceFetchResult | null> {
  const normalizedUrl = normalizeHttpLocator(url);
  if (!normalizedUrl) return null;
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);
  if (typeof (timeoutHandle as { unref?: () => void }).unref === "function") {
    (timeoutHandle as { unref: () => void }).unref();
  }
  try {
    const res = await runWithAbortDeadline(controller.signal, () =>
      fetchImpl(normalizedUrl, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
      })
    );
    const bodyBuf = await runWithAbortDeadline(controller.signal, async () => {
      if (typeof res.arrayBuffer === "function") {
        return Buffer.from(await res.arrayBuffer());
      }
      return Buffer.from(await res.text(), "utf8");
    });
    const sha256 = createHash("sha256").update(bodyBuf).digest("hex");
    const finalLocator = normalizeHttpLocator(res.url) || normalizedUrl;
    const contentType = res.headers?.get?.("content-type") || "text/plain";
    const safeText = decodeUtf8TextSafely(bodyBuf, contentType);
    return {
      requestedUrl: normalizedUrl,
      url: finalLocator,
      httpStatus: res.status,
      sha256,
      contentType,
      fetchedAt: new Date().toISOString(),
      ...(safeText !== undefined ? { rawContent: safeText } : {}),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutHandle);
  }
}

const GENERIC_EVENT_TYPES = new Set(["", "historical-action", "event"]);

function normalizeCandidateMatchCity(city?: string | null): string {
  const cleaned = (city || "").toLowerCase().replace(/[^\w\s]/g, "").trim();
  if (!cleaned || cleaned === "unknown" || cleaned === "unknown city") return "";
  return cleaned;
}

function normalizeCandidateParticipantName(name?: string | null): string {
  return (name || "").toLowerCase().replace(/[^\w\s]/g, "").trim();
}

function extractCandidateCity(data: Record<string, unknown>, suggestedPlace?: string | null): string {
  if (typeof data?.city === "string" && data.city.trim()) return data.city.trim();
  const raw = (suggestedPlace || "").trim();
  if (!raw) return "";
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 3) return parts[1];
  return parts[0] || "";
}

function extractCandidateVenue(suggestedPlace?: string | null): string {
  const raw = (suggestedPlace || "").trim();
  if (!raw) return "";
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  return parts.length >= 3 ? parts[0] : "";
}

function extractCandidateCountry(suggestedPlace?: string | null): string {
  const raw = (suggestedPlace || "").trim();
  if (!raw) return "";
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  return parts.length >= 3 ? parts[parts.length - 1] : "";
}

function normalizeMatchCountry(raw?: string | null): string {
  const t = (raw || "").trim();
  if (!t || t.toLowerCase() === "unknown" || t.toLowerCase() === "international") return "";
  const resolved = resolveCanonicalCountryName(t).toLowerCase();
  return resolved === "unknown" || resolved === "international" ? "" : resolved;
}

function normalizeSpecificVenue(raw?: string | null, cityNorm?: string): string {
  const cleaned = (raw || "").toLowerCase().replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim();
  if (
    !cleaned ||
    cleaned === "unknown" ||
    cleaned === "unspecified location" ||
    cleaned === "official venue" ||
    cleaned === "general" ||
    (cityNorm && cleaned === cityNorm)
  ) {
    return "";
  }
  return cleaned;
}

function resolveCanonicalVenueKey(raw?: string | null, cityNorm?: string): string {
  const norm = normalizeSpecificVenue(raw, cityNorm);
  if (!norm) return "";
  const meta = resolveVenueMetadata(raw);
  if (meta?.canonicalVenue) {
    return normalizeSpecificVenue(meta.canonicalVenue).replace(/^the\s+/, "");
  }
  return norm.replace(/^the\s+/, "");
}

/**
 * Verifies that a merged candidate describes the same historical event as the target event
 * before permitting verification-status promotion from "provisional" to "verified".
 */
export function candidateDescribesTargetEvent(params: {
  candidate: {
    suggestedTitle?: string | null;
    suggestedDate?: string | null;
    suggestedPlace?: string | null;
    suggestedParticipants?: string | null;
    duplicateMatchId?: string | null;
    duplicateSimilarity?: number | null;
  };
  data: Record<string, unknown>;
  targetEvent: {
    id: string;
    title?: string | null;
    summary?: string | null;
    startDate?: string | null;
    eventType?: string | null;
  };
  targetCity?: string | null;
  targetCountry?: string | null;
  targetVenue?: string | null;
  targetVenueId?: string | null;
  candidateCity?: string | null;
  candidateCountry?: string | null;
  candidateVenue?: string | null;
  candidateVenueId?: string | null;
  candidateParticipants?: Array<{
    personId?: string | null;
    names?: string[];
    name?: string | null;
  }>;
  targetParticipants?: Array<{
    personId?: string | null;
    names?: string[];
    name?: string | null;
    fromMismatchedMerge?: boolean;
  }>;
  strictAutoPromotion?: boolean;
}): boolean {
  const {
    candidate,
    data,
    targetEvent,
    targetCity,
    targetCountry,
    targetVenue,
    targetVenueId,
    candidateCity,
    candidateCountry,
    candidateVenue,
    candidateVenueId,
    candidateParticipants,
    targetParticipants,
    strictAutoPromotion = false,
  } = params;

  const candDateRaw =
    (typeof data?.startDate === "string" && data.startDate.trim()) ||
    (candidate.suggestedDate || "").trim();
  const candDate = candDateRaw.slice(0, 10);
  const targetDate = (targetEvent.startDate || "").trim().slice(0, 10);
  if (!candDate || !targetDate || candDate !== targetDate) {
    return false;
  }

  // Reject incompatible specific event types before lexical or deduplication agreement
  const candEventType = (typeof data?.eventType === "string" ? data.eventType : "").trim().toLowerCase();
  const targetEventType = (targetEvent.eventType || "").trim().toLowerCase();
  if (
    candEventType &&
    targetEventType &&
    !GENERIC_EVENT_TYPES.has(candEventType) &&
    !GENERIC_EVENT_TYPES.has(targetEventType) &&
    candEventType !== targetEventType
  ) {
    return false;
  }

  const candCityNorm = normalizeCandidateMatchCity(
    candidateCity ?? extractCandidateCity(data, candidate.suggestedPlace)
  );
  const targetCityNorm = normalizeCandidateMatchCity(targetCity);
  if (candCityNorm && targetCityNorm) {
    if (
      candCityNorm !== targetCityNorm &&
      !candCityNorm.includes(targetCityNorm) &&
      !targetCityNorm.includes(candCityNorm)
    ) {
      return false;
    }
  } else if (strictAutoPromotion) {
    return false;
  }

  const candCountryNorm = normalizeMatchCountry(
    candidateCountry ??
      (typeof data?.country === "string" ? data.country : extractCandidateCountry(candidate.suggestedPlace))
  );
  const targetCountryNorm = normalizeMatchCountry(targetCountry);
  if (candCountryNorm && targetCountryNorm && candCountryNorm !== targetCountryNorm) {
    return false;
  }

  const rawCandVenue =
    candidateVenue ??
    (typeof data?.venue === "string" ? data.venue : extractCandidateVenue(candidate.suggestedPlace));
  const candVenueNorm = normalizeSpecificVenue(rawCandVenue, candCityNorm);
  const targetVenueNorm = normalizeSpecificVenue(targetVenue, targetCityNorm);
  const candVenueIdNorm = (candidateVenueId || "").trim();
  const targetVenueIdNorm = (targetVenueId || "").trim();

  let venuesMatch = false;
  if (candVenueIdNorm && targetVenueIdNorm) {
    venuesMatch = candVenueIdNorm === targetVenueIdNorm;
    if (!venuesMatch) {
      return false;
    }
  } else if (candVenueNorm && targetVenueNorm) {
    const candVenueKey = resolveCanonicalVenueKey(rawCandVenue, candCityNorm);
    const targetVenueKey = resolveCanonicalVenueKey(targetVenue, targetCityNorm);
    venuesMatch = Boolean(candVenueKey && targetVenueKey && candVenueKey === targetVenueKey);
    if (!venuesMatch) {
      return false;
    }
  }

  const candIdentities = Array.isArray(candidateParticipants)
    ? candidateParticipants
        .map((p) => {
          const names = new Set<string>(
            (p.names || []).map((n) => normalizeCandidateParticipantName(n)).filter(Boolean)
          );
          if (p.name) {
            const norm = normalizeCandidateParticipantName(p.name);
            if (norm) names.add(norm);
          }
          return {
            personId: p.personId || null,
            names: Array.from(names),
          };
        })
        .filter((p) => p.personId || p.names.length > 0)
    : (() => {
        let parsedSuggestedParticipants: Array<{ personId?: string | null; name?: string }> = [];
        if (typeof candidate.suggestedParticipants === "string" && candidate.suggestedParticipants.trim()) {
          try {
            const parsed = JSON.parse(candidate.suggestedParticipants);
            if (Array.isArray(parsed)) parsedSuggestedParticipants = parsed;
          } catch {
            parsedSuggestedParticipants = [];
          }
        }
        const rawCandParticipants = Array.isArray(data?.participants)
          ? (data.participants as Array<{ personId?: string | null; name?: string }>)
          : parsedSuggestedParticipants;
        return rawCandParticipants
          .filter((p) => p && typeof p.name === "string" && p.name.trim())
          .map((p) => {
            const resolvedId = p.personId || resolveEntity(p.name!).personId || null;
            const normName = normalizeCandidateParticipantName(p.name);
            return {
              personId: resolvedId,
              names: normName ? [normName] : [],
            };
          });
      })();
  const targetIdentities = (targetParticipants || [])
    .filter((p) => !p.fromMismatchedMerge)
    .map((p) => {
      const names = new Set<string>(
        (p.names || [])
          .map((n) => normalizeCandidateParticipantName(n))
          .filter(Boolean)
      );
      if (p.name) {
        const norm = normalizeCandidateParticipantName(p.name);
        if (norm) names.add(norm);
      }
      return {
        personId: p.personId || null,
        names: Array.from(names),
      };
    })
    .filter((p) => p.personId || p.names.length > 0);

  let hasParticipantOverlap = false;
  if (candIdentities.length > 0 && targetIdentities.length > 0) {
    hasParticipantOverlap = candIdentities.some((candP) =>
      targetIdentities.some((tgtP) => {
        if (candP.personId && tgtP.personId) {
          return candP.personId === tgtP.personId;
        }
        return candP.names.some((cn) => tgtP.names.includes(cn));
      })
    );
    if (!hasParticipantOverlap) {
      return false;
    }
  }

  const candTitle =
    (typeof data?.title === "string" && data.title.trim()) ||
    (candidate.suggestedTitle || "").trim();
  const candSummary = typeof data?.summary === "string" ? data.summary.trim() : "";
  const targetTitle = (targetEvent.title || "").trim();
  const targetSummary = (targetEvent.summary || "").trim();

  const titleSim = candTitle && targetTitle ? tokenSimilarity(candTitle, targetTitle) : 0;
  const summarySim = candSummary && targetSummary ? tokenSimilarity(candSummary, targetSummary) : 0;
  const exactTitleMatch = Boolean(candTitle && targetTitle && candTitle.toLowerCase() === targetTitle.toLowerCase());

  if (strictAutoPromotion) {
    return (
      exactTitleMatch ||
      titleSim >= 0.6 ||
      (titleSim >= 0.5 && hasParticipantOverlap && venuesMatch)
    );
  }

  const hasLexicalAgreement = Math.max(titleSim, summarySim) >= 0.2 || exactTitleMatch;
  const hasVerifiedDedupMatch =
    candidate.duplicateMatchId === targetEvent.id &&
    (candidate.duplicateSimilarity ?? 0) >= 0.7;

  return hasLexicalAgreement || hasVerifiedDedupMatch;
}
