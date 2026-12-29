import { createHash } from "node:crypto";
import { resolveCanonicalCountryName, resolveVenueMetadata } from "@/lib/rewind/places";
import { tokenSimilarity } from "./deduplicate";
import { isStrictIdentityResolution, resolveEntity } from "./resolve";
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

export const EMPTY_BODY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
export const EMPTY_SHA256_HEX = EMPTY_BODY_SHA256;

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

export function normalizeHttpResourceLocator(value?: string | null): string | null {
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    // Strip URL fragments so citation anchors (#section-2) match fragment-free Response.url
    parsed.hash = "";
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
    const norm = normalizeHttpResourceLocator(value);
    if (norm) target.add(norm);
    return;
  }
  for (const item of value) {
    const norm = normalizeHttpResourceLocator(item);
    if (norm) target.add(norm);
  }
}

export function isValidatedLocatorRedirect(
  requestedUrl: string,
  finalUrl: string,
  extraMappings?: LocatorRedirectMappings
): boolean {
  const normReq = normalizeHttpResourceLocator(requestedUrl);
  const normFinal = normalizeHttpResourceLocator(finalUrl);
  if (!normReq || !normFinal) return false;

  const allowedDestinations = new Set<string>(VALIDATED_LOCATOR_REDIRECT_MAPPINGS.get(normReq) || []);
  for (const [k, dests] of VALIDATED_LOCATOR_REDIRECT_MAPPINGS.entries()) {
    if (normalizeHttpResourceLocator(k) === normReq) {
      addMappedDestinations(allowedDestinations, dests);
    }
  }
  if (extraMappings) {
    if (extraMappings instanceof Map || typeof (extraMappings as ReadonlyMap<string, unknown>).get === "function") {
      const map = extraMappings as ReadonlyMap<string, string | readonly string[] | ReadonlySet<string>>;
      addMappedDestinations(allowedDestinations, map.get(normReq));
      addMappedDestinations(allowedDestinations, map.get(requestedUrl));
      for (const [k, dests] of map.entries()) {
        if (normalizeHttpResourceLocator(k) === normReq) {
          addMappedDestinations(allowedDestinations, dests);
        }
      }
    } else {
      const rec = extraMappings as Record<string, string | readonly string[]>;
      addMappedDestinations(allowedDestinations, rec[normReq]);
      addMappedDestinations(allowedDestinations, rec[requestedUrl]);
      for (const [k, dests] of Object.entries(rec)) {
        if (normalizeHttpResourceLocator(k) === normReq) {
          addMappedDestinations(allowedDestinations, dests);
        }
      }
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
    [normalizeHttpResourceLocator(source.url), normalizeHttpResourceLocator(source.archiveUrl)].filter(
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
    if (typeof status !== "number" || status < 200 || status >= 300 || status === 204 || status === 205) {
      return false;
    }
    const hash = typeof fetchRec.sha256 === "string" ? fetchRec.sha256.trim().toLowerCase() : "";
    if (!SHA256_HEX_RE.test(hash) || hash === EMPTY_BODY_SHA256) {
      return false;
    }
    if (typeof fetchRec.rawContent === "string") {
      if (fetchRec.rawContent.trim().length === 0) {
        return false;
      }
      const computed = createHash("sha256").update(fetchRec.rawContent).digest("hex");
      if (computed !== hash) {
        return false;
      }
    }
    const fetchLocator = normalizeHttpResourceLocator(fetchRec.url);
    if (!fetchLocator) {
      return false;
    }
    if (allowedLocators.has(fetchLocator)) {
      return true;
    }
    const requestedLocator = normalizeHttpResourceLocator(fetchRec.requestedUrl);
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

function isPrivateOrBlockedHostname(hostnameRaw: string): boolean {
  const host = hostnameRaw.replace(/^\[|\]$/g, "").toLowerCase().trim();
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host === "0.0.0.0" || host === "::" || host === "::1") {
    return true;
  }
  const ipv4MappedMatch = host.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  const ipv4 = ipv4MappedMatch ? ipv4MappedMatch[1] : host;
  const v4 = ipv4.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  // IPv6 private/link-local/ULA/mapped ranges
  if (host.includes(":")) {
    if (host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("::ffff:")) {
      return true;
    }
  }
  return false;
}

function assertSafePublicHttpUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    if (isPrivateOrBlockedHostname(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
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
  timeoutMs = 15_000,
  maxBytes = 8 * 1024 * 1024
): Promise<SourceFetchResult | null> {
  const normalizedUrl = normalizeHttpLocator(url);
  const resourceUrl = normalizeHttpResourceLocator(url);
  if (!normalizedUrl || !resourceUrl) return null;
  if (!assertSafePublicHttpUrl(resourceUrl)) return null;
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);
  if (typeof (timeoutHandle as { unref?: () => void }).unref === "function") {
    (timeoutHandle as { unref: () => void }).unref();
  }
  try {
    const MAX_REDIRECTS = 5;
    let currentUrl = resourceUrl;
    let res!: Response;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!assertSafePublicHttpUrl(currentUrl)) return null;
      res = await runWithAbortDeadline(controller.signal, () =>
        fetchImpl(currentUrl, {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
        })
      );
      if (res.status >= 300 && res.status < 400) {
        const locationHeader = res.headers?.get?.("location");
        if (!locationHeader || hop === MAX_REDIRECTS) break;
        let nextUrl: string;
        try {
          nextUrl = new URL(locationHeader, currentUrl).toString();
        } catch {
          return null;
        }
        const safeNext = assertSafePublicHttpUrl(nextUrl);
        if (!safeNext) return null;
        await res.body?.cancel?.().catch(() => {});
        currentUrl = normalizeHttpResourceLocator(safeNext) || safeNext;
        continue;
      }
      break;
    }
    const bodyBuf = await runWithAbortDeadline(controller.signal, async () => {
      const contentLengthHeader = res.headers?.get?.("content-length");
      if (contentLengthHeader) {
        const declaredLen = Number(contentLengthHeader);
        if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
          controller.abort();
          await res.body?.cancel?.().catch(() => {});
          throw new Error(`Source response exceeded max decoded size (${maxBytes} bytes)`);
        }
      }
      if (res.body && typeof res.body.getReader === "function") {
        const reader = res.body.getReader();
        const chunks: Uint8Array[] = [];
        let totalBytes = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value) continue;
            totalBytes += value.byteLength;
            if (totalBytes > maxBytes) {
              controller.abort();
              await reader.cancel().catch(() => {});
              throw new Error(`Source response exceeded max decoded size (${maxBytes} bytes)`);
            }
            chunks.push(value);
          }
        } finally {
          reader.releaseLock();
        }
        return Buffer.concat(chunks, totalBytes);
      }
      if (typeof res.arrayBuffer === "function") {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.byteLength > maxBytes) {
          throw new Error(`Source response exceeded max decoded size (${maxBytes} bytes)`);
        }
        return buf;
      }
      const txtBuf = Buffer.from(await res.text(), "utf8");
      if (txtBuf.byteLength > maxBytes) {
        throw new Error(`Source response exceeded max decoded size (${maxBytes} bytes)`);
      }
      return txtBuf;
    });
    const sha256 = createHash("sha256").update(bodyBuf).digest("hex");
    const finalLocator = normalizeHttpResourceLocator(res.url) || resourceUrl;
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
  const cleaned = (city || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || cleaned === "unknown" || cleaned === "unknown city") return "";
  return cleaned;
}

