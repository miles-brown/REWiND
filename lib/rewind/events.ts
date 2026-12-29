import { createClient } from "@/lib/supabase/server";
import { masterPeopleSeed } from "@/data/seeds/index";
import { eventsCorpus } from "@/data/seeds/events-corpus";
import { sourcesCorpus } from "@/data/seeds/sources-corpus";
import { mapDatabaseSource } from "./sources";
import { normalizeIsoDate } from "./dates";
import { escapeIlikePattern, escapePostgrestValue } from "./search";
import {
  getCountryMatchVariants,
  getHierarchyCityVariants,
  isSameHierarchyCity,
  resolveCanonicalCountryName,
  resolveGazetteerCoordinates,
} from "./places";
import { extractStreetAddressCore, matchesStreetAddressIdentity } from "./utils";
import type {
  AttendanceMode,
  Confidence,
  EventFilters,
  EventRecord,
  LocationPrecision,
  PaginatedResult,
  Participant,
  ParticipantAssociation,
  ParticipantProminence,
  Precision,
  RemoteConnectionType,
  RemoteLocation,
  SourceRecord,
} from "./types";
import {
  formatParticipantTimelineNarrative,
  formatRemoteAppearanceLabel,
  isRemoteParticipant,
  sortParticipantsByPrecedence,
  validateCapacityTitle,
} from "./types";
import { deriveDayOfWeek } from "./temporal";
import { getClaimsByEvent } from "./claims";

const fallbackEvents = eventsCorpus;
const fallbackPeople = masterPeopleSeed;
const fallbackSources = sourcesCorpus;

const VALID_CONFIDENCES = new Set<Confidence>(["confirmed", "strong", "moderate", "limited", "disputed"]);
const VALID_ATTENDANCE_MODES = new Set<AttendanceMode>([
  "physical",
  "remote-live",
  "remote-recorded",
  "telephone",
  "written",
  "proxy",
]);
const VALID_PROMINENCES = new Set<ParticipantProminence>([
  "central",
  "featured",
  "panelist",
  "participant",
  "observer",
]);

const VALID_REMOTE_CONNECTION_TYPES = new Set<RemoteConnectionType>([
  "video-link",
  "skype",
  "satellite-feed",
  "telephone",
  "zoom",
  "broadcast-link",
]);

/**
 * Type guard verifying whether an unknown value is a recognized Confidence level.
 */
function isConfidence(value: unknown): value is Confidence {
  return typeof value === "string" && VALID_CONFIDENCES.has(value as Confidence);
}

/**
 * Type guard verifying whether an unknown value is a recognized AttendanceMode.
 */
function isAttendanceMode(value: unknown): value is AttendanceMode {
  return typeof value === "string" && VALID_ATTENDANCE_MODES.has(value as AttendanceMode);
}

/**
 * Type guard verifying whether an unknown value is a recognized ParticipantProminence rank.
 */
function isParticipantProminence(value: unknown): value is ParticipantProminence {
  return typeof value === "string" && VALID_PROMINENCES.has(value as ParticipantProminence);
}

/**
 * Validates and sanitizes unknown remote-location data from JSONB or seed records,
 * retaining only valid string fields, supported connectionType values, and finite
 * numeric coordinates (gated by publicVisibility when specified).
 */
export function normalizeRemoteLocation(value: unknown): RemoteLocation | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const raw = value as Record<string, unknown>;
  const str = (v: unknown): string | undefined => {
    if (typeof v !== "string") return undefined;
    const t = v.trim();
    return t ? t : undefined;
  };
  const rawVisibility = str(raw.publicVisibility) ?? str(raw.public_visibility);
  const isRestrictedVisibility =
    rawVisibility === "restricted" ||
    rawVisibility === "internal" ||
    rawVisibility === "private";
  const venueName = isRestrictedVisibility ? undefined : str(raw.venueName);
  const city = isRestrictedVisibility ? undefined : str(raw.city);
  const country = isRestrictedVisibility ? undefined : str(raw.country);
  const label = isRestrictedVisibility ? undefined : str(raw.label);
  const overlayText = isRestrictedVisibility ? undefined : str(raw.overlayText);
  const visibleLocationNotes = isRestrictedVisibility ? undefined : str(raw.visibleLocationNotes);
  const allowExactCoords = rawVisibility === "public-exact";
  const latitude =
    allowExactCoords && typeof raw.latitude === "number" && Number.isFinite(raw.latitude)
      ? raw.latitude
      : null;
  const longitude =
    allowExactCoords && typeof raw.longitude === "number" && Number.isFinite(raw.longitude)
      ? raw.longitude
      : null;
  const connectionType =
    typeof raw.connectionType === "string" &&
      VALID_REMOTE_CONNECTION_TYPES.has(raw.connectionType as RemoteConnectionType)
      ? (raw.connectionType as RemoteConnectionType)
      : undefined;

  if (
    !venueName &&
    !city &&
    !country &&
    !label &&
    !overlayText &&
    !visibleLocationNotes &&
    !connectionType &&
    latitude === null &&
    longitude === null
  ) {
    return undefined;
  }

  return {
    ...(venueName ? { venueName } : {}),
    ...(city ? { city } : {}),
    ...(country ? { country } : {}),
    ...(label ? { label } : {}),
    ...(overlayText ? { overlayText } : {}),
    ...(visibleLocationNotes ? { visibleLocationNotes } : {}),
    ...(connectionType ? { connectionType } : {}),
    ...(rawVisibility ? { publicVisibility: rawVisibility } : {}),
    latitude,
    longitude,
  };
}

/**
 * Returns false when a remote-location object explicitly sets a non-exact
 * publicVisibility (e.g. restricted, internal, private, approximate), preventing
 * hydration from falling back to retained principal location coordinates.
 */
export function allowsPrincipalCoordinateFallback(rawRemote: unknown): boolean {
  if (!rawRemote || typeof rawRemote !== "object" || Array.isArray(rawRemote)) {
    return true;
  }
  const raw = rawRemote as Record<string, unknown>;
  const vis =
    typeof raw.publicVisibility === "string"
      ? raw.publicVisibility.trim()
      : typeof raw.public_visibility === "string"
        ? raw.public_visibility.trim()
        : "";
  if (!vis) {
    return true;
  }
  return vis === "public-exact";
}

const RECOGNIZED_EVENT_CAPACITIES = new Set<string>([
  "author",
  "co-author",
  "speaker",
  "keynote-speaker",
  "keynote speaker",
  "guest",
  "host",
  "co-host",
  "interviewer",
  "interviewee",
  "moderator",
  "panelist",
  "participant",
  "contestant",
  "expert-contributor",
  "expert contributor",
  "attendee",
  "delegate",
  "witness",
  "presiding-officer",
  "presiding officer",
  "presiding judge",
  "presiding",
  "co-presiding",
  "co presiding",
  "lead prosecutor",
  "prosecutor",
  "signatory",
  "honoree",
  "investigator",
  "observer",
  "organizer",
  "greeting dignitary",
  "dissenting",
  "dissenting in part",
  "concurring",
  "concurring in part",
  "testifier",
  "complainant",
  "defendant",
  "appellant",
  "respondent",
  "petitioner",
  "counsel",
  "defense counsel",
  "prosecution counsel",
]);

/**
 * Checks whether a candidate string matches a single or composite recognized event participation capacity.
 */