function normalizeCandidateParticipantName(name?: string | null): string {
  return (name || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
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
  const cleaned = (raw || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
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

const GENERIC_SUBVENUE_PLACEHOLDERS = new Set(["", "unknown", "unspecified", "general", "main"]);

function normalizeSubvenueValue(raw?: string | null): string {
  const norm = (raw || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^the\s+/, "");
  return GENERIC_SUBVENUE_PLACEHOLDERS.has(norm) ? "" : norm;
}

function canonicalizeSubvenue(
  subRaw: string | null | undefined,
  meta: ReturnType<typeof resolveVenueMetadata>
): string {
  const norm = normalizeSubvenueValue(subRaw);
  if (!norm) return "";
  const areas = meta?.venueAreas || [];
  let bestAreaId = "";
  let bestLen = -1;
  for (const area of areas) {
    const areaNorm = normalizeSubvenueValue(area.name);
    if (!areaNorm) continue;
    if (norm === areaNorm || norm.includes(areaNorm) || areaNorm.includes(norm)) {
      if (areaNorm.length > bestLen) {
        bestLen = areaNorm.length;
        bestAreaId = area.id;
      }
    }
  }
  return bestAreaId || norm;
}

function extractParenthesizedRoomQualifier(
  raw: string | null | undefined,
  meta: ReturnType<typeof resolveVenueMetadata>
): string {
  if (!raw || typeof raw !== "string") return "";
  const matches = Array.from(raw.matchAll(/\(([^)]+)\)/g));
  if (matches.length === 0) return "";
  const areaNames = new Set((meta?.venueAreas || []).map((a) => normalizeSubvenueValue(a.name)));
  const canonicalNorm = normalizeSubvenueValue(meta?.canonicalVenue);
  const kept: string[] = [];
  for (const m of matches) {
    const inner = normalizeSubvenueValue(m[1]);
    if (!inner) continue;
    if (!areaNames.has(inner) && canonicalNorm && resolveVenueMetadata(m[1])?.canonicalVenue === meta?.canonicalVenue) {
      continue;
    }
    kept.push(canonicalizeSubvenue(m[1], meta));
  }
  return kept.filter(Boolean).join(" ");
}

export function resolveVenueIdentity(
  rawVenue?: string | null,
  rawSubvenue?: string | null,
  cityNorm?: string
): { venueKey: string; subvenueKey: string; meta: ReturnType<typeof resolveVenueMetadata> } {
  const raw = (rawVenue || "").trim();
  const norm = normalizeSpecificVenue(raw, cityNorm);
  let meta: ReturnType<typeof resolveVenueMetadata> = raw ? resolveVenueMetadata(raw) : null;
  let dashSplitParts: string[] = [];
  if (raw) {
    dashSplitParts = raw.split(/\s+[—–-]\s+/).map((p) => p.trim()).filter(Boolean);
    if (!meta && dashSplitParts.length >= 2) {
      for (const part of dashSplitParts) {
        const partMeta = resolveVenueMetadata(part);
        if (partMeta) {
          meta = partMeta;
          break;
        }
      }
    }
    if (!meta && raw.includes(",")) {
      for (const part of raw.split(",").map((p) => p.trim()).filter(Boolean)) {
        const partMeta = resolveVenueMetadata(part);
        if (partMeta) {
          meta = partMeta;
          break;
        }
      }
    }
  }

  let venueKey = "";
  if (meta?.canonicalVenue) {
    venueKey = normalizeSpecificVenue(meta.canonicalVenue).replace(/^the\s+/, "");
  } else if (norm) {
    const strippedParens = raw.replace(/\([^)]*\)/g, " ");
    const basePart = dashSplitParts.length >= 2 ? dashSplitParts[0] : strippedParens;
    venueKey = normalizeSpecificVenue(basePart, cityNorm).replace(/^the\s+/, "") || norm.replace(/^the\s+/, "");
  }

  let subvenueKey = "";
  const explicitSub = normalizeSubvenueValue(rawSubvenue);
  if (explicitSub) {
    subvenueKey = canonicalizeSubvenue(rawSubvenue, meta);
  } else if (raw) {
    const rawNorm = normalizeSubvenueValue(raw);
    const areas = meta?.venueAreas || [];
    let bestAreaId = "";
    let bestLen = -1;
    for (const area of areas) {
      const areaNorm = normalizeSubvenueValue(area.name);
      if (areaNorm && rawNorm.includes(areaNorm) && areaNorm.length > bestLen) {
        bestLen = areaNorm.length;
        bestAreaId = area.id;
      }
    }
    if (bestAreaId) {
      subvenueKey = bestAreaId;
    } else if (dashSplitParts.length >= 2) {
      const buildingNorm = normalizeSpecificVenue(meta?.canonicalVenue || dashSplitParts[0]).replace(/^the\s+/, "");
      const candidateParts = dashSplitParts.filter(
        (p) => normalizeSpecificVenue(p).replace(/^the\s+/, "") !== buildingNorm
      );
      if (candidateParts.length > 0) {
        subvenueKey = canonicalizeSubvenue(candidateParts.join(" "), meta);
      }
    } else {
      subvenueKey = extractParenthesizedRoomQualifier(raw, meta);
    }
  }

  return { venueKey, subvenueKey, meta };
}

interface TemporalBoundsInput {
  startDate?: string | null;
  endDate?: string | null;
  temporalPrecision?: string | null;
  localStartTime?: string | null;
  localEndTime?: string | null;
  utcStartTime?: string | null;
  utcEndTime?: string | null;
  utcOffsetSeconds?: number | null;
}

function parseCalendarSpan(startRaw?: string | null, endRaw?: string | null): {
  startDay: string;
  endDay: string;
  isCoarse: boolean;
} | null {
  const s = (startRaw || "").trim();
  if (!s) return null;

  const parseDateToken = (raw: string, isEnd: boolean): { day: string; coarse: boolean } | null => {
    const ymd = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymd) {
      return { day: `${ymd[1]}-${ymd[2]}-${ymd[3]}`, coarse: false };
    }
    const ym = raw.match(/^(\d{4})-(\d{2})$/);
    if (ym) {
      const year = Number(ym[1]);
      const month = Number(ym[2]);
      if (month < 1 || month > 12) return null;
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      return {
        day: isEnd ? `${ym[1]}-${ym[2]}-${String(lastDay).padStart(2, "0")}` : `${ym[1]}-${ym[2]}-01`,
        coarse: true,
      };
    }
    const y = raw.match(/^(\d{4})$/);
    if (y) {
      return { day: isEnd ? `${y[1]}-12-31` : `${y[1]}-01-01`, coarse: true };
    }
    return null;
  };

  const startParsed = parseDateToken(s, false);
  if (!startParsed) return null;
  const endToken = endRaw ? parseDateToken(endRaw.trim(), true) : parseDateToken(s, true);
  const endDay = endToken && endToken.day >= startParsed.day ? endToken.day : startParsed.day;
  return {
    startDay: startParsed.day,
    endDay,
    isCoarse: startParsed.coarse || Boolean(endToken?.coarse),
  };
}

function hasExplicitTimeOfDay(raw?: string | null): boolean {
  return typeof raw === "string" && /T\d{2}:\d{2}/.test(raw);
}

function hasTimezoneDesignator(raw?: string | null): boolean {
  return typeof raw === "string" && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw.trim());
}

function parseUtcEpochInterval(bounds: TemporalBoundsInput): { startMs: number; endMs: number } | null {
  const parseTimestampMs = (raw?: string | null, isEnd = false): { ms: number; isMinutePrecision: boolean } | null => {
    if (!raw || typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!hasExplicitTimeOfDay(trimmed) || !hasTimezoneDesignator(trimmed)) return null;
    const ms = Date.parse(trimmed);
    if (Number.isNaN(ms)) return null;
    const hasSeconds = /T\d{2}:\d{2}:\d{2}/.test(trimmed);
    return {
      ms: isEnd && !hasSeconds ? ms + 59_999 : ms,
      isMinutePrecision: !hasSeconds,
    };
  };

  const parseNaiveWithOffset = (
    dateStr?: string | null,
    timeStr?: string | null,
    offsetSec?: number | null,
    isEnd = false
  ): { ms: number; isMinutePrecision: boolean } | null => {
    if (typeof offsetSec !== "number" || !Number.isFinite(offsetSec)) return null;
    const dayMatch = (dateStr || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    const tStr = (timeStr || "").trim();
    const hmMatch = tStr.match(/^(?:.*T)?(\d{2}):(\d{2})(?::(\d{2}))?/);
    if (!dayMatch || !hmMatch) return null;
    const [, y, mo, d] = dayMatch;
    const [, h, mi, sec] = hmMatch;
    const utcGuess = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), sec ? Number(sec) : 0);
    const ms = utcGuess - offsetSec * 1000;
    return {
      ms: isEnd && !sec ? ms + 59_999 : ms,
      isMinutePrecision: !sec,
    };
  };

  const selectedStart =
    parseTimestampMs(bounds.utcStartTime, false) ??
    parseTimestampMs(bounds.startDate, false) ??
    parseNaiveWithOffset(bounds.startDate, bounds.localStartTime || bounds.startDate, bounds.utcOffsetSeconds, false);
  if (selectedStart === null) return null;

  const selectedEnd =
    parseTimestampMs(bounds.utcEndTime, true) ??
    parseTimestampMs(bounds.endDate, true) ??
    parseNaiveWithOffset(bounds.endDate || bounds.startDate, bounds.localEndTime || bounds.endDate, bounds.utcOffsetSeconds, true);

  const startMs = selectedStart.ms;
  const endMs = selectedEnd?.ms ?? null;
  const effectiveEndMs =
    endMs !== null && endMs >= startMs
      ? endMs
      : selectedStart.isMinutePrecision
        ? startMs + 59_999
        : startMs;

  return {
    startMs,
    endMs: effectiveEndMs,
  };
}