function isRecognizedCapacity(candidate: string): boolean {
  const trimmed = candidate.trim();
  const lower = trimmed.toLowerCase();
  const normalized = lower.replace(/[\-_]/g, " ").trim();

  if (RECOGNIZED_EVENT_CAPACITIES.has(lower) || RECOGNIZED_EVENT_CAPACITIES.has(normalized)) {
    return true;
  }

  // Handle composite capacities: e.g. "Host / Witness", "Host, Moderator", "Co-Host & Moderator"
  const subparts = trimmed
    .split(/[\/,&\+]/)
    .map((s) => s.trim().toLowerCase().replace(/[\-_]/g, " "))
    .filter(Boolean);

  if (
    subparts.length > 1 &&
    subparts.every(
      (sub) =>
        RECOGNIZED_EVENT_CAPACITIES.has(sub) ||
        sub.startsWith("co ") ||
        sub.startsWith("co-") ||
        RECOGNIZED_EVENT_CAPACITIES.has(sub.replace(/^co\s+/, ""))
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Splits role_label and capacity_title into distinct official title (role) and event capacity (association).
 * Moves a parenthetical qualifier into association when the parenthetical value is a recognized event capacity
 * (e.g. "British Foreign Secretary (Author)" -> role: "British Foreign Secretary", association: "Author",
 *  "President of the United States (Host / Witness)" -> role: "President of the United States", association: "Host / Witness");
 * removes matching parentheticals when capacityTitle is explicitly provided;
 * otherwise preserves the full official title including qualifiers such as "Prime Minister (Acting)".
 */
export function parseParticipantRoleAndAssociation(
  roleLabel?: string | null,
  capacityTitle?: string | null
): { role?: string; association?: ParticipantAssociation | string } {
  let role = roleLabel?.trim() || undefined;
  let association: ParticipantAssociation | string | undefined = capacityTitle?.trim() || undefined;

  if (role) {
    const match = role.match(/^(.*?)\s*\(([^)]+)\)$/);
    if (match) {
      const candidateCapacity = match[2].trim();
      const isCapacity = isRecognizedCapacity(candidateCapacity);
      const matchesExplicit = Boolean(
        association && candidateCapacity.toLowerCase() === association.toLowerCase()
      );

      if (isCapacity || matchesExplicit) {
        role = match[1].trim() || undefined;
        if (!association) {
          association = candidateCapacity;
        }
      }
    }
  }

  return { role, association };
}

const fallbackSourceMap = new Map<string, SourceRecord>(
  (fallbackSources || []).map((s) => [s.id, s])
);

/**
 * Maps a seed EventRecord into a normalized EventRecord with hydrated sources and precedence-sorted participants.
 */
function mapFallbackEvent(e: EventRecord): EventRecord {
  const sources = (e.sourceIds || [])
    .map((sId) => fallbackSourceMap.get(sId))
    .filter((s): s is SourceRecord => Boolean(s));

  const startDate = e.startDate;
  const dayOfWeek = e.dayOfWeek || deriveDayOfWeek(startDate) || undefined;
  const explicitConfidence = e.confidence;
  const confidence: Confidence = isConfidence(explicitConfidence)
    ? explicitConfidence
    : "limited";
  const confidenceScore = e.confidenceScore ?? (confidence === "confirmed" ? 1.0 : (confidence === "strong" ? 0.85 : (confidence === "moderate" ? 0.7 : (confidence === "disputed" ? 0.3 : 0.5))));

  return {
    ...e,
    id: e.id,
    slug: e.slug,
    eventName: e.eventName,
    startDate,
    endDate: e.endDate || null,
    datePrecision: (e.datePrecision || "exact-day") as Precision,
    dayOfWeek,
    city: e.city || "Unknown",
    country: e.country || "Unknown",
    venueName: e.venueName || null,
    latitude: e.latitude ?? null,
    longitude: e.longitude ?? null,
    summary: e.summary,
    description: e.description || e.summary || null,
    verificationStatus: e.verificationStatus || "provisional",
    confidence,
    confidenceScore,
    sourceIds: e.sourceIds || [],
    sources: sources.length > 0 ? sources : (e.sources || []),
    participants: sortParticipantsByPrecedence(
      (e.participants || []).map((p) => {
        const parsed = parseParticipantRoleAndAssociation(p.role, p.association || p.capacityTitle);
        const normalizedRemote = normalizeRemoteLocation(p.remoteLocation);
        const allowFallbackCoords = allowsPrincipalCoordinateFallback(p.remoteLocation);
        return {
          personId: p.personId,
          slug: (p as { slug?: string }).slug || p.personId.replace(/^p-/, ""),
          name: p.name,
          role: parsed.role,
          association: parsed.association,
          presenceConfidence: p.presenceConfidence,
          capacityTitle: validateCapacityTitle(p.capacityTitle),
          attendanceMode: p.attendanceMode,
          isCentralFigure: p.isCentralFigure,
          precedenceOrder: p.precedenceOrder,
          prominence: p.prominence,
          remoteLocation: normalizedRemote,
          latitude: normalizedRemote?.latitude ?? (allowFallbackCoords ? p.latitude : null) ?? null,
          longitude: normalizedRemote?.longitude ?? (allowFallbackCoords ? p.longitude : null) ?? null,
        };
      })
    ),
    categories: e.categories || ["diplomatic"],
    eventTypes: e.eventTypes || ["historical-action"],
    quotes: e.quotes,
    claims: e.claims || [],
  };
}

/**
 * Filters the bundled event corpus and returns a normalized page, newest first.
 * Invalid years or unknown people yield an empty result without querying the database.
 */
function pickCoordinatePair(
  ...sources: Array<{ latitude?: unknown; longitude?: unknown } | null | undefined>
): { latitude: number; longitude: number } | null {
  for (const src of sources) {
    if (!src) continue;
    if (
      typeof src.latitude === "number" &&
      Number.isFinite(src.latitude) &&
      typeof src.longitude === "number" &&
      Number.isFinite(src.longitude)
    ) {
      return { latitude: src.latitude, longitude: src.longitude };
    }
  }
  return null;
}

export function getFallbackEventsResult(params: EventFilters = {}): PaginatedResult<EventRecord> {
  const page = Math.max(1, params.page || 1);
  const pageSize = Math.min(100, Math.max(1, params.limit || 50));
  const offset = (page - 1) * pageSize;

  let filtered = fallbackEvents.filter((e) => (e.verificationStatus as string) !== "retracted");

  if (params.search && params.search.trim()) {
    const term = params.search.trim().toLowerCase();
    filtered = filtered.filter((e) =>
      e.eventName.toLowerCase().includes(term) ||
      e.summary.toLowerCase().includes(term) ||
      e.city.toLowerCase().includes(term) ||
      e.country.toLowerCase().includes(term)
    );
  }

  if (params.year !== undefined) {
    const yr = params.year.trim();
    if (!/^\d{4}$/.test(yr)) {
      return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
    }
    filtered = filtered.filter((e) => e.startDate.startsWith(yr));
  }

  if (params.verification) {
    filtered = filtered.filter((e) => e.verificationStatus === params.verification);
  }

  if (params.category && params.category !== "All") {
    const catLower = params.category.toLowerCase();
    filtered = filtered.filter((e) =>
      (e.eventTypes || []).some((t) => t.toLowerCase().includes(catLower)) ||
      (e.categories || []).some((c) => c.toLowerCase().includes(catLower))
    );
  }

  if (params.personSlug) {
    const person = fallbackPeople.find((p) => p.slug === params.personSlug || p.id === params.personSlug);
    if (!person) {
      return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
    }
    filtered = filtered.filter((e) =>
      (e.participants || []).some((p) => p.personId === person.id || p.personId === person.slug)
    );
  }

  if (params.placeId !== undefined) {
    if (!/^[a-zA-Z0-9_-]+$/.test(params.placeId)) {
      return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
    }
    filtered = filtered.filter((e) => (e as { placeId?: string | null }).placeId === params.placeId);
  }

  if (params.venueId !== undefined) {
    if (!/^[a-zA-Z0-9_-]+$/.test(params.venueId)) {
      return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
    }
    filtered = filtered.filter((e) => (e as { venueId?: string | null }).venueId === params.venueId);
  }

  if (params.country !== undefined) {
    const rawCountry = params.country.trim();
    const canonCountry = resolveCanonicalCountryName(rawCountry);
    if (!rawCountry || canonCountry === "Unknown") {
      return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
    }
    const targetCountryNorm = canonCountry.toLowerCase();
    filtered = filtered.filter(
      (e) => resolveCanonicalCountryName(e.country).toLowerCase() === targetCountryNorm
    );
  }

  if (params.city !== undefined) {
    const rawCity = params.city.trim();
    if (!rawCity || rawCity === "Unknown") {
      return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
    }
    filtered = filtered.filter((e) => isSameHierarchyCity(e.city, rawCity));
  }

  if (params.addressIds) {
    const validIds = params.addressIds.filter((id) => /^[a-zA-Z0-9_-]+$/.test(id));
    if (validIds.length === 0) {
      return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
    }
    const idSet = new Set(validIds);
    filtered = filtered.filter((e) => {
      const aId = (e as { addressId?: string | null }).addressId;
      return Boolean(aId && idSet.has(aId));
    });
  }

  if (params.legacyAddressQuery) {
    const streetTerm = params.legacyAddressQuery.streetAddress.trim();
    const rawCity = (params.legacyAddressQuery.city || "").trim();
    const rawCountry = (params.legacyAddressQuery.country || "").trim();
    if (!streetTerm) {
      return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
    }
    const targetCountryNorm = rawCountry
      ? resolveCanonicalCountryName(rawCountry).toLowerCase()
      : "";
    if (rawCountry && targetCountryNorm === "unknown") {
      return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
    }
    filtered = filtered.filter((e) => {
      if ((e as { addressId?: string | null }).addressId) return false;
      if (!matchesStreetAddressIdentity(e.address, streetTerm, [rawCity || e.city, rawCountry || e.country])) return false;
      if (rawCountry) {
        if (resolveCanonicalCountryName(e.country).toLowerCase() !== targetCountryNorm) {
          return false;
        }
      }
      if (rawCity && rawCity.toLowerCase() !== "unknown") {
        return isSameHierarchyCity(e.city, rawCity);
      }
      return true;
    });
  }

  if (params.placeSlug) {
    filtered = filtered.filter((e) => {
      const slug = `${(e.city || "unknown").toLowerCase().replace(/\s+/g, "-")}-${(e.venueName || "general").toLowerCase().replace(/[^\w]/g, "-").slice(0, 20)}`;
      const countrySlug = (e.country || "").toLowerCase().replace(/\s+/g, "-");
      const citySlug = `${countrySlug}-${(e.city || "").toLowerCase().replace(/\s+/g, "-")}`;
      const searchSlug = params.placeSlug!.toLowerCase();
      const searchClean = searchSlug.replace(/-/g, " ");
      return (
        slug === params.placeSlug ||
        countrySlug === searchSlug ||
        citySlug === searchSlug ||
        (e.city && e.city.toLowerCase().includes(searchClean)) ||
        (e.country && e.country.toLowerCase().includes(searchClean)) ||
        (e.address && e.address.toLowerCase().includes(searchClean))
      );
    });
  }

  filtered.sort((a, b) =>
    params.sortOrder === "asc"
      ? a.startDate.localeCompare(b.startDate)
      : b.startDate.localeCompare(a.startDate)
  );

  const total = filtered.length;
  const sliced = filtered.slice(offset, offset + pageSize).map(mapFallbackEvent);

  return {
    data: sliced,
    count: total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
    error: null,
  };
}

/**
 * Derives a standardized location precision (venue | city | country | unknown)
 * from explicit database precision or inferred place and participant spatial attributes.
 */
export function deriveLocationPrecision(
  rawPrecision?: unknown,
  place?: { venue?: string; city?: string; country?: string; placeType?: string },
  participants?: Participant[]
): LocationPrecision {
  if (rawPrecision === "venue" || rawPrecision === "city" || rawPrecision === "country" || rawPrecision === "unknown") {
    return rawPrecision;
  }
  if (place?.venue || place?.placeType === "venue") {
    return "venue";
  }
  if (participants?.some((p) => p.coordinatePrecision === "venue" || p.coordinatePrecision === "exact" || p.coordinatePrecision === "building")) {
    return "venue";
  }
  if (place?.city && place.city !== "Unknown" && place.city.trim() !== "") {
    return "city";
  }
  if (place?.placeType === "city") {
    return "city";
  }
  if (participants?.some((p) => p.coordinatePrecision === "city")) {
    return "city";
  }
  if (place?.country && place.country !== "Unknown" && place.country.trim() !== "") {
    return "country";
  }
  if (place?.placeType === "country") {
    return "country";
  }
  if (participants?.some((p) => p.coordinatePrecision === "country")) {
    return "country";
  }
  return "unknown";
}

/**
 * Maps raw database event row and related joins into an application EventRecord.
 */
export function mapDatabaseEvent(
  row: Record<string, unknown>,
  placesMap: Map<
    string,
    {
      venue?: string;
      city?: string;
      country?: string;
      streetAddress?: string | null;
      isAddressFallback?: boolean;
      latitude?: number | null;
      longitude?: number | null;
    }
  > = new Map(),
  participantsMap: Map<string, Participant[]> = new Map(),
  sourcesMap: Map<string, string[]> = new Map(),
  sourceEntitiesMap?: Map<string, SourceRecord>,
  quotesMap?: Map<string, { text: string; speaker: string; language: string; timestamp?: string | null }[]>
): EventRecord {
  const id = String(row.id || "");
  const placeId = row.place_id ? String(row.place_id) : "";
  const venueId = row.venue_id ? String(row.venue_id) : "";
  const addressId = row.address_id ? String(row.address_id) : "";
  type MappedPlaceEntry = {
    venue?: string;
    city?: string;
    country?: string;
    streetAddress?: string | null;
    isAddressFallback?: boolean;
    latitude?: number | null;
    longitude?: number | null;
  };
  const placeEntry = placeId ? (placesMap.get(placeId) as MappedPlaceEntry | undefined) : undefined;
  const venueEntry = venueId ? (placesMap.get(venueId) as MappedPlaceEntry | undefined) : undefined;
  const explicitAddressPlace = addressId ? (placesMap.get(addressId) as MappedPlaceEntry | undefined) : undefined;

  const isUsableGeoValue = (v?: string | null): boolean => {
    const t = typeof v === "string" ? v.trim() : "";
    return Boolean(t && t !== "Unknown" && t !== "Location not established" && t !== "National Jurisdiction");
  };

  // Explicit venue_id takes priority over a broader place_id (e.g. country/city place) for venue
  // identity, geography, and coordinates; fill missing fields from placeEntry.
  const venuePlacePair = venueEntry
    ? pickCoordinatePair(venueEntry, placeEntry)
    : pickCoordinatePair(placeEntry || explicitAddressPlace);
  const venuePlace: MappedPlaceEntry = venueEntry
    ? {
        venue: venueEntry.venue || placeEntry?.venue,
        city: isUsableGeoValue(venueEntry.city) ? venueEntry.city : placeEntry?.city,
        country: isUsableGeoValue(venueEntry.country) ? venueEntry.country : placeEntry?.country,
        streetAddress: venueEntry.streetAddress || placeEntry?.streetAddress || null,
        isAddressFallback: venueEntry.isAddressFallback ?? placeEntry?.isAddressFallback,
        latitude: venuePlacePair?.latitude ?? null,
        longitude: venuePlacePair?.longitude ?? null,
      }
    : placeEntry || explicitAddressPlace || {};
  const explicitHasUsableCity = isUsableGeoValue(explicitAddressPlace?.city);
  const explicitHasUsableCountry = isUsableGeoValue(explicitAddressPlace?.country);
  const explicitAddressCoordPair = pickCoordinatePair(explicitAddressPlace);
  const explicitHasCoords = Boolean(explicitAddressCoordPair);
  const hasExplicitAddressGeoOverride = Boolean(
    explicitAddressPlace && (explicitHasUsableCity || explicitHasUsableCountry || explicitHasCoords)
  );
  const explicitCityConflictsWithVenue = Boolean(
    explicitHasUsableCity &&
      isUsableGeoValue(venuePlace.city) &&
      !isSameHierarchyCity(explicitAddressPlace!.city, venuePlace.city)
  );
  const explicitCountryConflictsWithVenue = Boolean(
    explicitHasUsableCountry &&
      isUsableGeoValue(venuePlace.country) &&
      resolveCanonicalCountryName(explicitAddressPlace!.country).toLowerCase() !==
        resolveCanonicalCountryName(venuePlace.country).toLowerCase()
  );
  const geoPlace: MappedPlaceEntry = hasExplicitAddressGeoOverride ? explicitAddressPlace! : venuePlace;

  const explicitAddressText =
    typeof explicitAddressPlace?.streetAddress === "string" && explicitAddressPlace.streetAddress.trim()
      ? explicitAddressPlace.streetAddress.trim()
      : null;
  const participants = participantsMap.get(id) || [];
  const sourceIds = sourcesMap.get(id) || [];
  const rowVenue =
    typeof row.venue_name === "string" && row.venue_name.trim()
      ? row.venue_name.trim()
      : typeof row.venue === "string" && row.venue.trim()
        ? row.venue.trim()
        : undefined;
  const rowAddress =
    typeof row.address === "string" && row.address.trim() ? row.address.trim() : null;
  const rowCity = typeof row.city === "string" && row.city.trim() ? row.city.trim() : undefined;
  const rowCountry = typeof row.country === "string" && row.country.trim() ? row.country.trim() : undefined;

  const resolvedVenueName = venuePlace.isAddressFallback
    ? (rowVenue || venuePlace.venue || undefined)
    : (venuePlace.venue || venueEntry?.venue || rowVenue || undefined);
  const resolvedCity = explicitHasUsableCity
    ? explicitAddressPlace!.city!.trim()
    : !explicitCountryConflictsWithVenue && isUsableGeoValue(venuePlace.city)
      ? venuePlace.city!.trim()
      : (rowCity || "Unknown");
  const resolvedCountry = explicitHasUsableCountry
    ? explicitAddressPlace!.country!.trim()
    : !explicitCityConflictsWithVenue && isUsableGeoValue(venuePlace.country)
      ? venuePlace.country!.trim()
      : (rowCountry || "Unknown");

  const rowCoordPair = pickCoordinatePair(row);
  const venueCoordPair = pickCoordinatePair(venuePlace);
  const rowCityConflictsWithResolved = Boolean(
    isUsableGeoValue(rowCity) &&
      resolvedCity !== "Unknown" &&
      !isSameHierarchyCity(rowCity, resolvedCity)
  );
  const rowCountryConflictsWithResolved = Boolean(
    isUsableGeoValue(rowCountry) &&
      resolvedCountry !== "Unknown" &&
      resolveCanonicalCountryName(rowCountry).toLowerCase() !==
        resolveCanonicalCountryName(resolvedCountry).toLowerCase()
  );
  const explicitGeoConflictsWithPrior =
    explicitCityConflictsWithVenue ||
    explicitCountryConflictsWithVenue ||
    rowCityConflictsWithResolved ||
    rowCountryConflictsWithResolved;

  const directCoordPair = explicitAddressCoordPair
    ? explicitAddressCoordPair
    : hasExplicitAddressGeoOverride
      ? (explicitGeoConflictsWithPrior ? null : rowCoordPair)
      : (venueCoordPair || rowCoordPair);
  const canQueryCityFallback =
    !hasExplicitAddressGeoOverride || (resolvedCity !== "Unknown" && resolvedCountry !== "Unknown");
  const gazetteerMatch =
    !directCoordPair && canQueryCityFallback
      ? resolveGazetteerCoordinates({
          venue: hasExplicitAddressGeoOverride ? undefined : resolvedVenueName,
          city: resolvedCity === "Unknown" ? undefined : resolvedCity,
          country: resolvedCountry === "Unknown" ? undefined : resolvedCountry,
        })
      : null;
  const finalCoordPair = directCoordPair || pickCoordinatePair(gazetteerMatch);
  const finalLat = finalCoordPair?.latitude ?? null;
  const finalLng = finalCoordPair?.longitude ?? null;
  const derivedPrecision = deriveLocationPrecision(
    row.location_precision,
    {
      ...geoPlace,
      venue: hasExplicitAddressGeoOverride && !explicitHasCoords && !directCoordPair ? undefined : resolvedVenueName,
      city: resolvedCity === "Unknown" ? undefined : resolvedCity,
      country: resolvedCountry === "Unknown" ? undefined : resolvedCountry,
    },
    participants
  );
  const locationPrecision: LocationPrecision =
    (!directCoordPair && gazetteerMatch?.source === "city" && derivedPrecision === "venue")
      ? "city"
      : (finalLat == null || finalLng == null) && derivedPrecision === "venue"
        ? "unknown"
        : derivedPrecision;
  const venueFallbackAddress =
    !addressId && typeof venuePlace.streetAddress === "string" && venuePlace.streetAddress.trim()
      ? venuePlace.streetAddress.trim()
      : null;
  const isAddressInheritedFromVenue = Boolean(!explicitAddressText && !rowAddress && venueFallbackAddress);
  const sources = sourceEntitiesMap
    ? sourceIds.map((sId) => sourceEntitiesMap.get(sId)).filter((s): s is SourceRecord => Boolean(s))
    : [];

  return {
    id,
    slug: String(row.slug || id),
    eventName: String(row.title || "Untitled Event"),
    startDate: normalizeIsoDate(row.start_date || ""),
    endDate: row.end_date ? normalizeIsoDate(row.end_date) : undefined,
    datePrecision: (String(row.temporal_precision || "exact-day")) as Precision,
    timePrecision: (row.time_precision ? String(row.time_precision) : undefined) as Precision | undefined,
    localStartTime: row.local_start_time ? String(row.local_start_time) : undefined,
    localEndTime: row.local_end_time ? String(row.local_end_time) : undefined,
    utcStartTime: row.utc_start_time ? String(row.utc_start_time) : undefined,
    utcEndTime: row.utc_end_time ? String(row.utc_end_time) : undefined,
    dayOfWeek: row.day_of_week ? String(row.day_of_week) : deriveDayOfWeek(normalizeIsoDate(row.start_date || "")) || undefined,
    timezoneId: row.timezone_id ? String(row.timezone_id) : undefined,
    utcOffsetSeconds: typeof row.utc_offset_seconds === "number" ? row.utc_offset_seconds : undefined,
    timezoneAbbreviation: row.timezone_abbreviation ? String(row.timezone_abbreviation) : undefined,
    dstObserved: typeof row.dst_observed === "boolean" ? row.dst_observed : undefined,
    timezoneConfidence: row.timezone_confidence ? String(row.timezone_confidence) : undefined,
    timeConversionMethod: row.time_conversion_method ? String(row.time_conversion_method) : undefined,
    timeStandard: row.time_standard ? String(row.time_standard) : undefined,
    durationSeconds: typeof row.duration_seconds === "number" ? row.duration_seconds : undefined,
    durationPrecision: row.duration_precision ? String(row.duration_precision) : undefined,
    durationBasis: row.duration_basis ? String(row.duration_basis) : undefined,
    holidayApplicable: typeof row.holiday_applicable === "boolean" ? row.holiday_applicable : undefined,
    holidayName: row.holiday_name ? String(row.holiday_name) : undefined,
    holidayType: row.holiday_type ? String(row.holiday_type) : undefined,
    holidayJurisdiction: row.holiday_jurisdiction ? String(row.holiday_jurisdiction) : undefined,
    locationPrecision,
    city: resolvedCity,
    country: resolvedCountry,
    venueName: resolvedVenueName,
    subvenue: row.subvenue ? String(row.subvenue) : undefined,
    address: explicitAddressText || rowAddress || venueFallbackAddress || null,
    ...(isAddressInheritedFromVenue ? { addressInheritedFromVenue: true } : {}),
    addressId: addressId || undefined,
    latitude: finalLat,
    longitude: finalLng,
    summary: String(row.summary || ""),
    description: row.description ? String(row.description) : undefined,
    verificationStatus: (row.verification_status as "verified" | "provisional" | "disputed") || "provisional",
    confidence: (row.confidence as Confidence) || (typeof row.confidence_score === "number" ? (row.confidence_score < 0.6 ? "limited" : row.confidence_score < 0.7 ? "moderate" : "confirmed") : "limited"),
    confidenceScore: typeof row.confidence_score === "number" ? row.confidence_score : 0.0,
    reviewedAt: row.reviewed_at
      ? String(row.reviewed_at)
      : row.reviewedAt
        ? String(row.reviewedAt)
        : undefined,
    sourceIds: Array.isArray(sourceIds) ? sourceIds : [],
    sources: sources,
    participants: Array.isArray(participants) ? participants : [],
    categories: [String(row.event_type || "diplomatic")],
    eventTypes: [String(row.event_type || "historical-action")],
    quotes: quotesMap?.get(id) || [],
    organisations: [],
    medium: Array.isArray(sources) && sources.length > 0
      ? Array.from(new Set(sources.map((s) => s.sourceType).filter((t): t is string => Boolean(t))))
      : [],
    media: [],
    provenance: [],
    conflictingClaims: [],
  };
}

export { formatEventVenue, formatEventLocation } from "./utils";

function formatUnknownError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  if (
    typeof err === "object" &&
    err !== null &&
    "message" in err &&
    typeof (err as { message?: unknown }).message === "string" &&
    (err as { message: string }).message.trim().length > 0
  ) {
    return (err as { message: string }).message;
  }
  return fallback;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  if (items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const poolSize = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(
    Array.from({ length: poolSize }, async () => {
      while (nextIdx < items.length) {
        const currentIdx = nextIdx++;
        results[currentIdx] = await worker(items[currentIdx]);
      }
    })
  );
  return results;
}

const HYDRATION_QUERY_CONCURRENCY = 8;

/**
 * Hydrates an array of raw event rows with places, venues, addresses, participants, and source references.
 */
async function hydrateEventRows(
  supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>,
  eventRows: Record<string, unknown>[]
): Promise<EventRecord[]> {
  if (!eventRows || eventRows.length === 0) return [];

  const eventIds = eventRows.map((e) => String(e.id || ""));
  const placeIds = Array.from(new Set(eventRows.map((e) => e.place_id ? String(e.place_id) : "").filter(Boolean)));
  const venueIds = Array.from(new Set(eventRows.map((e) => e.venue_id ? String(e.venue_id) : "").filter(Boolean)));
  const directAddressIds = Array.from(new Set(eventRows.map((e) => e.address_id ? String(e.address_id) : "").filter(Boolean)));

  const placesMap = new Map<
    string,
    {
      venue?: string;
      city?: string;
      country?: string;
      streetAddress?: string | null;
      isAddressFallback?: boolean;
      latitude?: number | null;
      longitude?: number | null;
    }
  >();
  const venueAddressIds = new Set<string>();
  const venuesMap = new Map<string, { id: string; name: string; address_id?: string | null; latitude?: number | null; longitude?: number | null }>();

  const EVENT_ID_CHUNK_SIZE = 100;
  const eventIdChunks: string[][] = [];
  for (let eIdx = 0; eIdx < eventIds.length; eIdx += EVENT_ID_CHUNK_SIZE) {
    const eventIdChunk = eventIds.slice(eIdx, eIdx + EVENT_ID_CHUNK_SIZE);
    eventIdChunks.push(eventIdChunk);
  }

  // Wave 1: Fetch places, venues, event_people, event_sources, and quotes concurrently
  const [placeBatches, venueBatches, participantBatches, sourceLinkBatches, quoteBatches] = await Promise.all([
    runWithConcurrency(chunkArray(placeIds, 200), HYDRATION_QUERY_CONCURRENCY, async (chunk) => {
      const { data: placeRows, error: placeError } = await supabase
        .from("places")
        .select("id, venue, city, country, latitude, longitude")
        .in("id", chunk);
      if (placeError) throw placeError;
      return placeRows || [];
    }),
    runWithConcurrency(chunkArray(venueIds, 200), HYDRATION_QUERY_CONCURRENCY, async (chunk) => {
      const { data: venueRows, error: venueError } = await supabase
        .from("venues")
        .select("id, name, address_id, latitude, longitude")
        .in("id", chunk);
      if (venueError) {
        throw venueError;
      }
      return venueRows || [];
    }),
    runWithConcurrency(eventIdChunks, HYDRATION_QUERY_CONCURRENCY, async (eventIdChunk) => {
      const rows: Record<string, unknown>[] = [];
      const batchSize = 1000;
      let page = 0;
      while (true) {
        const from = page * batchSize;
        const to = from + batchSize - 1;
        const { data, error } = await supabase
          .from("event_people")
          .select("id, event_id, person_id, role_label, presence_confidence, capacity_title, attendance_mode, is_central_figure, precedence_order, prominence, remote_location, notes")
          .in("event_id", eventIdChunk)
          .order("event_id", { ascending: true })
          .order("person_id", { ascending: true })
          .range(from, to);
        if (error) throw error;
        if (!data || data.length === 0) break;
        rows.push(...data);
        if (data.length < batchSize) break;
        page++;
      }
      return rows;
    }),
    runWithConcurrency(eventIdChunks, HYDRATION_QUERY_CONCURRENCY, async (eventIdChunk) => {
      const rows: Record<string, unknown>[] = [];
      const batchSize = 1000;
      let page = 0;
      while (true) {
        const from = page * batchSize;
        const to = from + batchSize - 1;
        const { data, error } = await supabase
          .from("event_sources")
          .select("event_id, source_id, is_primary")
          .in("event_id", eventIdChunk)
          .order("event_id", { ascending: true })
          .order("is_primary", { ascending: false })
          .order("source_id", { ascending: true })
          .range(from, to);
        if (error) throw error;
        if (!data || data.length === 0) break;
        rows.push(...data);
        if (data.length < batchSize) break;
        page++;
      }
      return rows;
    }),
    runWithConcurrency(eventIdChunks, HYDRATION_QUERY_CONCURRENCY, async (eventIdChunk) => {
      const rows: Record<string, unknown>[] = [];
      const batchSize = 1000;
      let qPage = 0;
      while (true) {
        const from = qPage * batchSize;
        const to = from + batchSize - 1;
        const { data: rawQuotes, error: quotesError } = await supabase
          .from("quotes")
          .select("event_id, quote, speaker_id, language, timestamp_in_media")
          .in("event_id", eventIdChunk)
          .order("event_id", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to);
        if (quotesError) throw quotesError;
        if (!rawQuotes || rawQuotes.length === 0) break;
        rows.push(...rawQuotes);
        if (rawQuotes.length < batchSize) break;
        qPage++;
      }
      return rows;
    }),
  ]);

  placeBatches.flat().forEach((p) => placesMap.set(p.id, p));
  venueBatches.flat().forEach((v) => {
    venuesMap.set(v.id, v);
    if (v.address_id) venueAddressIds.add(v.address_id);
  });

  const participantRows = participantBatches.flat();
  const sourceRows = sourceLinkBatches.flat();
  const quoteRows = quoteBatches.flat();

  const typedParticipants = participantRows as {
    id?: number | string;
    event_id: string;
    person_id: string;
    role_label?: string;
    presence_confidence?: string;
    capacity_title?: string;
    attendance_mode?: string;
    is_central_figure?: boolean;
    precedence_order?: number | null;
    prominence?: string;
    remote_location?: RemoteLocation | null;
    notes?: string | null;
  }[];

  const sourcesMap = new Map<string, string[]>();
  const allSourceIds = new Set<string>();
  (sourceRows as { event_id: string; source_id: string; is_primary?: boolean | null }[]).forEach((s) => {
    const list = sourcesMap.get(s.event_id) || [];
    if (s.is_primary) {
      list.unshift(s.source_id);
    } else {
      list.push(s.source_id);
    }
    const deduped = Array.from(new Set(list));
    sourcesMap.set(s.event_id, deduped);
    allSourceIds.add(s.source_id);
  });

  const allAddressIds = Array.from(new Set([...directAddressIds, ...venueAddressIds]));
  const combinedPersonIds = Array.from(
    new Set([
      ...typedParticipants.map((p) => p.person_id).filter(Boolean),
      ...quoteRows.map((q) => String(q.speaker_id || "")).filter(Boolean),
    ])
  );
  const participantLocationIds = typedParticipants
    .filter((p) => allowsPrincipalCoordinateFallback(p.remote_location))
    .map((p) => p.id)
    .filter((id): id is number | string => id != null);

  // Wave 2: Fetch addresses, people (participants + quote speakers), principal locations, and sources concurrently
  const [addressBatches, peopleBatches, locationBatches, sourceEntityBatches] = await Promise.all([
    runWithConcurrency(chunkArray(allAddressIds, 200), HYDRATION_QUERY_CONCURRENCY, async (chunk) => {
      const { data: addressRows, error: addressError } = await supabase
        .from("addresses")
        .select("id, city, country_code, latitude, longitude, formatted_english, formatted_local, descriptive_location")
        .in("id", chunk);
      if (addressError) {
        throw addressError;
      }
      return addressRows || [];
    }),
    runWithConcurrency(chunkArray(combinedPersonIds, 250), HYDRATION_QUERY_CONCURRENCY, async (chunk) => {
      const { data: peopleData, error: peopleError } = await supabase
        .from("people")
        .select("id, slug, canonical_name, display_name")
        .in("id", chunk);
      if (peopleError) throw peopleError;
      return peopleData || [];
    }),
    runWithConcurrency(chunkArray(participantLocationIds, 100), HYDRATION_QUERY_CONCURRENCY, async (chunk) => {
      const { data: locRows, error: locError } = await supabase
        .from("event_person_locations")
        .select("event_person_id, latitude, longitude")
        .in("event_person_id", chunk)
        .eq("is_principal_location", true);
      if (locError) throw locError;
      return locRows || [];
    }),
    runWithConcurrency(chunkArray(Array.from(allSourceIds), 250), HYDRATION_QUERY_CONCURRENCY, async (chunk) => {
      const { data: rawSources, error: sourcesError } = await supabase
        .from("sources")
        .select("*")
        .in("id", chunk);
      if (sourcesError) throw sourcesError;
      return rawSources || [];
    }),
  ]);

  const addressesMap = new Map<string, { id: string; city?: string | null; country?: string | null; latitude?: number | null; longitude?: number | null; formatted_english?: string | null; formatted_local?: string | null; descriptive_location?: string | null }>();
  addressBatches.flat().forEach((a) => {
    const rawCode = (a as { country_code?: string | null }).country_code || null;
    const resolvedCountry = rawCode ? resolveCanonicalCountryName(rawCode) : null;
    addressesMap.set(a.id, {
      ...a,
      country: resolvedCountry && resolvedCountry !== "Unknown" ? resolvedCountry : rawCode,
    });
  });

  venuesMap.forEach((v) => {
    const addr = v.address_id ? addressesMap.get(v.address_id) : undefined;
    const addrStreet = (addr?.formatted_english || "").trim() || (addr?.formatted_local || "").trim() || null;
    const vCoordPair = pickCoordinatePair(v, addr);
    placesMap.set(v.id, {
      venue: v.name,
      city: addr?.city || "Unknown",
      country: addr?.country || "Unknown",
      streetAddress: addrStreet,
      latitude: vCoordPair?.latitude ?? null,
      longitude: vCoordPair?.longitude ?? null,
    });
  });

  addressesMap.forEach((a) => {
    if (!placesMap.has(a.id)) {
      const addrStreet = (a.formatted_english || "").trim() || (a.formatted_local || "").trim() || null;
      placesMap.set(a.id, {
        venue: a.descriptive_location || undefined,
        streetAddress: addrStreet,
        isAddressFallback: true,
        city: a.city || "Unknown",
        country: a.country || "Unknown",
        latitude: typeof a.latitude === "number" ? a.latitude : null,
        longitude: typeof a.longitude === "number" ? a.longitude : null,
      });
    }
  });

  const personNames = new Map<string, string>();
  const personSlugs = new Map<string, string>();
  peopleBatches.flat().forEach((p) => {
    personNames.set(p.id, p.display_name || p.canonical_name);
    if (p.slug) personSlugs.set(p.id, p.slug);
  });

  const principalLocations = new Map<string, { latitude?: number | null; longitude?: number | null }>();
  locationBatches.flat().forEach((row) => principalLocations.set(String(row.event_person_id), row));

  const participantsMap = new Map<string, Participant[]>();
  typedParticipants.forEach((p) => {
    if (p.notes === "merged-candidate-mismatch") return;
    const list = participantsMap.get(p.event_id) || [];
    const { role, association } = parseParticipantRoleAndAssociation(p.role_label, p.capacity_title);
    const normalizedRemote = normalizeRemoteLocation(p.remote_location);
    const allowPrincipalCoords = allowsPrincipalCoordinateFallback(p.remote_location);
    const principal = p.id != null ? principalLocations.get(String(p.id)) : undefined;
    list.push({
      personId: p.person_id,
      slug: personSlugs.get(p.person_id),
      name: personNames.get(p.person_id) || p.person_id,
      role,
      association,
      presenceConfidence: isConfidence(p.presence_confidence) ? p.presence_confidence : undefined,
      capacityTitle: validateCapacityTitle(p.capacity_title),
      attendanceMode: isAttendanceMode(p.attendance_mode) ? p.attendance_mode : undefined,
      isCentralFigure: Boolean(p.is_central_figure),
      precedenceOrder: typeof p.precedence_order === "number" ? p.precedence_order : undefined,
      prominence: isParticipantProminence(p.prominence) ? p.prominence : undefined,
      remoteLocation: normalizedRemote,
      latitude: normalizedRemote?.latitude ?? (allowPrincipalCoords ? principal?.latitude : null) ?? null,
      longitude: normalizedRemote?.longitude ?? (allowPrincipalCoords ? principal?.longitude : null) ?? null,
    });
    participantsMap.set(p.event_id, list);
  });
  participantsMap.forEach((list, eventId) => {
    participantsMap.set(eventId, sortParticipantsByPrecedence(list));
  });

  const sourceEntitiesMap = new Map<string, SourceRecord>();
  sourceEntityBatches.flat().forEach((src) => {
    sourceEntitiesMap.set(src.id, mapDatabaseSource(src));
  });

  const quotesMap = new Map<string, { text: string; speaker: string; language: string; timestamp?: string | null }[]>();
  quoteRows.forEach((q) => {
    const evId = String(q.event_id || "");
    const list = quotesMap.get(evId) || [];
    const speakerId = String(q.speaker_id || "");
    list.push({
      text: String(q.quote || ""),
      speaker: personNames.get(speakerId) || speakerId || "Unknown Speaker",
      language: String(q.language || "en"),
      timestamp: q.timestamp_in_media ? String(q.timestamp_in_media) : null,
    });
    quotesMap.set(evId, list);
  });

  return eventRows.map((row) =>
    mapDatabaseEvent(row, placesMap, participantsMap, sourcesMap, sourceEntitiesMap, quotesMap)
  );
}

/**
 * Retrieves a paginated list of published events with optional filtering.
 */
export async function getEvents(
  params: EventFilters = {},
  supabaseClient?: unknown
): Promise<PaginatedResult<EventRecord>> {
  const page = Math.max(1, params.page || 1);
  const pageSize = Math.min(100, Math.max(1, params.limit || 50));
  const offset = (page - 1) * pageSize;

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supabase = (supabaseClient !== undefined ? supabaseClient : (await createClient())) as any;
    if (!supabase) {
      if (process.env.NODE_ENV === "production") {
        return {
          data: [],
          count: 0,
          page,
          pageSize,
          totalPages: 0,
          error: "Database configuration unavailable in production environment",
        };
      }
      return getFallbackEventsResult(params);
    }

    const selectColumns = params.personSlug
      ? "*, event_people!inner(person_id, notes)"
      : "*";

    // Fail-closed parameter validations before constructing or executing event queries
    if (params.year !== undefined) {
      const yr = params.year.trim();
      if (!/^\d{4}$/.test(yr)) {
        return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
      }
    }

    let resolvedPersonData: { id: string } | null = null;
    if (params.personSlug) {
      const safePersonSlug = params.personSlug.trim();
      if (!/^[a-zA-Z0-9_-]+$/.test(safePersonSlug)) {
        return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
      }
      const { data: personData, error: personError } = await supabase
        .from("people")
        .select("id")
        .eq("publication_status", "published")
        .or(`slug.eq.${safePersonSlug},id.eq.${safePersonSlug}`)
        .maybeSingle();

      if (personError) {
        return {
          data: [],
          count: 0,
          page,
          pageSize,
          totalPages: 0,
          error: personError.message,
        };
      }

      if (!personData) {
        return {
          data: [],
          count: 0,
          page,
          pageSize,
          totalPages: 0,
          error: null,
        };
      }

      resolvedPersonData = personData;
    }

    if (params.placeId !== undefined && !/^[a-zA-Z0-9_-]+$/.test(params.placeId)) {
      return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
    }

    if (params.venueId !== undefined && !/^[a-zA-Z0-9_-]+$/.test(params.venueId)) {
      return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
    }

    let countryVariants: string[] = [];
    if (params.country !== undefined) {
      const rawCountry = params.country.trim();
      countryVariants = getCountryMatchVariants(rawCountry);
      if (!rawCountry || countryVariants.length === 0) {
        return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
      }
    }

    let cityVariants: string[] = [];
    if (params.city !== undefined) {
      const rawCity = params.city.trim();
      cityVariants = getHierarchyCityVariants(rawCity);
      if (!rawCity || cityVariants.length === 0) {
        return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
      }
    }

    let validAddressIds: string[] = [];
    if (params.addressIds) {
      validAddressIds = params.addressIds.filter((id) => /^[a-zA-Z0-9_-]+$/.test(id));
      if (validAddressIds.length === 0) {
        return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
      }
    }

    let legacyStreet = "";
    let legacyCountryVariants: string[] = [];
    let legacyCityVariants: string[] = [];
    let legacyRawCity = "";
    if (params.legacyAddressQuery) {
      legacyStreet = params.legacyAddressQuery.streetAddress.trim();
      if (!legacyStreet) {
        return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
      }
      const rawLegacyCountry = (params.legacyAddressQuery.country || "").trim();
      legacyCountryVariants = rawLegacyCountry ? getCountryMatchVariants(rawLegacyCountry) : [];
      if (rawLegacyCountry && legacyCountryVariants.length === 0) {
        return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
      }
      legacyRawCity = (params.legacyAddressQuery.city || "").trim();
      if (legacyRawCity && legacyRawCity !== "Unknown") {
        legacyCityVariants = getHierarchyCityVariants(legacyRawCity);
      }
    }

    let resolvedPlaceSlugFilter: { pId?: string; vId?: string; cleanPattern?: string } | null = null;
    if (params.placeSlug) {
      if (!/^[a-zA-Z0-9_-]+$/.test(params.placeSlug)) {
        return {
          data: [],
          count: 0,
          page,
          pageSize,
          totalPages: 0,
          error: null,
        };
      }

      const [{ data: placeData, error: placeError }, { data: venueData, error: venueError }] = await Promise.all([
        supabase
          .from("places")
          .select("id")
          .or(`slug.eq.${params.placeSlug},id.eq.${params.placeSlug}`)
          .maybeSingle(),
        supabase
          .from("venues")
          .select("id")
          .or(`id.eq.${params.placeSlug},id.eq.ven-${params.placeSlug},id.eq.plc-${params.placeSlug}`)
          .maybeSingle(),
      ]);

      if (placeError) {
        return {
          data: [],
          count: 0,
          page,
          pageSize,
          totalPages: 0,
          error: placeError.message,
        };
      }

      if (venueError) {
        return {
          data: [],
          count: 0,
          page,
          pageSize,
          totalPages: 0,
          error: venueError.message,
        };
      }

      const cleanPattern = params.placeSlug.replace(/[-_]+/g, " ").trim();
      if (!placeData?.id && !venueData?.id && !cleanPattern) {
        return { data: [], count: 0, page, pageSize, totalPages: 0, error: null };
      }
      resolvedPlaceSlugFilter = {
        pId: placeData?.id,
        vId: venueData?.id,
        cleanPattern,
      };
    }

    const sortAscending = params.sortOrder === "asc";

    const buildQuery = () => {
      let query = supabase
        .from("events")
        .select(selectColumns, { count: "exact" })
        .eq("publication_status", "published");
      if (typeof query.neq === "function") {
        query = query.neq("verification_status", "retracted");
      }
      query = query
        .order("start_date", { ascending: sortAscending })
        .order("id", { ascending: true });

      if (params.search && params.search.trim()) {
        const escaped = escapePostgrestValue(escapeIlikePattern(params.search.trim()));
        query = query.or(`title.ilike."%${escaped}%",summary.ilike."%${escaped}%"`);
      }

      if (params.year !== undefined) {
        query = query.like("start_date", `${params.year.trim()}%`);
      }

      if (params.verification) {
        query = query.eq("verification_status", params.verification);
      }

      if (params.category && params.category !== "All") {
        const rawCat = params.category.trim();
        if (typeof query.ilike === "function") {
          query = query.ilike("event_type", escapeIlikePattern(rawCat));
        } else {
          query = query.eq("event_type", rawCat);
        }
      }

      if (resolvedPersonData) {
        const personData = resolvedPersonData;
        query = query.eq("event_people.person_id", personData.id);
        if (typeof query.or === "function") {
          query = query.or("notes.is.null,notes.neq.merged-candidate-mismatch", { foreignTable: "event_people" });
        }
      }

      if (params.placeId !== undefined) {
        query = query.eq("place_id", params.placeId);
      }

      if (params.venueId !== undefined) {
        query = query.eq("venue_id", params.venueId);
      }

      if (params.country !== undefined) {
        if (countryVariants.length === 1) {
          query = query.eq("country", countryVariants[0]);
        } else if (typeof query.in === "function") {
          query = query.in("country", countryVariants);
        } else if (typeof query.or === "function") {
          query = query.or(
            countryVariants.map((c) => `country.eq."${escapePostgrestValue(c)}"`).join(",")
          );
        } else {
          query = query.eq("country", countryVariants[0]);
        }
      }

      if (params.city !== undefined) {
        if (cityVariants.length > 1 && typeof query.or === "function") {
          query = query.or(
            cityVariants.map((c) => `city.ilike."${escapePostgrestValue(escapeIlikePattern(c))}"`).join(",")
          );
        } else if (cityVariants.length > 1 && typeof query.in === "function") {
          query = query.in("city", cityVariants);
        } else if (typeof query.ilike === "function") {
          query = query.ilike("city", escapeIlikePattern(cityVariants[0]));
        } else {
          query = query.eq("city", cityVariants[0]);
        }
      }

      if (params.addressIds) {
        if (validAddressIds.length === 1) {
          query = query.eq("address_id", validAddressIds[0]);
        } else if (typeof query.in === "function") {
          query = query.in("address_id", validAddressIds);
        } else {
          query = query.or(validAddressIds.map((id) => `address_id.eq.${id}`).join(","));
        }
      }

      if (params.legacyAddressQuery) {
        query = typeof query.is === "function" ? query.is("address_id", null) : query.eq("address_id", null);
        const streetCore = extractStreetAddressCore(legacyStreet);
        const toWhitespaceFlexibleIlike = (raw: string, forPostgrestOr: boolean): string =>
          raw
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .map((tok) => {
              const ilikeEscaped = escapeIlikePattern(tok);
              return forPostgrestOr ? escapePostgrestValue(ilikeEscaped) : ilikeEscaped;
            })
            .join("%");
        const streetPatternClauses = new Set<string>();
        for (const cand of [legacyStreet, streetCore]) {
          const trimmedCand = cand.trim();
          if (!trimmedCand) continue;
          const wsCand = toWhitespaceFlexibleIlike(trimmedCand, true);
          if (!wsCand) continue;
          streetPatternClauses.add(`address.ilike."${wsCand}"`);
          streetPatternClauses.add(`address.ilike."${wsCand},%"`);
          streetPatternClauses.add(`address.ilike."${wsCand} %"`);
        }
        const fallbackStreetPattern = toWhitespaceFlexibleIlike(streetCore || legacyStreet, false);
        if (typeof query.or === "function") {
          query = query.or(Array.from(streetPatternClauses).join(","));
        } else if (typeof query.ilike === "function") {
          query = query.ilike("address", fallbackStreetPattern);
        } else {
          query = query.eq("address", streetCore || legacyStreet);
        }
        if (legacyRawCity && legacyRawCity !== "Unknown") {
          if (legacyCityVariants.length > 1 && typeof query.or === "function") {
            query = query.or(
              legacyCityVariants.map((c) => `city.ilike."${escapePostgrestValue(escapeIlikePattern(c))}"`).join(",")
            );
          } else if (typeof query.ilike === "function") {
            query = query.ilike("city", escapeIlikePattern(legacyRawCity));
          } else {
            query = query.eq("city", legacyRawCity);
          }
        }
        if (legacyCountryVariants.length > 0) {
          if (legacyCountryVariants.length === 1) {
            query = query.eq("country", legacyCountryVariants[0]);
          } else if (typeof query.in === "function") {
            query = query.in("country", legacyCountryVariants);
          } else if (typeof query.or === "function") {
            query = query.or(
              legacyCountryVariants.map((c) => `country.eq."${escapePostgrestValue(c)}"`).join(",")
            );
          } else {
            query = query.eq("country", legacyCountryVariants[0]);
          }
        }
      }

      if (resolvedPlaceSlugFilter) {
        const { pId, vId, cleanPattern } = resolvedPlaceSlugFilter;
        if (pId && vId) {
          query = query.or(`place_id.eq.${pId},venue_id.eq.${vId}`);
        } else if (pId) {
          query = query.eq("place_id", pId);
        } else if (vId) {
          query = query.eq("venue_id", vId);
        } else if (cleanPattern) {
          query = query.or(`country.ilike.%${cleanPattern}%,city.ilike.%${cleanPattern}%,address.ilike.%${cleanPattern}%,venue_name.ilike.%${cleanPattern}%`);
        }
      }

      return query;
    };

    const needsExactPostFilter = Boolean(
      params.legacyAddressQuery || params.city !== undefined || params.country !== undefined
    );

    const legacyTargetCountryNorm =
      params.legacyAddressQuery?.country?.trim()
        ? resolveCanonicalCountryName(params.legacyAddressQuery.country.trim()).toLowerCase()
        : "";
    const legacyTargetCity = (params.legacyAddressQuery?.city || "").trim();
    const filterTargetCity = params.city !== undefined ? params.city.trim() : "";
    const filterTargetCountryNorm =
      params.country !== undefined ? resolveCanonicalCountryName(params.country).toLowerCase() : "";

    const matchesExactEventRowFilters = (r: Record<string, unknown>): boolean => {
      if (params.legacyAddressQuery) {
        if (r.address_id) return false;
        if (
          !matchesStreetAddressIdentity(
            typeof r.address === "string" ? r.address : null,
            legacyStreet,
            [
              legacyTargetCity || (typeof r.city === "string" ? r.city : null),
              params.legacyAddressQuery.country || (typeof r.country === "string" ? r.country : null),
            ]
          )
        ) {
          return false;
        }
        if (legacyTargetCountryNorm) {
          const rowCountryNorm = resolveCanonicalCountryName(
            typeof r.country === "string" ? r.country : null
          ).toLowerCase();
          if (rowCountryNorm !== legacyTargetCountryNorm) return false;
        }
        if (legacyTargetCity && legacyTargetCity.toLowerCase() !== "unknown") {
          if (!isSameHierarchyCity(typeof r.city === "string" ? r.city : null, legacyTargetCity)) {
            return false;
          }
        }
      }
      if (params.city !== undefined) {
        if (!isSameHierarchyCity(typeof r.city === "string" ? r.city : null, filterTargetCity)) {
          return false;
        }
      }
      if (params.country !== undefined) {
        const rowCountryNorm = resolveCanonicalCountryName(
          typeof r.country === "string" ? r.country : null
        ).toLowerCase();
        if (rowCountryNorm !== filterTargetCountryNorm) return false;
      }
      return true;
    };

    let filteredEventRows: Record<string, unknown>[] = [];
    let totalExactCount = 0;

    if (!needsExactPostFilter) {
      const { data: eventRows, count, error } = await buildQuery().range(offset, offset + pageSize - 1);
      if (error) {
        return {
          data: [],
          count: 0,
          page,
          pageSize,
          totalPages: 0,
          error: error.message,
        };
      }
      filteredEventRows = (eventRows || []) as unknown as Record<string, unknown>[];
      totalExactCount = count ?? filteredEventRows.length;
    } else {
      // Page through SQL candidates using keyset cursor pagination over (start_date DESC, id ASC)
      // so concurrent withdrawal of an earlier row cannot shift offsets and skip still-published events.
      const SQL_BATCH_SIZE = Math.max(pageSize, 500);
      let sqlOffset = 0;
      let cursorStartDate: string | null = null;
      let cursorId: string | null = null;
      const seenSqlRowIds = new Set<string>();
      let reportedTotal: number | null = null;

      while (true) {
        const query = buildQuery();
        const canUseKeysetCursor =
          cursorStartDate !== null &&
          cursorId !== null &&
          typeof query.or === "function" &&
          typeof query.limit === "function";
        const isFirstBatch = !canUseKeysetCursor && cursorStartDate === null && sqlOffset === 0;

        const dateCmp = sortAscending ? "gt" : "lt";
        const batchPromise = canUseKeysetCursor
          ? query
              .or(`start_date.${dateCmp}.${cursorStartDate},and(start_date.eq.${cursorStartDate},id.gt.${cursorId})`)
              .limit(SQL_BATCH_SIZE)
          : cursorStartDate === null && typeof query.limit === "function"
            ? query.limit(SQL_BATCH_SIZE)
            : query.range(sqlOffset, sqlOffset + SQL_BATCH_SIZE - 1);

        const { data: batchRows, count: batchCount, error: batchError } = await batchPromise;
        if (batchError) {
          return {
            data: [],
            count: 0,
            page,
            pageSize,
            totalPages: 0,
            error: batchError.message,
          };
        }
        if (typeof batchCount === "number" && reportedTotal === null) {
          reportedTotal = batchCount;
        }
        const rawRows = (batchRows || []) as unknown as Record<string, unknown>[];
        if (rawRows.length === 0) break;

        let addedInBatch = 0;
        for (const r of rawRows) {
          const rowKey = r.id != null ? String(r.id) : "";
          if (rowKey) {
            if (seenSqlRowIds.has(rowKey)) continue;
            seenSqlRowIds.add(rowKey);
          }
          addedInBatch++;
          if (matchesExactEventRowFilters(r)) {
            if (totalExactCount >= offset && filteredEventRows.length < pageSize) {
              filteredEventRows.push(r);
            }
            totalExactCount++;
          }
        }

        const lastRow = rawRows[rawRows.length - 1];
        const nextStartDate =
          lastRow && typeof lastRow.start_date === "string" && lastRow.start_date.trim()
            ? lastRow.start_date.trim()
            : null;
        const nextId =
          lastRow && lastRow.id != null && String(lastRow.id).trim()
            ? String(lastRow.id).trim()
            : null;

        if (addedInBatch === 0) break;
        if (nextStartDate !== null && nextId !== null && typeof query.or === "function" && typeof query.limit === "function") {
          cursorStartDate = nextStartDate;
          cursorId = nextId;
        } else {
          sqlOffset += rawRows.length;
        }
        // Stop immediately when the first response already contains every matching row,
        // or when a keyset cursor query's own remaining count proves no rows remain after this batch.
        // Never compare a later keyset batch against the first response's stale reportedTotal.
        if ((isFirstBatch || canUseKeysetCursor) && typeof batchCount === "number" && rawRows.length >= batchCount) {
          break;
        }
        // A short keyset response can be a server-side row cap, so only an empty batch or exact count ends a keyset scan
        if (rawRows.length < SQL_BATCH_SIZE && !canUseKeysetCursor && cursorStartDate === null && (reportedTotal === null || sqlOffset >= reportedTotal)) {
          break;
        }
      }
    }

    if (filteredEventRows.length === 0) {
      return {
        data: [],
        count: totalExactCount,
        page,
        pageSize,
        totalPages: Math.ceil(totalExactCount / pageSize),
        error: null,
      };
    }

    try {
      const events = await hydrateEventRows(supabase, filteredEventRows);
      const total = Math.max(events.length, totalExactCount);

      return {
        data: events,
        count: total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
        error: null,
      };
    } catch (hydrateError: unknown) {
      return {
        data: [],
        count: totalExactCount,
        page,
        pageSize,
        totalPages: Math.ceil(totalExactCount / pageSize),
        error: formatUnknownError(hydrateError, "Failed to hydrate events"),
      };
    }
  } catch (err: unknown) {
    if (process.env.NODE_ENV === "production") {
      return {
        data: [],
        count: 0,
        page,
        pageSize,
        totalPages: 0,
        error: formatUnknownError(err, "Internal database error"),
      };
    }
    return getFallbackEventsResult(params);
  }
}

/**
 * Retrieves events by an array of event IDs, fully hydrated.
 */
export async function getEventsByIds(ids: string[], supabaseClient?: unknown): Promise<EventRecord[]> {
  if (!ids || ids.length === 0) return [];
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supabase = (supabaseClient !== undefined ? supabaseClient : (await createClient())) as any;
    if (!supabase) return [];

    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    const CHUNK_SIZE = 500;
    const PAGE_SIZE = 500;
    const allEventRows: Record<string, unknown>[] = [];
    const seenRowIds = new Set<string>();

    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      const chunkRemaining = new Set(chunk);
      let lastId: string | null = null;
      let offset = 0;

      while (chunkRemaining.size > 0) {
        let query = supabase
          .from("events")
          .select("*")
          .in("id", chunk)
          .eq("publication_status", "published");
        if (typeof query.neq === "function") {
          query = query.neq("verification_status", "retracted");
        }
        query = query.order("id", { ascending: true });

        const supportsKeyset = typeof query?.gt === "function";
        if (supportsKeyset && lastId !== null) {
          query = query.gt("id", lastId);
        }

        const supportsLimit = typeof query?.limit === "function";
        const supportsRange = typeof query?.range === "function";
        if (supportsKeyset && supportsLimit) {
          query = query.limit(PAGE_SIZE);
        } else if (supportsRange) {
          query = supportsKeyset ? query.range(0, PAGE_SIZE - 1) : query.range(offset, offset + PAGE_SIZE - 1);
        }

        const { data: eventRows, error } = await query;

        if (error) {
          console.error("Error querying events by IDs chunk:", error);
          throw new Error(`Failed to query events chunk: ${error.message || JSON.stringify(error)}`);
        }
        if (!eventRows || eventRows.length === 0) {
          break;
        }

        let addedInPage = 0;
        let nextLastId: string | null = lastId;
        for (const row of eventRows as Record<string, unknown>[]) {
          const rowId = row?.id != null ? String(row.id) : "";
          if (rowId) {
            nextLastId = rowId;
            chunkRemaining.delete(rowId);
            if (seenRowIds.has(rowId)) continue;
            seenRowIds.add(rowId);
          }
          allEventRows.push(row);
          addedInPage++;
        }

        if (chunkRemaining.size === 0) {
          break;
        }
        if (supportsKeyset) {
          if (!nextLastId || nextLastId === lastId || (!supportsLimit && !supportsRange)) {
            break;
          }
          lastId = nextLastId;
        } else {
          if (!supportsRange || addedInPage === 0) {
            break;
          }
          offset += eventRows.length;
        }
      }
    }

    if (allEventRows.length === 0) return [];
    allEventRows.sort((a, b) => {
      const dateCmp = String(b.start_date || "").localeCompare(String(a.start_date || ""));
      if (dateCmp !== 0) return dateCmp;
      return String(a.id || "").localeCompare(String(b.id || ""));
    });

    const HYDRATE_CHUNK_SIZE = 500;
    const hydratedEvents: EventRecord[] = [];
    for (let i = 0; i < allEventRows.length; i += HYDRATE_CHUNK_SIZE) {
      const batch = allEventRows.slice(i, i + HYDRATE_CHUNK_SIZE);
      const hydratedBatch = await hydrateEventRows(supabase, batch);
      hydratedEvents.push(...hydratedBatch);
    }
    return hydratedEvents;
  } catch (err) {
    if (process.env.NODE_ENV === "production") {
      throw err;
    }
    console.error("Hydration/Query failure in getEventsByIds:", err);
    throw err;
  }
}

/**
 * Retrieves a single event by slug with full participants, coordinates, sources, and quotes.
 * Returns a discriminated { data, error } result preserving database and query failures.
 */
export async function getEventBySlug(
  slug: string,
  supabaseClient?: unknown
): Promise<{ data: EventRecord | null; error: string | null }> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supabase = (supabaseClient !== undefined ? supabaseClient : (await createClient())) as any;
    if (supabase) {
      let slugQuery = supabase
        .from("events")
        .select("*")
        .eq("slug", slug)
        .eq("publication_status", "published");
      if (typeof slugQuery.neq === "function") {
        slugQuery = slugQuery.neq("verification_status", "retracted");
      }
      const { data: eventRow, error } = await slugQuery.maybeSingle();

      if (error) {
        console.error("Failed to query event by slug from database:", error);
        return { data: null, error: "The requested event record could not be loaded. Please try again later." };
      }
      if (!eventRow) {
        return { data: null, error: null };
      }

      const eventId = eventRow.id;

      // Fetch place, venue, and explicit address independently for unified location resolution
      const placesMap = new Map<
        string,
        {
          venue?: string;
          city?: string;
          country?: string;
          streetAddress?: string | null;
          isAddressFallback?: boolean;
          latitude?: number | null;
          longitude?: number | null;
        }
      >();
      let venueLinkedAddressId: string | null = null;
      let venueLinkedAddressRow: {
        id: string;
        city?: string | null;
        country_code?: string | null;
        latitude?: number | null;
        longitude?: number | null;
        formatted_english?: string | null;
        formatted_local?: string | null;
        descriptive_location?: string | null;
      } | null = null;

      let hasUsableLocation = false;
      let requiredLookupFailed = false;
      let explicitAddressFailed = false;
      const unresolvedLocationFailures = new Set<string>();

      if (eventRow.place_id) {
        const { data: p, error: pError } = await supabase
          .from("places")
          .select("venue, city, country, latitude, longitude")
          .eq("id", eventRow.place_id)
          .maybeSingle();
        if (pError) {
          console.error("Failed to query place for event:", pError);
          requiredLookupFailed = true;
          unresolvedLocationFailures.add(`place:${String(eventRow.place_id)}`);
        } else if (p) {
          placesMap.set(String(eventRow.place_id), p);
          hasUsableLocation = true;
        }
      }
      if (eventRow.venue_id) {
        const { data: v, error: vError } = await supabase
          .from("venues")
          .select("name, address_id, latitude, longitude")
          .eq("id", eventRow.venue_id)
          .maybeSingle();
        if (vError) {
          console.error("Failed to query venue for event:", vError);
          unresolvedLocationFailures.add(`venue:${String(eventRow.venue_id)}`);
          if (!hasUsableLocation) {
            requiredLookupFailed = true;
          }
        } else if (v) {
          let addr: { city?: string | null; country?: string | null; latitude?: number | null; longitude?: number | null; formatted_english?: string | null; formatted_local?: string | null } | null = null;
          if (v.address_id) {
            const { data: a, error: aError } = await supabase
              .from("addresses")
              .select("id, city, country_code, latitude, longitude, formatted_english, formatted_local, descriptive_location")
              .eq("id", v.address_id)
              .maybeSingle();
            if (aError) {
              console.error("Failed to query address for venue:", aError);
              unresolvedLocationFailures.add(`address:${String(v.address_id)}`);
            } else if (a) {
              venueLinkedAddressId = String(v.address_id);
              venueLinkedAddressRow = a;
              const rawCode = (a as { country_code?: string | null }).country_code || null;
              const resolvedCountry = rawCode ? resolveCanonicalCountryName(rawCode) : null;
              addr = {
                city: a.city,
                country: resolvedCountry && resolvedCountry !== "Unknown" ? resolvedCountry : rawCode,
                latitude: a.latitude,
                longitude: a.longitude,
                formatted_english: a.formatted_english,
                formatted_local: a.formatted_local,
              };
            }
          }
          const singleVenueCoordPair = pickCoordinatePair(v, addr);
          placesMap.set(String(eventRow.venue_id), {
            venue: v.name,
            city: addr?.city || "Unknown",
            country: addr?.country || "Unknown",
            streetAddress: (addr?.formatted_english || "").trim() || (addr?.formatted_local || "").trim() || null,
            latitude: singleVenueCoordPair?.latitude ?? null,
            longitude: singleVenueCoordPair?.longitude ?? null,
          });
          hasUsableLocation = true;
        }
      }
      if (eventRow.address_id) {
        const addrIdStr = String(eventRow.address_id);
        let addrRow = addrIdStr === venueLinkedAddressId ? venueLinkedAddressRow : null;
        if (!addrRow) {
          const { data: a, error: aError } = await supabase
            .from("addresses")
            .select("city, country_code, latitude, longitude, formatted_english, formatted_local, descriptive_location")
            .eq("id", eventRow.address_id)
            .maybeSingle();
          if (aError) {
            console.error("Failed to query address for event:", aError);
            explicitAddressFailed = true;
            unresolvedLocationFailures.add(`address:${addrIdStr}`);
            if (!hasUsableLocation) {
              requiredLookupFailed = true;
            }
          } else {
            addrRow = a || null;
          }
        }
        if (addrRow && !placesMap.has(addrIdStr)) {
          unresolvedLocationFailures.delete(`address:${addrIdStr}`);
          const rawCode = (addrRow as { country_code?: string | null }).country_code || null;
          const resolvedCountry = rawCode ? resolveCanonicalCountryName(rawCode) : null;
          placesMap.set(addrIdStr, {
            venue: addrRow.descriptive_location || undefined,
            streetAddress: (addrRow.formatted_english || "").trim() || (addrRow.formatted_local || "").trim() || null,
            isAddressFallback: true,
            city: addrRow.city || "Unknown",
            country: (resolvedCountry && resolvedCountry !== "Unknown" ? resolvedCountry : rawCode) || "Unknown",
            latitude: typeof addrRow.latitude === "number" ? addrRow.latitude : null,
            longitude: typeof addrRow.longitude === "number" ? addrRow.longitude : null,
          });
          hasUsableLocation = true;
        }
      }

      if (!hasUsableLocation && requiredLookupFailed) {
        return { data: null, error: "The requested event record could not be loaded. Please try again later." };
      }

      // Fetch participants and precise location coords
      let participantRows: Array<{
        id: string;
        person_id: string;
        role_label: string | null;
        presence_confidence: string | null;
        capacity_title: string | null;
        attendance_mode: string | null;
        is_central_figure?: boolean | null;
        precedence_order?: number | null;
        prominence?: string | null;
        remote_location?: unknown;
        notes?: string | null;
      }> = [];
      {
        const batchSize = 1000;
        let page = 0;
        let hasMoreParticipants = true;
        while (hasMoreParticipants) {
          const from = page * batchSize;
          const to = from + batchSize - 1;
          const { data, error: partError } = await supabase
            .from("event_people")
            .select("id, person_id, role_label, presence_confidence, capacity_title, attendance_mode, is_central_figure, precedence_order, prominence, remote_location, notes")
            .eq("event_id", eventId)
            .order("id", { ascending: true })
            .range(from, to);
          if (partError) {
            console.error("Failed to query event participants:", partError);
            return { data: null, error: "The requested event record could not be loaded. Please try again later." };
          }
          if (!data || data.length === 0) break;
          participantRows = participantRows.concat(data);
          if (data.length < batchSize) {
            hasMoreParticipants = false;
          } else {
            page++;
          }
        }
      }

      const eventPersonIds = participantRows
        .filter((p) => allowsPrincipalCoordinateFallback(p.remote_location))
        .map((p) => p.id)
        .filter((id): id is string => id != null);
      const locationsMap = new Map();
      if (eventPersonIds.length > 0) {
        const LOCATION_ID_CHUNK_SIZE = 100;
        const LOCATION_QUERY_CONCURRENCY = 5;
        const locationIdChunks: string[][] = [];
        for (let i = 0; i < eventPersonIds.length; i += LOCATION_ID_CHUNK_SIZE) {
          locationIdChunks.push(eventPersonIds.slice(i, i + LOCATION_ID_CHUNK_SIZE));
        }
        for (let i = 0; i < locationIdChunks.length; i += LOCATION_QUERY_CONCURRENCY) {
          const batch = locationIdChunks.slice(i, i + LOCATION_QUERY_CONCURRENCY);
          const results = await Promise.all(
            batch.map((chunk) =>
              supabase
                .from("event_person_locations")
                .select("event_person_id, latitude, longitude, coordinate_precision")
                .in("event_person_id", chunk)
                .eq("is_principal_location", true)
            )
          );
          for (const { data: locRows, error: locError } of results) {
            if (locError) {
              console.error("Failed to query event person locations:", locError);
              return { data: null, error: "The requested event record could not be loaded. Please try again later." };
            }
            (locRows || []).forEach((loc: Record<string, unknown>) =>
              locationsMap.set(String(loc.event_person_id), loc)
            );
          }
        }
      }

      const personIds = Array.from(new Set(participantRows.map((p) => p.person_id)));
      const personNames = new Map<string, string>();
      const personSlugs = new Map<string, string>();
      if (personIds.length > 0) {
        for (let i = 0; i < personIds.length; i += 500) {
          const chunk = personIds.slice(i, i + 500);
          const { data: peopleData, error: peopleError } = await supabase
            .from("people")
            .select("id, slug, canonical_name, display_name")
            .in("id", chunk);
          if (peopleError) {
            console.error("Failed to query people for event:", peopleError);
            return { data: null, error: "The requested event record could not be loaded. Please try again later." };
          }
          (peopleData || []).forEach((p: { id: string; display_name?: string | null; canonical_name?: string | null; slug?: string }) => {
            personNames.set(p.id, p.display_name || p.canonical_name || p.id);
            if (p.slug) personSlugs.set(p.id, p.slug);
          });
        }
      }

      const participants: Participant[] = sortParticipantsByPrecedence(
        participantRows
          .filter((p) => p.notes !== "merged-candidate-mismatch")
          .map((p) => {
            const loc = locationsMap.get(p.id);
            const { role, association } = parseParticipantRoleAndAssociation(p.role_label, p.capacity_title);
            const normalizedRemote = normalizeRemoteLocation(p.remote_location);
            const allowPrincipalCoords = allowsPrincipalCoordinateFallback(p.remote_location);
            return {
              personId: p.person_id,
              slug: personSlugs.get(p.person_id),
              name: personNames.get(p.person_id) || p.person_id,
              role,
              association,
              presenceConfidence: isConfidence(p.presence_confidence) ? p.presence_confidence : undefined,
              capacityTitle: validateCapacityTitle(p.capacity_title),
              attendanceMode: isAttendanceMode(p.attendance_mode) ? p.attendance_mode : undefined,
              isCentralFigure: Boolean(p.is_central_figure),
              precedenceOrder: typeof p.precedence_order === "number" ? p.precedence_order : undefined,
              prominence: isParticipantProminence(p.prominence) ? p.prominence : undefined,
              remoteLocation: normalizedRemote,
              latitude: normalizedRemote?.latitude ?? (allowPrincipalCoords ? loc?.latitude : null) ?? null,
              longitude: normalizedRemote?.longitude ?? (allowPrincipalCoords ? loc?.longitude : null) ?? null,
              coordinatePrecision: allowPrincipalCoords ? loc?.coordinate_precision : undefined,
            };
          })
      );

      // Fetch sources ordered by is_primary descending, then id ascending
      let eventSourcesRows: Array<{ source_id: string; is_primary?: boolean | null }> = [];
      {
        const batchSize = 1000;
        let page = 0;
        let hasMoreSources = true;
        while (hasMoreSources) {
          const from = page * batchSize;
          const to = from + batchSize - 1;
          const { data, error: esError } = await supabase
            .from("event_sources")
            .select("source_id, is_primary")
            .eq("event_id", eventId)
            .order("is_primary", { ascending: false })
            .order("id", { ascending: true })
            .range(from, to);
          if (esError) {
            console.error("Failed to query event sources:", esError);
            return {
              data: null,
              error: "The requested event record could not be loaded. Please try again later.",
            };
          }
          if (!data || data.length === 0) break;
          eventSourcesRows = eventSourcesRows.concat(data);
          if (data.length < batchSize) {
            hasMoreSources = false;
          } else {
            page++;
          }
        }
      }

      const primarySourceIds: string[] = [];
      const secondarySourceIds: string[] = [];
      (eventSourcesRows || []).forEach((s) => {
        if (s.is_primary) {
          if (!primarySourceIds.includes(s.source_id)) {
            primarySourceIds.push(s.source_id);
          }
        } else {
          if (!secondarySourceIds.includes(s.source_id)) {
            secondarySourceIds.push(s.source_id);
          }
        }
      });
      const sourceIds = Array.from(new Set([...primarySourceIds, ...secondarySourceIds]));
      const sourceEntitiesMap = new Map<string, SourceRecord>();
      if (sourceIds.length > 0) {
        for (let i = 0; i < sourceIds.length; i += 500) {
          const chunk = sourceIds.slice(i, i + 500);
          const { data: rawSources, error: srcError } = await supabase
            .from("sources")
            .select("*")
            .in("id", chunk);
          if (srcError) {
            console.error("Failed to query sources for event:", srcError);
            return { data: null, error: "The requested event record could not be loaded. Please try again later." };
          }
          (rawSources || []).forEach((src: Record<string, unknown>) => {
            sourceEntitiesMap.set(String(src.id), mapDatabaseSource(src));
          });
        }
      }

      // Fetch quotes with pagination and deterministic ordering
      let quotesRows: Record<string, unknown>[] = [];
      {
        const batchSize = 1000;
        let qPage = 0;
        let hasMoreQuotes = true;
        while (hasMoreQuotes) {
          const from = qPage * batchSize;
          const to = from + batchSize - 1;
          const { data: qData, error: quotesError } = await supabase
            .from("quotes")
            .select("quote, speaker_id, language, timestamp_in_media")
            .eq("event_id", eventId)
            .order("id", { ascending: true })
            .range(from, to);
          if (quotesError) {
            console.error("Failed to query quotes for event:", quotesError);
            return { data: null, error: "The requested event record could not be loaded. Please try again later." };
          }
          if (!qData || qData.length === 0) break;
          quotesRows = quotesRows.concat(qData);
          if (qData.length < batchSize) {
            hasMoreQuotes = false;
          } else {
            qPage++;
          }
        }
      }

      // Resolve any extra speaker names from quotes if not already in personNames
      const extraSpeakerIds = Array.from(
        new Set(
          quotesRows
            .map((q) => String(q.speaker_id || ""))
            .filter((sId) => sId && !personNames.has(sId))
        )
      );
      if (extraSpeakerIds.length > 0) {
        for (let i = 0; i < extraSpeakerIds.length; i += 500) {
          const chunk = extraSpeakerIds.slice(i, i + 500);
          const { data: speakerPeople, error: speakerError } = await supabase
            .from("people")
            .select("id, canonical_name, display_name")
            .in("id", chunk);
          if (speakerError) {
            console.error("Failed to query speaker people for event quotes:", speakerError);
            return { data: null, error: "The requested event record could not be loaded. Please try again later." };
          }
          (speakerPeople || []).forEach((p: { id: string; display_name?: string | null; canonical_name?: string | null }) => {
            personNames.set(p.id, p.display_name || p.canonical_name || p.id);
          });
        }
      }

      const quotesMap = new Map<string, { text: string; speaker: string; language: string; timestamp?: string | null }[]>();
      if (quotesRows && quotesRows.length > 0) {
        const quotesList = quotesRows.map((q) => {
          const speakerId = String(q.speaker_id || "");
          return {
            text: String(q.quote || ""),
            speaker: personNames.get(speakerId) || speakerId || "Unknown Speaker",
            language: String(q.language || "en"),
            timestamp: q.timestamp_in_media ? String(q.timestamp_in_media) : null,
          };
        });
        quotesMap.set(eventId, quotesList);
      }

      const participantsMap = new Map([[eventId, participants]]);
      const sourcesMap = new Map([[eventId, sourceIds]]);

      const eventRecord = mapDatabaseEvent(eventRow, placesMap, participantsMap, sourcesMap, sourceEntitiesMap, quotesMap);
      if (explicitAddressFailed) {
        eventRecord.latitude = null;
        eventRecord.longitude = null;
        eventRecord.locationPrecision = "unknown";
        eventRecord.locationIsFallback = true;
        eventRecord.supplementalLocationUnavailable = true;
      } else if (unresolvedLocationFailures.size > 0) {
        eventRecord.supplementalLocationUnavailable = true;
      }
      try {
        const claims = await getClaimsByEvent(eventId, supabase);
        eventRecord.claims = claims;
      } catch (err) {
        console.warn("Failed to load claims for event:", err);
        eventRecord.claims = undefined;
      }

      return {
        data: eventRecord,
        error: null,
      };
    }

    if (process.env.NODE_ENV === "production") {
      return { data: null, error: "Database configuration unavailable in production environment" };
    }
    const fb = fallbackEvents.find((e) => e.slug === slug || e.id === slug);
    return { data: fb ? mapFallbackEvent(fb) : null, error: null };
  } catch (err) {
    console.error("Unexpected error loading event by slug:", err);
    return { data: null, error: "The requested event record could not be loaded. Please try again later." };
  }
}