function parseLocalWallClockSeconds(bounds: TemporalBoundsInput): { day: string; startSec: number; endSec: number } | null {
  const dayMatch = (bounds.startDate || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!dayMatch) return null;
  const day = `${dayMatch[1]}-${dayMatch[2]}-${dayMatch[3]}`;

  const parseSec = (raw?: string | null, isEnd = false): { sec: number; isMinutePrecision: boolean } | null => {
    if (!raw || typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (trimmed.includes("T") && hasTimezoneDesignator(trimmed)) return null;
    const match = trimmed.match(/^(?:.*T)?(\d{2}):(\d{2})(?::(\d{2}))?$/);
    if (!match) return null;
    const h = Number(match[1]);
    const m = Number(match[2]);
    const s = match[3] ? Number(match[3]) : 0;
    if (h > 23 || m > 59 || s > 59) return null;
    const base = h * 3600 + m * 60 + s;
    return {
      sec: isEnd && !match[3] ? base + 59.999 : base,
      isMinutePrecision: !match[3],
    };
  };

  const selectedStartSec = parseSec(bounds.localStartTime, false) ?? parseSec(bounds.startDate, false);
  if (selectedStartSec === null) return null;

  const endDayMatch = (bounds.endDate || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  const sameEndDay = !endDayMatch || `${endDayMatch[1]}-${endDayMatch[2]}-${endDayMatch[3]}` === day;
  const selectedEndSec = sameEndDay
    ? (parseSec(bounds.localEndTime, true) ?? parseSec(bounds.endDate, true))
    : { sec: 86399, isMinutePrecision: false };

  const startSec = selectedStartSec.sec;
  const endSec = selectedEndSec?.sec ?? null;
  const effectiveEndSec =
    endSec !== null && endSec >= startSec
      ? endSec
      : selectedStartSec.isMinutePrecision
        ? startSec + 59.999
        : startSec;

  return {
    day,
    startSec,
    endSec: effectiveEndSec,
  };
}

function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  if (aEnd > aStart && bEnd > bStart) {
    return aStart < bEnd && bStart < aEnd;
  }
  return aStart <= bEnd && bStart <= aEnd;
}

export function areEventTemporalBoundsCompatible(
  candBounds: TemporalBoundsInput,
  targetBounds: TemporalBoundsInput,
  strictAutoPromotion = false
): boolean {
  const candSpan = parseCalendarSpan(candBounds.startDate, candBounds.endDate);
  const targetSpan = parseCalendarSpan(targetBounds.startDate, targetBounds.endDate);
  if (!candSpan || !targetSpan) return false;

  if (strictAutoPromotion && candSpan.isCoarse !== targetSpan.isCoarse) {
    return false;
  }

  if (candSpan.startDay > targetSpan.endDay || targetSpan.startDay > candSpan.endDay) {
    return false;
  }

  const candUtc = parseUtcEpochInterval(candBounds);
  const targetUtc = parseUtcEpochInterval(targetBounds);
  if (candUtc && targetUtc) {
    return intervalsOverlap(candUtc.startMs, candUtc.endMs, targetUtc.startMs, targetUtc.endMs);
  }

  const candLocal = parseLocalWallClockSeconds(candBounds);
  const targetLocal = parseLocalWallClockSeconds(targetBounds);
  if (candLocal && targetLocal && candLocal.day === targetLocal.day) {
    return intervalsOverlap(candLocal.startSec, candLocal.endSec, targetLocal.startSec, targetLocal.endSec);
  }

  return true;
}

const CORROBORATION_STOPWORDS = new Set([
  "about", "after", "against", "among", "between", "could", "during", "first",
  "from", "government", "house", "official", "other", "parliament", "parliamentary",
  "president", "prime", "minister", "record", "regarding", "report", "secretary",
  "session", "since", "state", "statement", "statements", "their", "there", "these",
  "those", "through", "transcript", "under", "united", "where", "which", "while", "would",
]);

/**
 * Verifies that a fetched HTTP document body actually corroborates the candidate event's
 * identifying facts (and supplied rawText excerpt, if any) rather than allowing an
 * unrelated fetched document paired with caller-supplied candidate metadata to certify an event.
 */
const MONTH_NAME_MAP: Record<string, string> = {
  jan: "01", january: "01",
  feb: "02", february: "02",
  mar: "03", march: "03",
  apr: "04", april: "04",
  may: "05",
  jun: "06", june: "06",
  jul: "07", july: "07",
  aug: "08", august: "08",
  sep: "09", sept: "09", september: "09",
  oct: "10", october: "10",
  nov: "11", november: "11",
  dec: "12", december: "12",
};

const ciWord = (word: string) =>
  word.replace(/[a-z]/gi, (ch) => `[${ch.toUpperCase()}${ch.toLowerCase()}]`);
const ROOM_MODIFIERS_PAT = ["committee", "conference", "briefing", "hearing", "press"].map(ciWord).join("|");
const ROOM_KINDS_PAT = ["room", "hall", "chamber", "salon", "studio", "gallery"].map(ciWord).join("|");
const ROOM_DESIGNATOR_RE = new RegExp(
  `\\b((?:(?:${ROOM_MODIFIERS_PAT})\\s+)?(?:${ROOM_KINDS_PAT}))\\s+([A-Z]|\\d[A-Za-z0-9-]*|[A-Za-z]\\d[A-Za-z0-9-]*|I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)\\b`,
  "g"
);
const MONTH_NAME_PATTERN =
  "(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)";
const INCIDENTAL_BEFORE_DATE_RE = /\b(?:since|before|after|prior\s+to|following|until|through|between|from|recall(?:ing)?|refer(?:ring)?\s+to|amend(?:ed|ing)?|adopted\s+on|signed\s+on|passed\s+on|enacted\s+on|earlier\s+on|back\s+on)\s+$/;
const RANGE_INCIDENTAL_BEFORE_DATE_RE = /\b(?:since|before|after|prior\s+to|following|until|through|between|recall(?:ing)?|refer(?:ring)?\s+to|amend(?:ed|ing)?|adopted\s+on|signed\s+on|passed\s+on|enacted\s+on|earlier\s+on|back\s+on)\s+$/;
const DETERMINER_BEFORE_DATE_RE = /\b(?:the|that|this|its|his|her|their|previous|earlier|prior)\s+$/;
const INCIDENTAL_AFTER_DATE_RE = /^\s+(?:vote|ballot|motion|resolution|bill|act|treaty|accord|agreement|referendum|election|attack|ceasefire|ruling|judgment|order|report|letter|memorandum|declaration|summit|decision|debate)\b/;

interface ExtractedDateRange {
  startDay: string;
  endDay: string;
  start: number;
  end: number;
}

function toValidIsoDate(yearRaw: string, monthRaw: string, dayRaw: string): string | null {
  const year = Number(yearRaw);
  const month = /^\d+$/.test(monthRaw)
    ? Number(monthRaw)
    : Number(MONTH_NAME_MAP[monthRaw.toLowerCase()] || "");
  const day = Number(dayRaw);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function extractExplicitDateRangesAndAllDates(normalizedBody: string): {
  allDates: Set<string>;
  ranges: ExtractedDateRange[];
} {
  const allDates = new Set<string>();
  const ranges: ExtractedDateRange[] = [];
  const seenRangeKeys = new Set<string>();
  const registerRange = (startDay: string | null, endDay: string | null, start: number, end: number) => {
    if (!startDay || !endDay || endDay < startDay) return;
    allDates.add(startDay);
    allDates.add(endDay);
    const key = `${startDay}|${endDay}|${start}|${end}`;
    if (!seenRangeKeys.has(key)) {
      seenRangeKeys.add(key);
      ranges.push({ startDay, endDay, start, end });
    }
  };

  const rangeSep = "(?:\\s*[-–—]\\s*|\\s+(?:to|through|until)\\s+)";

  // 1. ISO date ranges (e.g. 2024-07-04 to 2024-07-06 or 2024-07-04/2024-07-06)
  for (const m of normalizedBody.matchAll(
    /\b((?:18|19|20)\d{2})-(\d{2})-(\d{2})(?:\s*[-–—/]\s*|\s+(?:to|through|until)\s+)((?:18|19|20)\d{2})-(\d{2})-(\d{2})\b/g
  )) {
    if (m.index !== undefined) {
      registerRange(
        toValidIsoDate(m[1], m[2], m[3]),
        toValidIsoDate(m[4], m[5], m[6]),
        m.index,
        m.index + m[0].length
      );
    }
  }

  // 2. Shorthand same-month MDY ranges (e.g. July 4–6, 2024)
  for (const m of normalizedBody.matchAll(
    new RegExp(
      `\\b${MONTH_NAME_PATTERN}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?${rangeSep}(\\d{1,2})(?:st|nd|rd|th)?,?\\s+((?:18|19|20)\\d{2})\\b`,
      "g"
    )
  )) {
    if (m.index !== undefined) {
      registerRange(
        toValidIsoDate(m[4], m[1], m[2]),
        toValidIsoDate(m[4], m[1], m[3]),
        m.index,
        m.index + m[0].length
      );
    }
  }

  // 3. Shorthand same-month DMY ranges (e.g. 4–6 July 2024)
  for (const m of normalizedBody.matchAll(
    new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th)?${rangeSep}(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_NAME_PATTERN}\\.?,?\\s+((?:18|19|20)\\d{2})\\b`,
      "g"
    )
  )) {
    if (m.index !== undefined) {
      registerRange(
        toValidIsoDate(m[4], m[3], m[1]),
        toValidIsoDate(m[4], m[3], m[2]),
        m.index,
        m.index + m[0].length
      );
    }
  }

  // 4. Cross-month MDY ranges (e.g. June 29 – July 2, 2024)
  for (const m of normalizedBody.matchAll(
    new RegExp(
      `\\b${MONTH_NAME_PATTERN}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?${rangeSep}${MONTH_NAME_PATTERN}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+((?:18|19|20)\\d{2})\\b`,
      "g"
    )
  )) {
    if (m.index !== undefined) {
      registerRange(
        toValidIsoDate(m[5], m[1], m[2]),
        toValidIsoDate(m[5], m[3], m[4]),
        m.index,
        m.index + m[0].length
      );
    }
  }

  // 5. Cross-month DMY ranges (e.g. 29 June – 2 July 2024)
  for (const m of normalizedBody.matchAll(
    new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_NAME_PATTERN}\\.?${rangeSep}(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_NAME_PATTERN}\\.?,?\\s+((?:18|19|20)\\d{2})\\b`,
      "g"
    )
  )) {
    if (m.index !== undefined) {
      registerRange(
        toValidIsoDate(m[5], m[2], m[1]),
        toValidIsoDate(m[5], m[4], m[3]),
        m.index,
        m.index + m[0].length
      );
    }
  }

  // 6. Named full-date ranges (e.g. July 4, 2024 to July 6, 2024)
  const monthNameNonCap = MONTH_NAME_PATTERN.replace(/^\(/, "(?:");
  const namedDateToken = `(?:${monthNameNonCap}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+(?:18|19|20)\\d{2}|\\d{1,2}(?:st|nd|rd|th)?\\s+${monthNameNonCap}\\.?,?\\s+(?:18|19|20)\\d{2})`;
  const parseNamedDateToken = (token: string): string | null => {
    const mdy = token.match(
      new RegExp(`^${MONTH_NAME_PATTERN}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+((?:18|19|20)\\d{2})$`)
    );
    if (mdy) return toValidIsoDate(mdy[3], mdy[1], mdy[2]);
    const dmy = token.match(
      new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_NAME_PATTERN}\\.?,?\\s+((?:18|19|20)\\d{2})$`)
    );
    if (dmy) return toValidIsoDate(dmy[3], dmy[2], dmy[1]);
    return null;
  };
  for (const m of normalizedBody.matchAll(
    new RegExp(`\\b(${namedDateToken})${rangeSep}(${namedDateToken})\\b`, "g")
  )) {
    if (m.index !== undefined) {
      registerRange(
        parseNamedDateToken(m[1]),
        parseNamedDateToken(m[2]),
        m.index,
        m.index + m[0].length
      );
    }
  }

  // Also collect all standalone full dates
  for (const m of normalizedBody.matchAll(/\b((?:18|19|20)\d{2})-(\d{2})-(\d{2})\b/g)) {
    const d = toValidIsoDate(m[1], m[2], m[3]);
    if (d) allDates.add(d);
  }
  for (const m of normalizedBody.matchAll(
    new RegExp(`\\b${MONTH_NAME_PATTERN}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+((?:18|19|20)\\d{2})\\b`, "g")
  )) {
    const d = toValidIsoDate(m[3], m[1], m[2]);
    if (d) allDates.add(d);
  }
  for (const m of normalizedBody.matchAll(
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_NAME_PATTERN}\\.?,?\\s+((?:18|19|20)\\d{2})\\b`, "g")
  )) {
    const d = toValidIsoDate(m[3], m[2], m[1]);
    if (d) allDates.add(d);
  }

  return { allDates, ranges };
}