/**
 * Retrieves adjacent chronological events around a specific event.
 */
export async function getAdjacentEvents(
  startDate: string,
  currentId: string
): Promise<{ prev: EventRecord | null; next: EventRecord | null }> {
  try {
    const supabase = await createClient();
    if (!supabase) return { prev: null, next: null };

    // Previous event (earlier in time)
    let prevQuery = supabase
      .from("events")
      .select("*")
      .eq("publication_status", "published");
    if (typeof prevQuery.neq === "function") {
      prevQuery = prevQuery.neq("verification_status", "retracted");
    }
    const { data: prevRows } = await prevQuery
      .or(`start_date.lt.${startDate},and(start_date.eq.${startDate},id.lt.${currentId})`)
      .order("start_date", { ascending: false })
      .order("id", { ascending: false })
      .limit(1);

    // Next event (later in time)
    let nextQuery = supabase
      .from("events")
      .select("*")
      .eq("publication_status", "published");
    if (typeof nextQuery.neq === "function") {
      nextQuery = nextQuery.neq("verification_status", "retracted");
    }
    const { data: nextRows } = await nextQuery
      .or(`start_date.gt.${startDate},and(start_date.eq.${startDate},id.gt.${currentId})`)
      .order("start_date", { ascending: true })
      .order("id", { ascending: true })
      .limit(1);

    const [prevEvents, nextEvents] = await Promise.all([
      hydrateEventRows(supabase, prevRows || []),
      hydrateEventRows(supabase, nextRows || []),
    ]);

    return {
      prev: prevEvents[0] || null,
      next: nextEvents[0] || null,
    };
  } catch {
    return { prev: null, next: null };
  }
}

/**
 * Retrieves verified events for home highlights.
 */
export async function getVerifiedEvents(limit = 10): Promise<EventRecord[]> {
  const result = await getEvents({ limit, verification: "verified" });
  return result.data;
}

/**
 * Localizes an EventRecord for a specific person's timeline.
 * If the person participated remotely (e.g. video link, phone, satellite feed),
 * their timeline displays their verified remote venue/city/country and coordinates
 * when supplied by remoteLocation, while preserving the broadcast studio/stage as mainVenueName.
 */
export function localizeEventForPersonParticipant(
  event: EventRecord,
  personSlug: string,
  personDbId?: string
): EventRecord {
  const participant =
    (personDbId
      ? event.participants?.find((p) => p.personId === personDbId)
      : undefined) ??
    event.participants?.find((p) => p.slug === personSlug);
  if (!participant) return event;

  if (isRemoteParticipant(participant)) {
    const loc = participant.remoteLocation;
    const allowParticipantCoords = allowsPrincipalCoordinateFallback(loc);
    const remoteLabel = formatRemoteAppearanceLabel(participant);
    const hasRemotePlace = Boolean(loc?.city || loc?.country || loc?.venueName);
    const hasRemoteCoordinates =
      typeof loc?.latitude === "number" || typeof loc?.longitude === "number";
    const hasRemoteOrigin = hasRemotePlace || hasRemoteCoordinates;
    const remoteVenue = hasRemoteOrigin
      ? loc?.venueName ||
      (loc?.city ? `Remote: ${loc.city}` : loc?.country ? `Remote: ${loc.country}` : undefined)
      : event.venueName ?? undefined;
    const remoteCity = hasRemoteOrigin ? loc?.city || "" : event.city;
    const remoteCountry = hasRemoteOrigin ? loc?.country || "" : event.country;
    const remoteLat =
      typeof loc?.latitude === "number" && typeof loc?.longitude === "number"
        ? loc.latitude
        : !hasRemoteOrigin &&
          allowParticipantCoords &&
          typeof participant.latitude === "number" &&
          typeof participant.longitude === "number"
          ? participant.latitude
          : null;
    const remoteLng =
      typeof loc?.latitude === "number" && typeof loc?.longitude === "number"
        ? loc.longitude
        : !hasRemoteOrigin &&
          allowParticipantCoords &&
          typeof participant.latitude === "number" &&
          typeof participant.longitude === "number"
          ? participant.longitude
          : null;

    const narrative = formatParticipantTimelineNarrative(participant, {
      eventName: event.eventName,
      venueName: remoteVenue,
      city: remoteCity,
      country: remoteCountry,
      mainVenueName: event.venueName ?? undefined,
      mainCity: event.city,
      mainCountry: event.country,
    });

    if (!hasRemotePlace && typeof loc?.latitude !== "number" && typeof loc?.longitude !== "number") {
      return {
        ...event,
        isRemoteAttendance: true,
        remoteLocationLabel: remoteLabel,
        participantNarrative: narrative,
        mainVenueName: event.venueName ?? undefined,
        mainCity: event.city,
        mainCountry: event.country,
        venueName: undefined,
        city: "",
        country: "",
        latitude:
          allowParticipantCoords &&
            typeof participant.latitude === "number" &&
            typeof participant.longitude === "number"
            ? participant.latitude
            : null,
        longitude:
          allowParticipantCoords &&
            typeof participant.latitude === "number" &&
            typeof participant.longitude === "number"
            ? participant.longitude
            : null,
        subvenue: undefined,
        address: undefined,
        region: undefined,
        locationPrecision: "unknown",
      };
    }

    return {
      ...event,
      isRemoteAttendance: true,
      remoteLocationLabel: remoteLabel,
      mainVenueName: event.venueName ?? undefined,
      mainCity: event.city,
      mainCountry: event.country,
      venueName: remoteVenue,
      city: remoteCity,
      country: remoteCountry,
      latitude: remoteLat,
      longitude: remoteLng,
      subvenue: undefined,
      address: undefined,
      region: undefined,
      locationPrecision: loc?.venueName
        ? "venue"
        : loc?.city
          ? "city"
          : loc?.country
            ? "country"
            : "unknown",
      participantNarrative: narrative,
    };
  }

  return {
    ...event,
    participantNarrative: formatParticipantTimelineNarrative(participant, event),
  };
}