function extractExplicitDatesWithAttribution(normalizedBody: string): Set<string> {
  const occurrenceDates = new Set<string>();
  const { ranges } = extractExplicitDateRangesAndAllDates(normalizedBody);
  const nonIncidentalRanges: ExtractedDateRange[] = [];

  for (const range of ranges) {
    const beforeCtx = normalizedBody.slice(Math.max(0, range.start - 28), range.start);
    const afterCtx = normalizedBody.slice(range.end, Math.min(normalizedBody.length, range.end + 32));
    const isRangeIncidental =
      RANGE_INCIDENTAL_BEFORE_DATE_RE.test(beforeCtx) ||
      (DETERMINER_BEFORE_DATE_RE.test(beforeCtx) && INCIDENTAL_AFTER_DATE_RE.test(afterCtx));
    if (!isRangeIncidental) {
      nonIncidentalRanges.push(range);
      occurrenceDates.add(range.startDay);
      occurrenceDates.add(range.endDay);
    }
  }

  const isInsideNonIncidentalRange = (start: number, end: number) =>
    nonIncidentalRanges.some((r) => start >= r.start && end <= r.end);

  const matches: Array<{ date: string; start: number; end: number; incidental: boolean }> = [];
  const registerMatch = (date: string, start: number, end: number) => {
    if (isInsideNonIncidentalRange(start, end)) {
      matches.push({ date, start, end, incidental: false });
      return;
    }
    const beforeCtx = normalizedBody.slice(Math.max(0, start - 28), start);
    const afterCtx = normalizedBody.slice(end, Math.min(normalizedBody.length, end + 32));
    const isPhraseIncidental =
      INCIDENTAL_BEFORE_DATE_RE.test(beforeCtx) ||
      (DETERMINER_BEFORE_DATE_RE.test(beforeCtx) && INCIDENTAL_AFTER_DATE_RE.test(afterCtx));
    matches.push({ date, start, end, incidental: isPhraseIncidental });
  };

  for (const m of normalizedBody.matchAll(/\b((?:18|19|20)\d{2})-(\d{2})-(\d{2})\b/g)) {
    const d = toValidIsoDate(m[1], m[2], m[3]);
    if (d && m.index !== undefined) {
      registerMatch(d, m.index, m.index + m[0].length);
    }
  }
  for (const m of normalizedBody.matchAll(
    new RegExp(`\\b${MONTH_NAME_PATTERN}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+((?:18|19|20)\\d{2})\\b`, "g")
  )) {
    const d = toValidIsoDate(m[3], m[1], m[2]);
    if (d && m.index !== undefined) {
      registerMatch(d, m.index, m.index + m[0].length);
    }
  }
  for (const m of normalizedBody.matchAll(
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_NAME_PATTERN}\\.?,?\\s+((?:18|19|20)\\d{2})\\b`, "g")
  )) {
    const d = toValidIsoDate(m[3], m[2], m[1]);
    if (d && m.index !== undefined) {
      registerMatch(d, m.index, m.index + m[0].length);
    }
  }

  for (const entry of matches) {
    if (!entry.incidental) {
      occurrenceDates.add(entry.date);
    }
  }
  return occurrenceDates;
}

interface ClockObservation {
  startSec: number;
  endSec: number;
  hasExplicitRange: boolean;
  startEpochMs: number | null;
  endEpochMs: number | null;
}

function parseTzOffsetSeconds(tzRaw: string): number {
  const norm = tzRaw.trim().toUpperCase();
  if (norm === "Z" || norm === "UTC" || norm === "GMT") return 0;
  const m = norm.match(/^([+-])(\d{2}):?(\d{2})$/);
  if (!m) return 0;
  const sign = m[1] === "-" ? -1 : 1;
  return sign * (Number(m[2]) * 3600 + Number(m[3]) * 60);
}

function to24HourClock(hourRaw: string, meridiemRaw: string): number {
  const h = Number(hourRaw);
  const mer = meridiemRaw.toLowerCase().replace(/[^ap]/g, "");
  if (mer === "a") return h === 12 ? 0 : h;
  if (mer === "p") return h === 12 ? 12 : h + 12;
  return h;
}

function maskRangeWithSpaces(chars: string[], start: number, end: number): void {
  for (let i = start; i < end && i < chars.length; i++) {
    chars[i] = " ";
  }
}

function epochToUtcSecOfDay(ms: number): number {
  return (((ms % 86_400_000) + 86_400_000) % 86_400_000) / 1000;
}

function extractExplicitClocks(rawBody: string): {
  utcObs: ClockObservation[];
  localObs: ClockObservation[];
} {
  const utcObs: ClockObservation[] = [];
  const localObs: ClockObservation[] = [];
  const chars = rawBody.split("");

  const applyPass = (
    regex: RegExp,
    handler: (m: RegExpMatchArray) => void
  ) => {
    const snapshot = chars.join("");
    const spans: Array<[number, number]> = [];
    for (const m of snapshot.matchAll(regex)) {
      if (m.index === undefined) continue;
      handler(m);
      spans.push([m.index, m.index + m[0].length]);
    }
    for (const [s, e] of spans) {
      maskRangeWithSpaces(chars, s, e);
    }
  };

  const toUtcEpochMs = (
    dateStr: string,
    h: number,
    mi: number,
    sec: number,
    tzRaw: string,
    isEnd: boolean,
    hasSec: boolean
  ): number | null => {
    const dm = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!dm) return null;
    const offsetSec = parseTzOffsetSeconds(tzRaw);
    const ms =
      Date.UTC(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), h, mi, sec) - offsetSec * 1000;
    return isEnd && !hasSec ? ms + 59_999 : ms;
  };

  const modDaySec = (sec: number) => ((sec % 86_400) + 86_400) % 86_400;
  const tzPat = "(Z|UTC|GMT|[+-](?:[01]\\d|2[0-3]):?[0-5]\\d)";
  const rangeSep = "(?:\\s*[-–—]\\s*|\\s+(?:to|through|until)\\s+)";

  // Pass 1: ISO timezone-qualified timestamp ranges
  applyPass(
    new RegExp(
      `\\b((?:18|19|20)\\d{2}-\\d{2}-\\d{2})[T ]([01]\\d|2[0-3]):([0-5]\\d)(?::([0-5]\\d))?\\s*${tzPat}${rangeSep}((?:18|19|20)\\d{2}-\\d{2}-\\d{2})[T ]([01]\\d|2[0-3]):([0-5]\\d)(?::([0-5]\\d))?\\s*${tzPat}(?![a-z0-9])`,
      "gi"
    ),
    (m) => {
      const startEpochMs = toUtcEpochMs(
        m[1],
        Number(m[2]),
        Number(m[3]),
        m[4] ? Number(m[4]) : 0,
        m[5],
        false,
        Boolean(m[4])
      );
      const endEpochMs = toUtcEpochMs(
        m[6],
        Number(m[7]),
        Number(m[8]),
        m[9] ? Number(m[9]) : 0,
        m[10],
        true,
        Boolean(m[9])
      );
      if (startEpochMs !== null && endEpochMs !== null) {
        utcObs.push({
          startSec: epochToUtcSecOfDay(startEpochMs),
          endSec: epochToUtcSecOfDay(endEpochMs),
          hasExplicitRange: true,
          startEpochMs,
          endEpochMs,
        });
      }
    }
  );

  // Pass 2: Single ISO timezone-qualified timestamps
  applyPass(
    new RegExp(
      `\\b((?:18|19|20)\\d{2}-\\d{2}-\\d{2})[T ]([01]\\d|2[0-3]):([0-5]\\d)(?::([0-5]\\d))?\\s*${tzPat}(?![a-z0-9])`,
      "gi"
    ),
    (m) => {
      const startEpochMs = toUtcEpochMs(
        m[1],
        Number(m[2]),
        Number(m[3]),
        m[4] ? Number(m[4]) : 0,
        m[5],
        false,
        Boolean(m[4])
      );
      if (startEpochMs !== null) {
        const endEpochMs = m[4] ? startEpochMs : startEpochMs + 59_999;
        utcObs.push({
          startSec: epochToUtcSecOfDay(startEpochMs),
          endSec: epochToUtcSecOfDay(endEpochMs),
          hasExplicitRange: false,
          startEpochMs,
          endEpochMs,
        });
      }
    }
  );

  // Pass 3: Time-of-day ranges with trailing timezone
  applyPass(
    new RegExp(
      `(?<![\\d:.])([01]?\\d|2[0-3]):([0-5]\\d)(?::([0-5]\\d))?${rangeSep}([01]?\\d|2[0-3]):([0-5]\\d)(?::([0-5]\\d))?\\s*${tzPat}(?![a-z0-9])`,
      "gi"
    ),
    (m) => {
      const off = parseTzOffsetSeconds(m[7]);
      const startSec = modDaySec(Number(m[1]) * 3600 + Number(m[2]) * 60 + (m[3] ? Number(m[3]) : 0) - off);
      const endSecBase = modDaySec(Number(m[4]) * 3600 + Number(m[5]) * 60 + (m[6] ? Number(m[6]) : 0) - off);
      utcObs.push({
        startSec,
        endSec: m[6] ? endSecBase : endSecBase + 59.999,
        hasExplicitRange: true,
        startEpochMs: null,
        endEpochMs: null,
      });
    }
  );
  applyPass(
    new RegExp(
      `(?<![\\d:.])(1[0-2]|0?[1-9])(?::([0-5]\\d))?\\s*(a\\.?m\\.?|p\\.?m\\.?)?${rangeSep}(1[0-2]|0?[1-9])(?::([0-5]\\d))?\\s*(a\\.?m\\.?|p\\.?m\\.?)\\s*(UTC|GMT|Z)(?![a-z0-9])`,
      "gi"
    ),
    (m) => {
      const endMer = m[6];
      const startMer = m[3] || endMer;
      const startSec = modDaySec(to24HourClock(m[1], startMer) * 3600 + (m[2] ? Number(m[2]) : 0) * 60);
      const endSecBase = modDaySec(to24HourClock(m[4], endMer) * 3600 + (m[5] ? Number(m[5]) : 0) * 60);
      utcObs.push({
        startSec,
        endSec: endSecBase + 59.999,
        hasExplicitRange: true,
        startEpochMs: null,
        endEpochMs: null,
      });
    }
  );

  // Pass 4: Single time-of-day with timezone
  applyPass(
    new RegExp(
      `(?<![\\d:.])([01]?\\d|2[0-3]):([0-5]\\d)(?::([0-5]\\d))?\\s*${tzPat}(?![a-z0-9])`,
      "gi"
    ),
    (m) => {
      const off = parseTzOffsetSeconds(m[4]);
      const startSec = modDaySec(Number(m[1]) * 3600 + Number(m[2]) * 60 + (m[3] ? Number(m[3]) : 0) - off);
      utcObs.push({
        startSec,
        endSec: m[3] ? startSec : startSec + 59.999,
        hasExplicitRange: false,
        startEpochMs: null,
        endEpochMs: null,
      });
    }
  );
  applyPass(
    new RegExp(
      `(?<![\\d:.])(1[0-2]|0?[1-9])(?::([0-5]\\d))?\\s*(a\\.?m\\.?|p\\.?m\\.?)\\s*(UTC|GMT|Z)(?![a-z0-9])`,
      "gi"
    ),
    (m) => {
      const startSec = modDaySec(to24HourClock(m[1], m[3]) * 3600 + (m[2] ? Number(m[2]) : 0) * 60);
      utcObs.push({
        startSec,
        endSec: startSec + 59.999,
        hasExplicitRange: false,
        startEpochMs: null,
        endEpochMs: null,
      });
    }
  );

  // Pass 5: Naive/local wall-clock time ranges
  applyPass(
    new RegExp(
      `(?<![\\d:.])([01]\\d|2[0-3]):([0-5]\\d)(?::([0-5]\\d))?${rangeSep}([01]\\d|2[0-3]):([0-5]\\d)(?::([0-5]\\d))?(?![\\d:.])`,
      "gi"
    ),
    (m) => {
      const startSec = Number(m[1]) * 3600 + Number(m[2]) * 60 + (m[3] ? Number(m[3]) : 0);
      const endSecBase = Number(m[4]) * 3600 + Number(m[5]) * 60 + (m[6] ? Number(m[6]) : 0);
      localObs.push({
        startSec,
        endSec: m[6] ? endSecBase : endSecBase + 59.999,
        hasExplicitRange: true,
        startEpochMs: null,
        endEpochMs: null,
      });
    }
  );
  applyPass(
    new RegExp(
      `(?<![\\d:.])(1[0-2]|0?[1-9])(?::([0-5]\\d))?\\s*(a\\.?m\\.?|p\\.?m\\.?)?${rangeSep}(1[0-2]|0?[1-9])(?::([0-5]\\d))?\\s*(a\\.?m\\.?|p\\.?m\\.?)(?![a-z0-9])`,
      "gi"
    ),
    (m) => {
      const endMer = m[6];
      const startMer = m[3] || endMer;
      const startSec = to24HourClock(m[1], startMer) * 3600 + (m[2] ? Number(m[2]) : 0) * 60;
      const endSecBase = to24HourClock(m[4], endMer) * 3600 + (m[5] ? Number(m[5]) : 0) * 60;
      localObs.push({
        startSec,
        endSec: endSecBase + 59.999,
        hasExplicitRange: true,
        startEpochMs: null,
        endEpochMs: null,
      });
    }
  );

  // Pass 6: Standalone naive/local wall-clock times
  applyPass(/(?<![\d:.])([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?(?![\d:.])/g, (m) => {
    const startSec = Number(m[1]) * 3600 + Number(m[2]) * 60 + (m[3] ? Number(m[3]) : 0);
    localObs.push({
      startSec,
      endSec: m[3] ? startSec : startSec + 59.999,
      hasExplicitRange: false,
      startEpochMs: null,
      endEpochMs: null,
    });
  });
  applyPass(
    /(?<![\d:.])(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)(?![a-z0-9])/gi,
    (m) => {
      const startSec = to24HourClock(m[1], m[3]) * 3600 + (m[2] ? Number(m[2]) : 0) * 60;
      localObs.push({
        startSec,
        endSec: startSec + 59.999,
        hasExplicitRange: false,
        startEpochMs: null,
        endEpochMs: null,
      });
    }
  );

  return { utcObs, localObs };
}

function evaluateFetchedDocumentTemporalBounds(
  rawBody: string,
  normalizedBody: string,
  bounds: TemporalBoundsInput,
  options?: { requireExplicitTemporalSupport?: boolean }
): boolean {
  const requireExplicit = Boolean(options?.requireExplicitTemporalSupport);
  const { allDates, ranges } = extractExplicitDateRangesAndAllDates(normalizedBody);
  const span = parseCalendarSpan(bounds.startDate, bounds.endDate);

  if (span) {
    const hasDistinctEndDate = span.endDay > span.startDay;
    const rangesFromStart = ranges.filter((r) => r.startDay === span.startDay);
    if (hasDistinctEndDate) {
      if (rangesFromStart.some((r) => r.endDay !== span.endDay) && !allDates.has(span.endDay)) {
        return false;
      }
      if (requireExplicit && !allDates.has(span.endDay)) {
        return false;
      }
    } else if (
      requireExplicit &&
      (bounds.endDate == null ||
        (typeof bounds.endDate === "string" &&
          (!bounds.endDate.trim() ||
            (/^\d{4}-\d{2}-\d{2}/.test(bounds.endDate.trim()) &&
              bounds.endDate.trim().slice(0, 10) === span.startDay)))) &&
      rangesFromStart.length > 0 &&
      rangesFromStart.every((r) => r.endDay > span.startDay)
    ) {
      const bodyWithoutMultiDayRanges = rangesFromStart.reduce((acc, r) => {
        const chars = acc.split("");
        maskRangeWithSpaces(chars, r.start, r.end);
        return chars.join("");
      }, normalizedBody);
      const datesOutsideRanges = extractExplicitDateRangesAndAllDates(bodyWithoutMultiDayRanges).allDates;
      if (!datesOutsideRanges.has(span.startDay)) {
        return false;
      }
    }
  }

  const targetUtc = parseUtcEpochInterval(bounds);
  let targetLocal = parseLocalWallClockSeconds(bounds);
  const hasExplicitUtcEnd = Boolean(
    (typeof bounds.utcEndTime === "string" && hasExplicitTimeOfDay(bounds.utcEndTime) && hasTimezoneDesignator(bounds.utcEndTime)) ||
      (typeof bounds.endDate === "string" && hasExplicitTimeOfDay(bounds.endDate) && hasTimezoneDesignator(bounds.endDate)) ||
      (typeof bounds.utcOffsetSeconds === "number" &&
        Number.isFinite(bounds.utcOffsetSeconds) &&
        typeof bounds.localEndTime === "string" &&
        bounds.localEndTime.trim().length > 0)
  );
  let hasExplicitLocalEnd = Boolean(
    (typeof bounds.localEndTime === "string" && bounds.localEndTime.trim().length > 0) ||
      (typeof bounds.endDate === "string" && hasExplicitTimeOfDay(bounds.endDate) && !hasTimezoneDesignator(bounds.endDate))
  );

  if (!targetLocal && targetUtc && typeof bounds.utcOffsetSeconds === "number" && Number.isFinite(bounds.utcOffsetSeconds)) {
    const localStartMs = targetUtc.startMs + bounds.utcOffsetSeconds * 1000;
    const localEndMs = targetUtc.endMs + bounds.utcOffsetSeconds * 1000;
    const startDayIdx = Math.floor(localStartMs / 86_400_000);
    const endDayIdx = Math.floor(localEndMs / 86_400_000);
    targetLocal = {
      day: new Date(localStartMs).toISOString().slice(0, 10),
      startSec: epochToUtcSecOfDay(localStartMs),
      endSec: startDayIdx === endDayIdx ? epochToUtcSecOfDay(localEndMs) : 86_399,
    };
    hasExplicitLocalEnd = hasExplicitUtcEnd && startDayIdx === endDayIdx;
  }

  if (!targetUtc && !targetLocal) {
    return true;
  }

  const { utcObs, localObs } = extractExplicitClocks(rawBody);
  let utcSupported = false;
  let localSupported = false;

  if (targetUtc && utcObs.length > 0) {
    const targetUtcStartSec = epochToUtcSecOfDay(targetUtc.startMs);
    const targetUtcEndSec =
      Math.floor(targetUtc.startMs / 86_400_000) === Math.floor(targetUtc.endMs / 86_400_000)
        ? epochToUtcSecOfDay(targetUtc.endMs)
        : 86_399;
    utcSupported = utcObs.some((obs) => {
      if (obs.startEpochMs !== null && obs.endEpochMs !== null) {
        if (obs.hasExplicitRange && hasExplicitUtcEnd) {
          return (
            Math.abs(obs.startEpochMs - targetUtc.startMs) <= 60_000 &&
            Math.abs(obs.endEpochMs - targetUtc.endMs) <= 60_000
          );
        }
        return intervalsOverlap(obs.startEpochMs, obs.endEpochMs, targetUtc.startMs, targetUtc.endMs);
      }
      if (obs.hasExplicitRange && hasExplicitUtcEnd) {
        return (
          Math.abs(obs.startSec - targetUtcStartSec) <= 60 &&
          Math.abs(obs.endSec - targetUtcEndSec) <= 60
        );
      }
      return intervalsOverlap(obs.startSec, obs.endSec, targetUtcStartSec, targetUtcEndSec);
    });
    if (!utcSupported) {
      return false;
    }
  }

  if (targetLocal && localObs.length > 0) {
    localSupported = localObs.some((obs) => {
      if (obs.hasExplicitRange && hasExplicitLocalEnd) {
        return (
          Math.abs(obs.startSec - targetLocal.startSec) <= 60 &&
          Math.abs(obs.endSec - targetLocal.endSec) <= 60
        );
      }
      return intervalsOverlap(obs.startSec, obs.endSec, targetLocal.startSec, targetLocal.endSec);
    });
    if (!localSupported) {
      return false;
    }
  }

  if (requireExplicit && !utcSupported && !localSupported) {
    return false;
  }

  return true;
}

function hasSubvenueRoomConflict(rawBody: string, normalizedBody: string, subvenue?: string | null): boolean {
  const candSubNorm = (subvenue || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s*-\s*/g, "-")
    .replace(/-+/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^-|-$/g, "")
    .trim();
  if (!candSubNorm) {
    return false;
  }
  const candSubEscaped = candSubNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const candSubBoundaryRe = new RegExp(`(?<![a-z0-9-])${candSubEscaped}(?![a-z0-9-])`, "i");
  if (candSubBoundaryRe.test(normalizedBody)) {
    return false;
  }
  const candRoomMatch = candSubNorm.match(
    /\b((?:committee\s+|conference\s+|briefing\s+|hearing\s+|press\s+)?(?:room|hall|chamber|salon|studio|gallery))\s+([a-z]|\d[a-z0-9-]*|[a-z]\d[a-z0-9-]*|i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)\b/i
  );
  if (!candRoomMatch) return false;
  const splitRoomKind = (kindNorm: string): { modifier: string | null; baseKind: string } => {
    const parts = kindNorm.split(" ");
    return parts.length > 1
      ? { modifier: parts[0], baseKind: parts[parts.length - 1] }
      : { modifier: null, baseKind: parts[0] };
  };
  const candRoomKind = candRoomMatch[1].replace(/\s+/g, " ").toLowerCase();
  const candKind = splitRoomKind(candRoomKind);
  const candRoomCode = candRoomMatch[2].toLowerCase();

  let foundExactOtherRoom = false;
  let foundExactMatchingRoom = false;
  let foundCompatOtherRoom = false;
  let foundCompatMatchingRoom = false;
  const recordMatch = (kindRaw: string, codeRaw: string) => {
    const kind = kindRaw.replace(/\s+/g, " ").toLowerCase();
    const code = codeRaw.toLowerCase();
    const matchedKind = splitRoomKind(kind);
    if (matchedKind.baseKind !== candKind.baseKind) return;

    if (matchedKind.modifier === candKind.modifier) {
      if (code === candRoomCode) {
        foundExactMatchingRoom = true;
      } else {
        foundExactOtherRoom = true;
      }
    } else if (!matchedKind.modifier || !candKind.modifier) {
      if (code === candRoomCode) {
        foundCompatMatchingRoom = true;
      } else {
        foundCompatOtherRoom = true;
      }
    }
  };

  for (const m of rawBody.matchAll(ROOM_DESIGNATOR_RE)) {
    recordMatch(m[1], m[2]);
  }
  // An explicit conflict for the candidate's modified room kind can only be cleared by an exact modified match, not a generic room mention.
  if (candKind.modifier && foundExactOtherRoom && !foundExactMatchingRoom) {
    return true;
  }
  return (foundExactOtherRoom || foundCompatOtherRoom) && !(foundExactMatchingRoom || foundCompatMatchingRoom);
}

export function fetchedDocumentCorroboratesCandidate(
  fetchRec: SourceFetchVerificationRecord | null | undefined,
  candidate: {
    title?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    temporalPrecision?: string | null;
    localStartTime?: string | null;
    localEndTime?: string | null;
    utcStartTime?: string | null;
    utcEndTime?: string | null;
    utcOffsetSeconds?: number | null;
    venue?: string | null;
    subvenue?: string | null;
    city?: string | null;
    participants?: Array<{ name?: string | null }>;
  },
  rawText?: string | null,
  options?: { requireExplicitTemporalSupport?: boolean }
): boolean {
  if (!fetchRec || typeof fetchRec.rawContent !== "string") {
    return false;
  }
  const normalizedBody = fetchRec.rawContent.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
  if (!normalizedBody) {
    return false;
  }

  // 1. If the adapter/source supplied a rawText excerpt, the fetched body must align with it
  const trimmedRawText = typeof rawText === "string" ? rawText.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim() : "";
  const hasAlignedRawText = trimmedRawText.length >= 16;
  if (hasAlignedRawText) {
    const prefixSnippet = trimmedRawText.slice(0, Math.min(48, trimmedRawText.length));
    const matchesSnippet = normalizedBody.includes(prefixSnippet);
    if (!matchesSnippet && tokenSimilarity(trimmedRawText, normalizedBody) < 0.35) {
      return false;
    }
  }

  // 2. If the fetched document cites explicit 4-digit years, the candidate's year must be present;
  // for same-year full dates, ignore incidental references (e.g. "the 14 June 2024 vote" inside a sitting transcript)
  const candDateFull = (candidate.startDate || "").trim().slice(0, 10);
  const candYear = candDateFull.slice(0, 4);
  const occurrenceFullDates = extractExplicitDatesWithAttribution(normalizedBody);
  let hasExactDateMatch = false;
  if (/^\d{4}$/.test(candYear)) {
    const mentionedYears = normalizedBody.match(/\b(?:18|19|20)\d{2}\b/g);
    if (mentionedYears && mentionedYears.length > 0 && !mentionedYears.includes(candYear)) {
      return false;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(candDateFull) && occurrenceFullDates.size > 0) {
      const sameYearDates = Array.from(occurrenceFullDates).filter((d) => d.startsWith(`${candYear}-`));
      if (sameYearDates.length > 0) {
        if (!sameYearDates.includes(candDateFull)) {
          return false;
        }
        hasExactDateMatch = true;
      }
    }
  }

  // 2a. Reject when fetched document contradicts (or fails to support, when required) endDate / explicit clocks
  if (!evaluateFetchedDocumentTemporalBounds(fetchRec.rawContent, normalizedBody, candidate, options)) {
    return false;
  }

  // 2b. Reject when fetched document names a conflicting room/hall within the same building
  if (hasSubvenueRoomConflict(fetchRec.rawContent, normalizedBody, candidate.subvenue)) {
    return false;
  }

  // 3. Require occurrence-specific anchoring — speaker name alone never establishes verification
  const bodyWords = new Set(normalizedBody.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const participantTokens = Array.from(
    new Set(
      (candidate.participants || [])
        .flatMap((p) => (p.name || "").normalize("NFKC").toLowerCase().split(/[^\p{L}\p{N}]+/u))
        .filter((tok) => tok.length >= 4 && !CORROBORATION_STOPWORDS.has(tok))
    )
  );
  const participantTokenSet = new Set(participantTokens);
  const hasParticipantMatch = participantTokens.some((tok) => bodyWords.has(tok));

  const locationTokens = Array.from(
    new Set(
      `${candidate.venue || ""} ${candidate.city || ""}`
        .normalize("NFKC")
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((tok) => tok.length >= 4 && !CORROBORATION_STOPWORDS.has(tok))
    )
  );
  const locationTokenSet = new Set(locationTokens);
  const matchedLocationTokens = locationTokens.filter((tok) => bodyWords.has(tok));

  const titleTokens = Array.from(
    new Set(
      (candidate.title || "")
        .normalize("NFKC")
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter(
          (tok) =>
            tok.length >= 4 &&
            !CORROBORATION_STOPWORDS.has(tok) &&
            !/^(?:18|19|20)\d{2}$/.test(tok)
        )
    )
  );
  const matchedTitleTokens = titleTokens.filter((tok) => bodyWords.has(tok));
  const distinctiveTitleTokens = titleTokens.filter(
    (tok) => !participantTokenSet.has(tok) && !locationTokenSet.has(tok)
  );
  const matchedDistinctiveTitleTokens = distinctiveTitleTokens.filter((tok) => bodyWords.has(tok));

  const normalizedTitle = (candidate.title || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const normalizedBodyAlphaNum = normalizedBody.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const hasExactTitleFallback =
    titleTokens.length === 0 &&
    normalizedTitle.length >= 2 &&
    ` ${normalizedBodyAlphaNum} `.includes(` ${normalizedTitle} `) &&
    hasExactDateMatch &&
    (participantTokens.length > 0
      ? hasParticipantMatch
      : matchedLocationTokens.length >= 1);

  const requiredDistinctiveTitleMatches =
    distinctiveTitleTokens.length >= 2 ? 2 : distinctiveTitleTokens.length;
  const hasTitleBinding =
    distinctiveTitleTokens.length > 0
      ? matchedDistinctiveTitleTokens.length >= requiredDistinctiveTitleMatches
      : titleTokens.length > 0
        ? matchedTitleTokens.length >= Math.min(2, titleTokens.length) &&
          (locationTokens.length > 0 ? matchedLocationTokens.length >= 1 : hasParticipantMatch)
        : hasExactTitleFallback;

  if (!hasTitleBinding) {
    return false;
  }

  if (hasAlignedRawText) {
    return true;
  }

  if (hasExactDateMatch) {
    if (distinctiveTitleTokens.length < 2) {
      return hasParticipantMatch || matchedLocationTokens.length >= 1;
    }
    return true;
  }

  const uniqueTitleVenueTokens = Array.from(new Set([...titleTokens, ...locationTokens]));
  const matchedTitleVenueTokens = uniqueTitleVenueTokens.filter((tok) => bodyWords.has(tok));
  if (uniqueTitleVenueTokens.length >= 3 && participantTokens.length > 0) {
    return matchedTitleVenueTokens.length >= 3 || (matchedTitleVenueTokens.length >= 2 && hasParticipantMatch);
  }
  if (uniqueTitleVenueTokens.length >= 2) {
    return (
      matchedTitleVenueTokens.length >= 2 &&
      (participantTokens.length === 0 || hasParticipantMatch || matchedTitleVenueTokens.length >= 3)
    );
  }
  return false;
}

/**
 * Returns true ONLY when a 2xx fetched document positively contradicts candidate metadata
 * (mismatched excerpt, conflicting occurrence year/date, or conflicting room/hall).
 * Non-2xx responses, empty bodies, or sparse stubs return false (inconclusive, not contradictory).
 */
export function fetchedDocumentPositivelyContradictsCandidate(
  fetchRec: SourceFetchVerificationRecord | null | undefined,
  candidate: {
    title?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    temporalPrecision?: string | null;
    localStartTime?: string | null;
    localEndTime?: string | null;
    utcStartTime?: string | null;
    utcEndTime?: string | null;
    utcOffsetSeconds?: number | null;
    venue?: string | null;
    subvenue?: string | null;
    city?: string | null;
  },
  rawText?: string | null
): boolean {
  if (!fetchRec || typeof fetchRec.rawContent !== "string") {
    return false;
  }
  if (
    typeof fetchRec.httpStatus === "number" &&
    (fetchRec.httpStatus < 200 || fetchRec.httpStatus >= 300 || fetchRec.httpStatus === 204)
  ) {
    return false;
  }
  const normalizedBody = fetchRec.rawContent.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
  if (!normalizedBody) {
    return false;
  }

  const trimmedRawText = typeof rawText === "string" ? rawText.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim() : "";
  const hasAlignedRawText = trimmedRawText.length >= 16;
  if (hasAlignedRawText) {
    const prefixSnippet = trimmedRawText.slice(0, Math.min(48, trimmedRawText.length));
    const matchesSnippet = normalizedBody.includes(prefixSnippet);
    if (!matchesSnippet && tokenSimilarity(trimmedRawText, normalizedBody) < 0.35) {
      return true;
    }
  }

  const candDateFull = (candidate.startDate || "").trim().slice(0, 10);
  const candYear = candDateFull.slice(0, 4);
  if (/^\d{4}$/.test(candYear)) {
    const mentionedYears = normalizedBody.match(/\b(?:18|19|20)\d{2}\b/g);
    if (mentionedYears && mentionedYears.length > 0 && !mentionedYears.includes(candYear)) {
      return true;
    }
    const occurrenceFullDates = extractExplicitDatesWithAttribution(normalizedBody);
    if (/^\d{4}-\d{2}-\d{2}$/.test(candDateFull) && occurrenceFullDates.size > 0) {
      const sameYearDates = Array.from(occurrenceFullDates).filter((d) => d.startsWith(`${candYear}-`));
      if (sameYearDates.length > 0 && !sameYearDates.includes(candDateFull)) {
        return true;
      }
    }
  }

  if (
    !evaluateFetchedDocumentTemporalBounds(fetchRec.rawContent, normalizedBody, candidate, {
      requireExplicitTemporalSupport: false,
    })
  ) {
    return true;
  }

  if (hasSubvenueRoomConflict(fetchRec.rawContent, normalizedBody, candidate.subvenue)) {
    return true;
  }

  return false;
}

/**
 * Evaluates whether a candidate and target event exhibit a positive, demonstrated hard conflict
 * (incompatible temporal bounds/clocks, event type, city/country, venue building, or subvenue room)
 * as distinct from merely missing or uncorroborated metadata.
 */
export function hasHardEventIdentityConflict(params: {
  candidate: {
    suggestedTitle?: string | null;
    suggestedDate?: string | null;
    suggestedPlace?: string | null;
  };
  data: Record<string, unknown>;
  targetEvent: {
    id: string;
    title?: string | null;
    summary?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    temporalPrecision?: string | null;
    localStartTime?: string | null;
    localEndTime?: string | null;
    utcStartTime?: string | null;
    utcEndTime?: string | null;
    utcOffsetSeconds?: number | null;
    eventType?: string | null;
    subvenue?: string | null;
  };
  targetCity?: string | null;
  targetCountry?: string | null;
  targetVenue?: string | null;
  targetPlaceId?: string | null;
  targetVenueId?: string | null;
  targetSubvenue?: string | null;
  candidateCity?: string | null;
  candidateCountry?: string | null;
  candidateVenue?: string | null;
  candidatePlaceId?: string | null;
  candidateVenueId?: string | null;
  candidateSubvenue?: string | null;
}): boolean {
  const {
    candidate,
    data,
    targetEvent,
    targetCity,
    targetCountry,
    targetVenue,
    targetPlaceId,
    targetVenueId,
    targetSubvenue,
    candidateCity,
    candidateCountry,
    candidateVenue,
    candidatePlaceId,
    candidateVenueId,
    candidateSubvenue,
  } = params;

  const candDateRaw =
    (typeof data?.startDate === "string" && data.startDate.trim()) ||
    (candidate.suggestedDate || "").trim();
  const targetDateRaw = (targetEvent.startDate || "").trim();
  if (candDateRaw && targetDateRaw) {
    const temporalCompatible = areEventTemporalBoundsCompatible(
      {
        startDate: candDateRaw,
        endDate: typeof data?.endDate === "string" ? data.endDate.trim() : null,
        temporalPrecision: typeof data?.temporalPrecision === "string" ? data.temporalPrecision : null,
        localStartTime: typeof data?.localStartTime === "string" ? data.localStartTime : null,
        localEndTime: typeof data?.localEndTime === "string" ? data.localEndTime : null,
        utcStartTime: typeof data?.utcStartTime === "string" ? data.utcStartTime : null,
        utcEndTime: typeof data?.utcEndTime === "string" ? data.utcEndTime : null,
        utcOffsetSeconds: typeof data?.utcOffsetSeconds === "number" ? data.utcOffsetSeconds : null,
      },
      {
        startDate: targetDateRaw,
        endDate: targetEvent.endDate ?? null,
        temporalPrecision: targetEvent.temporalPrecision ?? null,
        localStartTime: targetEvent.localStartTime ?? null,
        localEndTime: targetEvent.localEndTime ?? null,
        utcStartTime: targetEvent.utcStartTime ?? null,
        utcEndTime: targetEvent.utcEndTime ?? null,
        utcOffsetSeconds: targetEvent.utcOffsetSeconds ?? null,
      },
      false
    );
    if (!temporalCompatible) {
      return true;
    }
  }

  const candEventType = (typeof data?.eventType === "string" ? data.eventType : "").trim().toLowerCase();
  const targetEventType = (targetEvent.eventType || "").trim().toLowerCase();
  if (
    candEventType &&
    targetEventType &&
    !GENERIC_EVENT_TYPES.has(candEventType) &&
    !GENERIC_EVENT_TYPES.has(targetEventType) &&
    candEventType !== targetEventType
  ) {
    return true;
  }

  const candCityNorm = normalizeCandidateMatchCity(
    candidateCity ?? extractCandidateCity(data, candidate.suggestedPlace)
  );
  const targetCityNorm = normalizeCandidateMatchCity(targetCity);
  if (
    candCityNorm &&
    targetCityNorm &&
    candCityNorm !== targetCityNorm &&
    !candCityNorm.includes(targetCityNorm) &&
    !targetCityNorm.includes(candCityNorm)
  ) {
    return true;
  }

  const candCountryNorm = normalizeMatchCountry(
    candidateCountry ??
      (typeof data?.country === "string" ? data.country : extractCandidateCountry(candidate.suggestedPlace))
  );
  const targetCountryNorm = normalizeMatchCountry(targetCountry);
  if (candCountryNorm && targetCountryNorm && candCountryNorm !== targetCountryNorm) {
    return true;
  }

  const rawCandVenue =
    candidateVenue ??
    (typeof data?.venue === "string" ? data.venue : extractCandidateVenue(candidate.suggestedPlace));
  const rawCandSubvenue =
    candidateSubvenue ?? (typeof data?.subvenue === "string" ? data.subvenue : null);
  const rawTargetSubvenue = targetSubvenue ?? targetEvent.subvenue ?? null;
  const candVenueIdentity = resolveVenueIdentity(rawCandVenue, rawCandSubvenue, candCityNorm);
  const targetVenueIdentity = resolveVenueIdentity(targetVenue, rawTargetSubvenue, targetCityNorm);

  if (
    candVenueIdentity.subvenueKey &&
    targetVenueIdentity.subvenueKey &&
    candVenueIdentity.subvenueKey !== targetVenueIdentity.subvenueKey
  ) {
    return true;
  }

  const candVenueIdNorm = (candidateVenueId || "").trim();
  const targetVenueIdNorm = (targetVenueId || "").trim();
  if (candVenueIdNorm && targetVenueIdNorm && candVenueIdNorm !== targetVenueIdNorm) {
    return true;
  }
  const sameResolvedPlace = Boolean(
    candidatePlaceId &&
      targetPlaceId &&
      candidatePlaceId.trim() &&
      candidatePlaceId.trim() === targetPlaceId.trim()
  );
  if (
    !sameResolvedPlace &&
    candVenueIdentity.venueKey &&
    targetVenueIdentity.venueKey &&
    candVenueIdentity.venueKey !== targetVenueIdentity.venueKey
  ) {
    return true;
  }

  return false;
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
    endDate?: string | null;
    temporalPrecision?: string | null;
    localStartTime?: string | null;
    localEndTime?: string | null;
    utcStartTime?: string | null;
    utcEndTime?: string | null;
    utcOffsetSeconds?: number | null;
    eventType?: string | null;
    subvenue?: string | null;
  };
  targetCity?: string | null;
  targetCountry?: string | null;
  targetVenue?: string | null;
  targetPlaceId?: string | null;
  targetVenueId?: string | null;
  targetSubvenue?: string | null;
  candidateCity?: string | null;
  candidateCountry?: string | null;
  candidateVenue?: string | null;
  candidatePlaceId?: string | null;
  candidateVenueId?: string | null;
  candidateSubvenue?: string | null;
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
    targetPlaceId,
    targetVenueId,
    targetSubvenue,
    candidateCity,
    candidateCountry,
    candidateVenue,
    candidatePlaceId,
    candidateVenueId,
    candidateSubvenue,
    candidateParticipants,
    targetParticipants,
    strictAutoPromotion = false,
  } = params;

  const candDateRaw =
    (typeof data?.startDate === "string" && data.startDate.trim()) ||
    (candidate.suggestedDate || "").trim();
  const targetDateRaw = (targetEvent.startDate || "").trim();
  const temporalCompatible = areEventTemporalBoundsCompatible(
    {
      startDate: candDateRaw,
      endDate: typeof data?.endDate === "string" ? data.endDate.trim() : null,
      temporalPrecision: typeof data?.temporalPrecision === "string" ? data.temporalPrecision : null,
      localStartTime: typeof data?.localStartTime === "string" ? data.localStartTime : null,
      localEndTime: typeof data?.localEndTime === "string" ? data.localEndTime : null,
      utcStartTime: typeof data?.utcStartTime === "string" ? data.utcStartTime : null,
      utcEndTime: typeof data?.utcEndTime === "string" ? data.utcEndTime : null,
      utcOffsetSeconds: typeof data?.utcOffsetSeconds === "number" ? data.utcOffsetSeconds : null,
    },
    {
      startDate: targetDateRaw,
      endDate: targetEvent.endDate ?? null,
      temporalPrecision: targetEvent.temporalPrecision ?? null,
      localStartTime: targetEvent.localStartTime ?? null,
      localEndTime: targetEvent.localEndTime ?? null,
      utcStartTime: targetEvent.utcStartTime ?? null,
      utcEndTime: targetEvent.utcEndTime ?? null,
      utcOffsetSeconds: targetEvent.utcOffsetSeconds ?? null,
    },
    strictAutoPromotion
  );
  if (!temporalCompatible) {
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
  const rawCandSubvenue =
    candidateSubvenue ?? (typeof data?.subvenue === "string" ? data.subvenue : null);
  const rawTargetSubvenue = targetSubvenue ?? targetEvent.subvenue ?? null;

  const candVenueIdentity = resolveVenueIdentity(rawCandVenue, rawCandSubvenue, candCityNorm);
  const targetVenueIdentity = resolveVenueIdentity(targetVenue, rawTargetSubvenue, targetCityNorm);

  // Compare subvenue / room identity as a distinct level before venue, participant, or title matching
  if (
    candVenueIdentity.subvenueKey &&
    targetVenueIdentity.subvenueKey &&
    candVenueIdentity.subvenueKey !== targetVenueIdentity.subvenueKey
  ) {
    return false;
  }

  const candVenueIdNorm = (candidateVenueId || "").trim();
  const targetVenueIdNorm = (targetVenueId || "").trim();
  const sameResolvedPlace = Boolean(
    candidatePlaceId &&
      targetPlaceId &&
      candidatePlaceId.trim() &&
      candidatePlaceId.trim() === targetPlaceId.trim()
  );

  let venuesMatch = false;
  if (candVenueIdNorm && targetVenueIdNorm) {
    venuesMatch = candVenueIdNorm === targetVenueIdNorm;
    if (!venuesMatch) {
      return false;
    }
  } else if (candVenueIdentity.venueKey && targetVenueIdentity.venueKey) {
    venuesMatch = sameResolvedPlace || candVenueIdentity.venueKey === targetVenueIdentity.venueKey;
    if (!venuesMatch) {
      return false;
    }
  } else if (sameResolvedPlace) {
    venuesMatch = true;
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
            // Only exact identity or unambiguous alias may establish verification overlap;
            // surname-only matches stay excluded from automatic participant verification.
            const resolved = p.personId ? null : resolveEntity(p.name!, { allowSurnameFallback: false });
            const resolvedId =
              p.personId || (isStrictIdentityResolution(resolved) ? resolved!.personId : null) || null;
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

export interface CorpusSyncExistingEventSnapshot {
  title: string;
  startDate: string;
  placeId: string | null;
  venueId: string | null;
  subvenue: string | null;
  eventType?: string | null;
  endDate?: string | null;
  temporalPrecision?: string | null;
  localStartTime?: string | null;
  localEndTime?: string | null;
  utcStartTime?: string | null;
  utcEndTime?: string | null;
  utcOffsetSeconds?: number | null;
  verificationStatus: string;
  confidenceScore: number | null;
}

export interface CorpusSyncParticipantSnapshot {
  personId: string;
  attendanceMode?: string | null;
}

export interface CorpusSyncExistingSourceLink {
  sourceId: string;
  verificationEligible: boolean;
  verificationRejectionReason: string | null;
}

export interface CorpusSyncReconciledSourceLink {
  sourceId: string;
  isPrimary: boolean;
  verificationEligible: boolean;
  verificationRejectionReason: string | null;
}

export const CORPUS_OCCURRENCE_INVALIDATED_REASON = "occurrence-changed";

export function isHardVerificationRejectionReason(reason: string | null | undefined): boolean {
  return Boolean(reason && reason !== CORPUS_OCCURRENCE_INVALIDATED_REASON);
}

export function reconcileCorpusEventSyncState(params: {
  existingEvent: CorpusSyncExistingEventSnapshot | null;
  existingLinks: CorpusSyncExistingSourceLink[];
  hasReviewedVerificationAudit: boolean;
  existingParticipants?: CorpusSyncParticipantSnapshot[];
  incomingParticipants?: CorpusSyncParticipantSnapshot[];
  incomingEvent: {
    title: string;
    startDate: string;
    placeId: string | null;
    venueId: string | null;
    subvenue: string | null;
    eventType?: string | null;
    endDate?: string | null;
    temporalPrecision?: string | null;
    localStartTime?: string | null;
    localEndTime?: string | null;
    utcStartTime?: string | null;
    utcEndTime?: string | null;
    utcOffsetSeconds?: number | null;
    verificationStatus: string;
    confidenceScore: number;
  };
  seedSourceIds: string[];
}): {
  occurrenceChanged: boolean;
  verificationStatus: string;
  confidenceScore: number;
  reconciledLinks: CorpusSyncReconciledSourceLink[];
} {
  const {
    existingEvent,
    existingLinks,
    hasReviewedVerificationAudit,
    existingParticipants,
    incomingParticipants,
    incomingEvent,
    seedSourceIds,
  } = params;
  const dedupedSeedIds = Array.from(new Set(seedSourceIds.filter(Boolean)));
  const seedIdSet = new Set(dedupedSeedIds);
  const existingLinkBySourceId = new Map(existingLinks.map((link) => [link.sourceId, link]));

  const normText = (val: string | null | undefined) => (val ?? "").trim();
  const normOptText = (val: string | null | undefined) => {
    if (val == null) return null;
    const trimmed = val.trim();
    return trimmed || null;
  };
  const buildParticipantKeySet = (rows: CorpusSyncParticipantSnapshot[] | undefined): string[] => {
    if (!rows) return [];
    const keys = new Set<string>();
    for (const row of rows) {
      const pid = (row.personId || "").trim();
      if (!pid) continue;
      const mode = (row.attendanceMode || "physical").trim().toLowerCase();
      keys.add(`${pid}|${mode}`);
    }
    return Array.from(keys).sort();
  };

  const eventFieldsChanged = Boolean(
    existingEvent &&
      (normText(existingEvent.title) !== normText(incomingEvent.title) ||
        normText(existingEvent.startDate) !== normText(incomingEvent.startDate) ||
        (existingEvent.placeId ?? null) !== (incomingEvent.placeId ?? null) ||
        (existingEvent.venueId ?? null) !== (incomingEvent.venueId ?? null) ||
        (existingEvent.subvenue ?? null) !== (incomingEvent.subvenue ?? null) ||
        normOptText(existingEvent.eventType) !== normOptText(incomingEvent.eventType) ||
        normOptText(existingEvent.endDate) !== normOptText(incomingEvent.endDate) ||
        normOptText(existingEvent.temporalPrecision) !== normOptText(incomingEvent.temporalPrecision) ||
        normOptText(existingEvent.localStartTime) !== normOptText(incomingEvent.localStartTime) ||
        normOptText(existingEvent.localEndTime) !== normOptText(incomingEvent.localEndTime) ||
        normOptText(existingEvent.utcStartTime) !== normOptText(incomingEvent.utcStartTime) ||
        normOptText(existingEvent.utcEndTime) !== normOptText(incomingEvent.utcEndTime) ||
        (existingEvent.utcOffsetSeconds ?? null) !== (incomingEvent.utcOffsetSeconds ?? null))
  );

  let participantsChanged = false;
  if (existingEvent && (existingParticipants !== undefined || incomingParticipants !== undefined)) {
    const existingKeys = buildParticipantKeySet(existingParticipants);
    const incomingKeys = buildParticipantKeySet(incomingParticipants);
    participantsChanged =
      existingKeys.length !== incomingKeys.length ||
      existingKeys.some((key, idx) => key !== incomingKeys[idx]);
  }

  const occurrenceChanged = Boolean(existingEvent && (eventFieldsChanged || participantsChanged));

  const hasEligibleExistingLink = existingLinks.some(
    (link) => link.verificationEligible && link.verificationRejectionReason == null
  );
  const hasExistingOccurrenceInvalidationMarker = existingLinks.some(
    (link) => link.verificationRejectionReason === CORPUS_OCCURRENCE_INVALIDATED_REASON
  );
  const shouldDemoteOnOccurrenceChange =
    hasReviewedVerificationAudit ||
    hasEligibleExistingLink ||
    hasExistingOccurrenceInvalidationMarker ||
    (existingEvent?.verificationStatus === "verified" && incomingEvent.verificationStatus === "provisional");
  const persistOccurrenceInvalidationMarker = Boolean(
    occurrenceChanged &&
      existingEvent &&
      existingEvent.verificationStatus !== "disputed" &&
      shouldDemoteOnOccurrenceChange
  );

  const reconciledLinks: CorpusSyncReconciledSourceLink[] = dedupedSeedIds.map((sourceId, idx) => {
    const prevLink = existingLinkBySourceId.get(sourceId);
    const prevIsHardRejection = isHardVerificationRejectionReason(prevLink?.verificationRejectionReason);
    if (occurrenceChanged) {
      return {
        sourceId,
        isPrimary: idx === 0,
        verificationEligible: false,
        verificationRejectionReason: prevIsHardRejection
          ? prevLink!.verificationRejectionReason!
          : persistOccurrenceInvalidationMarker
            ? CORPUS_OCCURRENCE_INVALIDATED_REASON
            : prevLink?.verificationRejectionReason ?? null,
      };
    }
    return {
      sourceId,
      isPrimary: idx === 0,
      verificationEligible:
        prevLink?.verificationRejectionReason != null
          ? false
          : Boolean(prevLink?.verificationEligible),
      verificationRejectionReason: prevLink?.verificationRejectionReason ?? null,
    };
  });

  for (const link of existingLinks) {
    if (seedIdSet.has(link.sourceId)) continue;
    const isHardRejection = isHardVerificationRejectionReason(link.verificationRejectionReason);
    if (occurrenceChanged) {
      reconciledLinks.push({
        sourceId: link.sourceId,
        isPrimary: false,
        verificationEligible: false,
        verificationRejectionReason: isHardRejection
          ? link.verificationRejectionReason!
          : persistOccurrenceInvalidationMarker &&
              ((link.verificationEligible && link.verificationRejectionReason == null) ||
                link.verificationRejectionReason === CORPUS_OCCURRENCE_INVALIDATED_REASON)
            ? CORPUS_OCCURRENCE_INVALIDATED_REASON
            : link.verificationRejectionReason ?? null,
      });
    } else {
      reconciledLinks.push({
        sourceId: link.sourceId,
        isPrimary: false,
        verificationEligible:
          link.verificationRejectionReason != null ? false : Boolean(link.verificationEligible),
        verificationRejectionReason: link.verificationRejectionReason ?? null,
      });
    }
  }

  if (!existingEvent) {
    return {
      occurrenceChanged: false,
      verificationStatus: incomingEvent.verificationStatus,
      confidenceScore: incomingEvent.confidenceScore,
      reconciledLinks,
    };
  }

  if (existingEvent.verificationStatus === "disputed") {
    return {
      occurrenceChanged,
      verificationStatus: "disputed",
      confidenceScore: existingEvent.confidenceScore ?? incomingEvent.confidenceScore,
      reconciledLinks,
    };
  }

  if (occurrenceChanged) {
    if (shouldDemoteOnOccurrenceChange) {
      return {
        occurrenceChanged,
        verificationStatus: "provisional",
        confidenceScore: Math.min(incomingEvent.confidenceScore, 0.7),
        reconciledLinks,
      };
    }
    return {
      occurrenceChanged,
      verificationStatus: incomingEvent.verificationStatus,
      confidenceScore: incomingEvent.confidenceScore,
      reconciledLinks,
    };
  }

  const hasActiveEligibleReviewedSource = reconciledLinks.some(
    (link) => link.verificationEligible && link.verificationRejectionReason == null
  );
  const evaluatedLinksForRejection = reconciledLinks.filter(
    (link) =>
      seedIdSet.has(link.sourceId) ||
      link.verificationEligible ||
      link.verificationRejectionReason != null
  );
  const allSourcesRejected =
    evaluatedLinksForRejection.length > 0 &&
    evaluatedLinksForRejection.every((link) => link.verificationRejectionReason != null);
  const hasOccurrenceInvalidationMarker = reconciledLinks.some(
    (link) => link.verificationRejectionReason === CORPUS_OCCURRENCE_INVALIDATED_REASON
  );

  if (hasReviewedVerificationAudit) {
    if (hasActiveEligibleReviewedSource) {
      return {
        occurrenceChanged,
        verificationStatus: "verified",
        confidenceScore: Math.max(existingEvent.confidenceScore ?? 0, incomingEvent.confidenceScore),
        reconciledLinks,
      };
    }
    return {
      occurrenceChanged,
      verificationStatus: "provisional",
      confidenceScore: Math.min(
        existingEvent.confidenceScore ?? incomingEvent.confidenceScore,
        0.7
      ),
      reconciledLinks,
    };
  }

  if (
    existingEvent.verificationStatus === "verified" &&
    incomingEvent.verificationStatus === "provisional" &&
    hasActiveEligibleReviewedSource
  ) {
    return {
      occurrenceChanged,
      verificationStatus: "verified",
      confidenceScore: Math.max(existingEvent.confidenceScore ?? 0, incomingEvent.confidenceScore),
      reconciledLinks,
    };
  }

  if (allSourcesRejected || (hasOccurrenceInvalidationMarker && !hasActiveEligibleReviewedSource)) {
    return {
      occurrenceChanged,
      verificationStatus: "provisional",
      confidenceScore: Math.min(incomingEvent.confidenceScore, 0.7),
      reconciledLinks,
    };
  }

  return {
    occurrenceChanged,
    verificationStatus: incomingEvent.verificationStatus,
    confidenceScore: incomingEvent.confidenceScore,
    reconciledLinks,
  };
}