/**
 * Retrieves events associated with a specific person slug, fully hydrated.
 */
export async function getEventsByPersonWithStatus(
  personSlug: string,
  supabaseClient?: unknown
): Promise<{ data: EventRecord[]; error: string | null }> {
  const safePersonSlug = (personSlug || "").trim();
  if (!safePersonSlug || !/^[a-zA-Z0-9_-]+$/.test(safePersonSlug)) {
    return { data: [], error: null };
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supabase = (supabaseClient !== undefined ? supabaseClient : (await createClient())) as any;
    if (supabase) {
      const { data: person, error: personError } = await supabase
        .from("people")
        .select("id")
        .eq("publication_status", "published")
        .or(`slug.eq.${safePersonSlug},id.eq.${safePersonSlug}`)
        .maybeSingle();

      if (personError) {
        return { data: [], error: personError.message };
      }
      if (!person) {
        return { data: [], error: null };
      }

      const participations: { event_id: string; notes?: string | null }[] = [];
      const partPageSize = 1000;
      let partFrom = 0;
      let partHasMore = true;

      while (partHasMore) {
        let partQuery = supabase
          .from("event_people")
          .select("event_id, notes")
          .eq("person_id", person.id);
        if (typeof partQuery.or === "function") {
          partQuery = partQuery.or("notes.is.null,notes.neq.merged-candidate-mismatch");
        }
        const { data: partRows, error: partError } = await partQuery
          .order("event_id", { ascending: true })
          .range(partFrom, partFrom + partPageSize - 1);

        if (partError) {
          return { data: [], error: partError.message };
        }
        if (!partRows || partRows.length === 0) {
          break;
        }
        participations.push(
          ...(partRows as Array<{ event_id: string; notes?: string | null }>).filter(
            (r) => r.notes !== "merged-candidate-mismatch"
          )
        );

        if (partRows.length < partPageSize) {
          partHasMore = false;
        } else {
          partFrom += partPageSize;
        }
      }

      const eventIds = Array.from(new Set(participations.map((p) => p.event_id)));
      if (eventIds.length === 0) return { data: [], error: null };

      const eventRows: Record<string, unknown>[] = [];
      const chunkSize = 500;
      for (let i = 0; i < eventIds.length; i += chunkSize) {
        const chunk = eventIds.slice(i, i + chunkSize);
        let chunkQuery = supabase
          .from("events")
          .select("*")
          .in("id", chunk)
          .eq("publication_status", "published");
        if (typeof chunkQuery.neq === "function") {
          chunkQuery = chunkQuery.neq("verification_status", "retracted");
        }
        const { data: chunkRows, error: eventsError } = await chunkQuery
          .order("start_date", { ascending: true })
          .order("id", { ascending: true });

        if (eventsError) {
          return { data: [], error: eventsError.message };
        }
        if (chunkRows) {
          eventRows.push(
            ...(chunkRows as Record<string, unknown>[]).filter(
              (r) => String(r.verification_status || "") !== "retracted"
            )
          );
        }
      }

      if (eventRows.length === 0) {
        return { data: [], error: null };
      }

      eventRows.sort((a, b) => {
        const dateCmp = String(a.start_date || "").localeCompare(String(b.start_date || ""));
        return dateCmp !== 0 ? dateCmp : String(a.id || "").localeCompare(String(b.id || ""));
      });

      const HYDRATE_CHUNK_SIZE = 500;
      const hydratedEvents: EventRecord[] = [];
      for (let i = 0; i < eventRows.length; i += HYDRATE_CHUNK_SIZE) {
        const batch = eventRows.slice(i, i + HYDRATE_CHUNK_SIZE);
        const hydratedBatch = await hydrateEventRows(supabase, batch);
        const localizedBatch = hydratedBatch.map((e) =>
          localizeEventForPersonParticipant(e, personSlug, person.id)
        );
        hydratedEvents.push(...localizedBatch);
      }
      return { data: hydratedEvents, error: null };
    }

    if (process.env.NODE_ENV === "production") {
      return { data: [], error: "Database configuration unavailable in production environment" };
    }

    const fbPerson = fallbackPeople.find((p) => p.slug === safePersonSlug || p.id === safePersonSlug);
    if (fbPerson) {
      const fbEvents = fallbackEvents
        .filter(
          (e) =>
            (e.verificationStatus as string) !== "retracted" &&
            (e.participants || []).some(
              (p) => p.personId === fbPerson.id || p.personId === fbPerson.slug
            )
        )
        .map(mapFallbackEvent)
        .map((e) => localizeEventForPersonParticipant(e, safePersonSlug, fbPerson.id))
        .sort((a, b) => a.startDate.localeCompare(b.startDate));
      return { data: fbEvents, error: null };
    }
    return { data: [], error: null };
  } catch (err) {
    return { data: [], error: err instanceof Error ? err.message : String(err) };
  }
}

export async function getEventsByPerson(personSlug: string, supabaseClient?: unknown): Promise<EventRecord[]> {
  const res = await getEventsByPersonWithStatus(personSlug, supabaseClient);
  return res.data;
}

/**
 * Retrieves distinct event calendar years from the database.
 */
export async function getEventYearsStrict(supabaseClient?: unknown): Promise<number[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = (supabaseClient !== undefined ? supabaseClient : (await createClient())) as any;
  if (supabase) {
    const allRows: { start_date: string }[] = [];
    const pageSize = 1000;
    let from = 0;
    let hasMore = true;

    while (hasMore) {
      let yrQuery = supabase
        .from("events")
        .select("start_date")
        .eq("publication_status", "published");
      if (typeof yrQuery.neq === "function") {
        yrQuery = yrQuery.neq("verification_status", "retracted");
      }
      const { data, error } = await yrQuery
        .order("start_date", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) {
        throw new Error(`Failed to query event years: ${error.message}`);
      }

      if (data) {
        allRows.push(...data);
      }

      if (!data || data.length < pageSize) {
        hasMore = false;
      } else {
        from += pageSize;
      }
    }

    const years = new Set<number>();
    allRows.forEach((row) => {
      if (row.start_date && row.start_date.length >= 4) {
        const year = parseInt(row.start_date.slice(0, 4), 10);
        if (!isNaN(year)) years.add(year);
      }
    });
    return Array.from(years).sort((a, b) => a - b);
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("Database configuration unavailable in production environment");
  }

  const years = new Set<number>();
  fallbackEvents
    .filter((e) => (e.verificationStatus as string) !== "retracted")
    .forEach((e) => {
    if (e.startDate && e.startDate.length >= 4) {
      const year = parseInt(e.startDate.slice(0, 4), 10);
      if (!isNaN(year)) years.add(year);
    }
  });
  return Array.from(years).sort((a, b) => a - b);
}

export async function getEventYears(supabaseClient?: unknown): Promise<number[]> {
  try {
    return await getEventYearsStrict(supabaseClient);
  } catch {
    return [];
  }
}

/**
 * Retrieves all published events with explicit status and error reporting.
 */
export async function getAllEventsWithStatus(): Promise<{ data: EventRecord[]; error: string | null }> {
  try {
    const supabase = await createClient();
    if (supabase) {
      let allRows: Record<string, unknown>[] = [];
      const pageSize = 1000;
      let page = 0;
      let hasMore = true;
      let queryError: string | null = null;

      while (hasMore) {
        const from = page * pageSize;
        const to = from + pageSize - 1;
        let allQuery = supabase
          .from("events")
          .select("*")
          .eq("publication_status", "published");
        if (typeof allQuery.neq === "function") {
          allQuery = allQuery.neq("verification_status", "retracted");
        }
        const { data, error } = await allQuery
          .order("start_date", { ascending: false })
          .order("id", { ascending: true })
          .range(from, to);

        if (error) {
          queryError = error.message;
          hasMore = false;
          break;
        }

        if (!data || data.length === 0) {
          hasMore = false;
          break;
        }

        allRows = allRows.concat(data);
        if (data.length < pageSize) {
          hasMore = false;
        } else {
          page++;
        }
      }

      if (queryError) {
        return {
          data: [],
          error: queryError,
        };
      }

      if (allRows.length === 0) {
        return { data: [], error: null };
      }

      try {
        const hydrated = await hydrateEventRows(supabase, allRows);
        return { data: hydrated, error: null };
      } catch (hydrationError) {
        return {
          data: [],
          error: formatUnknownError(hydrationError, "Failed to hydrate events"),
        };
      }
    }

    if (process.env.NODE_ENV === "production") {
      return {
        data: [],
        error: "Database configuration unavailable in production environment",
      };
    }

    return {
      data: fallbackEvents.map(mapFallbackEvent).sort((a, b) => b.startDate.localeCompare(a.startDate)),
      error: null,
    };
  } catch (err) {
    return {
      data: [],
      error: formatUnknownError(err, "Failed to load events"),
    };
  }
}

export const CANONICAL_PUBLISHED_EVENT_TYPES: readonly string[] = [
  "arab-league-summit",
  "award-ceremony",
  "bilateral-meeting",
  "bilateral-summit",
  "broadcast-debate",
  "congressional-address",
  "declaration-of-independence",
  "diplomatic-declaration",
  "diplomatic-recognition",
  "essay-publication",
  "event-disruption",
  "general-assembly-address",
  "general-election",
  "hotel-lobby-confrontation",
  "international-commemoration",
  "interview",
  "judicial-ruling",
  "judicial-trial",
  "ministerial-summit",
  "monarchical-ceremony",
  "multilateral-summit",
  "non-proliferation-accord",
  "normalization-accord",
  "official-visit",
  "parliamentary-debate",
  "peace-accord-signing",
  "peace-conference",
  "peace-summit",
  "podcast-recording",
  "police-liaison-encounter",
  "presidential-address",
  "press-conference",
  "prosecutor-statement",
  "public-dispute",
  "public-forum",
  "public-protest",
  "public-rally",
  "royal-wedding",
  "signing-ceremony",
  "speech-plenary",
  "state-ceremony",
  "state-flight",
  "state-funeral",
  "state-visit",
  "street-confrontation",
  "travelogue-recording",
  "treaty-adoption",
  "un-resolution",
];

export function getDistinctEventTypes(): string[] {
  return [...CANONICAL_PUBLISHED_EVENT_TYPES];
}

/**
 * Retrieves all published events, automatically paginating internally.
 */
export async function getAllEvents(): Promise<EventRecord[]> {
  const res = await getAllEventsWithStatus();
  return res.data;
}

/**
 * Retrieves all published speech events matching speech/statement/interview/press/bilateral/plenary patterns.
 */
export async function getSpeechEventsWithStatus(): Promise<{ data: EventRecord[]; error: string | null }> {
  try {
    const supabase = await createClient();
    if (supabase) {
      let allRows: Record<string, unknown>[] = [];
      const pageSize = 1000;
      let page = 0;
      let hasMore = true;
      let queryError: string | null = null;

      while (hasMore) {
        const from = page * pageSize;
        const to = from + pageSize - 1;
        let speechQuery = supabase
          .from("events")
          .select("*")
          .eq("publication_status", "published");
        if (typeof speechQuery.neq === "function") {
          speechQuery = speechQuery.neq("verification_status", "retracted");
        }
        const { data, error } = await speechQuery
          .or('event_type.ilike."%speech%",event_type.ilike."%statement%",event_type.ilike."%interview%",event_type.ilike."%press%",event_type.ilike."%bilateral%",event_type.ilike."%plenary%"')
          .order("start_date", { ascending: false })
          .order("id", { ascending: true })
          .range(from, to);

        if (error) {
          queryError = error.message;
          hasMore = false;
          break;
        }

        if (!data || data.length === 0) {
          hasMore = false;
          break;
        }

        allRows = allRows.concat(data);
        if (data.length < pageSize) {
          hasMore = false;
        } else {
          page++;
        }
      }

      if (queryError) {
        return { data: [], error: queryError };
      }

      const hydrated = await hydrateEventRows(supabase, allRows);
      return { data: hydrated, error: null };
    }
  } catch (err: unknown) {
    return {
      data: [],
      error: formatUnknownError(err, "Failed to load speech events"),
    };
  }

  if (process.env.NODE_ENV === "production") {
    return {
      data: [],
      error: "Database configuration unavailable in production environment",
    };
  }

  // Fallback if Supabase not configured in non-production
  const fallback = fallbackEvents
    .map(mapFallbackEvent)
    .filter((e) =>
      (e.eventTypes || []).some((t) => /Speech|Statement|Interview|Press|bilateral|plenary/i.test(t))
    );
  return { data: fallback, error: null };
}
