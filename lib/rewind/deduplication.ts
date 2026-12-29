/**
 * REWIND EVIDENCE ATLAS — INTELLIGENT DEDUPLICATION & STUB RESOLUTION ENGINE
 *
 * Implements multi-signal forensic verification to determine whether an incoming
 * historical event or person appearance is an exact duplicate, an existing stub
 * requiring enrichment, a distinct same-day event, or a new record, without
 * assuming either way.
 */

import type { EventRecord } from "./types";

export type DeduplicationClassification =
  | "exact-duplicate"
  | "potential-stub-enrichment"
  | "distinct-same-day"
  | "new-independent-record";

export interface VerificationSignal {
  category: "temporal" | "geographic" | "lexical" | "participant" | "stub-quality";
  label: string;
  score: number; // 0.0 to 1.0
  passed: boolean;
  rationale: string;
}

export interface CandidateEventInput {
  personSlug?: string;
  startDate: string; // ISO-8601 YYYY-MM-DD or full timestamp
  title: string;
  summary?: string;
  venueName?: string;
  city: string;
  country: string;
  eventType?: string;
  timeOfDay?: "morning" | "afternoon" | "evening" | "night" | "all-day";
  localStartTime?: string | null;
  utcStartTime?: string | null;
  utcOffsetSeconds?: number | null;
  sourceIds?: string[];
  participants?: Array<{
    personId: string;
    slug?: string;
    name: string;
    role?: string;
    association?: string;
  }>;
}

export interface StubAnalysisResult {
  isStub: boolean;
  completenessScore: number; // 0.0 to 1.0
  missingFields: string[];
}

export interface VerificationAssessment {
  classification: DeduplicationClassification;
  confidenceScore: number; // 0.0 to 1.0
  matchedEventId?: string;
  matchedEventSlug?: string;
  matchedEventTitle?: string;
  signals: VerificationSignal[];
  recommendation: string;
  stubAnalysis?: StubAnalysisResult;
}

const UNKNOWN_PLACE_VALUES = new Set(["", "unknown", "unspecified", "tbd", "n a", "na"]);

const COUNTRY_ALIASES: Record<string, string> = {
  uk: "united kingdom",
  gb: "united kingdom",
  "great britain": "united kingdom",
  "united kingdom": "united kingdom",
  "united kingdom of great britain and northern ireland": "united kingdom",
  us: "united states",
  usa: "united states",
  "u s": "united states",
  "u s a": "united states",
  "united states": "united states",
  "united states of america": "united states",
};

const CLASSIFICATION_PRIORITY: Record<DeduplicationClassification, number> = {
  "exact-duplicate": 3,
  "potential-stub-enrichment": 2,
  "distinct-same-day": 1,
  "new-independent-record": 0,
};

function normalizeText(value?: string | null): string {
  return (value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeCountry(value?: string | null): string {
  const norm = normalizeText(value);
  return COUNTRY_ALIASES[norm] ?? norm;
}

function hasValidCoordinates(lat?: number | null, lng?: number | null): boolean {
  return (
    typeof lat === "number" &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    typeof lng === "number" &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180
  );
}

function hasCompatibleCountries(existingCountry?: string | null, candidateCountry?: string | null): boolean {
  const normExisting = normalizeCountry(existingCountry);
  const normCandidate = normalizeCountry(candidateCountry);
  if (UNKNOWN_PLACE_VALUES.has(normExisting) || UNKNOWN_PLACE_VALUES.has(normCandidate)) {
    return true;
  }
  return normExisting === normCandidate;
}

function hasConflictingVenues(existingVenue?: string | null, candidateVenue?: string | null): boolean {
  const normExisting = normalizeText(existingVenue);
  const normCandidate = normalizeText(candidateVenue);
  if (UNKNOWN_PLACE_VALUES.has(normExisting) || UNKNOWN_PLACE_VALUES.has(normCandidate)) {
    return false;
  }
  if (normExisting === normCandidate) return false;
  if (normExisting.includes(normCandidate) || normCandidate.includes(normExisting)) return false;
  return true;
}

const EXPLICIT_TZ_RE = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const TIME_ONLY_RE = /^(\d{2}):(\d{2})(?::(\d{2}))?(?:Z)?$/i;
const CLOCK_IN_STR_RE = /(?:^|T)(\d{2}):(\d{2})(?::(\d{2}))?/;
const CALENDAR_DAY_RE = /^(\d{4})-(\d{2})-(\d{2})/;

type TimePeriod = "morning" | "afternoon" | "evening" | "night";

interface ResolvedEventTime {
  calendarDay: string;
  utcMs: number | null;
  localClockMinutes: number | null;
  timePeriod: TimePeriod | null;
  rawLabel: string;
}

function clockMinutesToTimePeriod(minutes: number): TimePeriod {
  if (minutes >= 300 && minutes < 720) return "morning";
  if (minutes >= 720 && minutes < 1020) return "afternoon";
  if (minutes >= 1020 && minutes < 1260) return "evening";
  return "night";
}

function extractClockMinutes(raw?: string | null): number | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const match = trimmed.match(CLOCK_IN_STR_RE);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function parseUtcInstantMs(
  calendarDay: string,
  utcStartTime?: string | null,
  startDate?: string | null,
  localStartTime?: string | null,
  utcOffsetSeconds?: number | null
): number | null {
  if (utcStartTime && typeof utcStartTime === "string") {
    const trimmed = utcStartTime.trim();
    if (trimmed) {
      if (trimmed.includes("T")) {
        const candidateIso = EXPLICIT_TZ_RE.test(trimmed) ? trimmed : `${trimmed}Z`;
        const ms = Date.parse(candidateIso);
        if (Number.isFinite(ms)) return ms;
      } else {
        const tMatch = trimmed.match(TIME_ONLY_RE);
        if (tMatch && CALENDAR_DAY_RE.test(calendarDay)) {
          const hh = tMatch[1];
          const mm = tMatch[2];
          const ss = tMatch[3] || "00";
          const ms = Date.parse(`${calendarDay}T${hh}:${mm}:${ss}Z`);
          if (Number.isFinite(ms)) return ms;
        }
      }
    }
  }

  if (startDate && typeof startDate === "string") {
    const trimmed = startDate.trim();
    if (trimmed.includes("T") && EXPLICIT_TZ_RE.test(trimmed)) {
      const ms = Date.parse(trimmed);
      if (Number.isFinite(ms)) return ms;
    }
  }

  if (
    typeof utcOffsetSeconds === "number" &&
    Number.isFinite(utcOffsetSeconds) &&
    CALENDAR_DAY_RE.test(calendarDay)
  ) {
    const timeSource = localStartTime || (startDate?.includes("T") ? startDate : null);
    const tMatch = timeSource?.trim().match(CLOCK_IN_STR_RE);
    const dayMatch = calendarDay.match(CALENDAR_DAY_RE);
    if (tMatch && dayMatch) {
      const hours = Number(tMatch[1]);
      const minutes = Number(tMatch[2]);
      const seconds = tMatch[3] ? Number(tMatch[3]) : 0;
      if (hours <= 23 && minutes <= 59 && seconds <= 59) {
        const utcGuess = Date.UTC(
          Number(dayMatch[1]),
          Number(dayMatch[2]) - 1,
          Number(dayMatch[3]),
          hours,
          minutes,
          seconds
        );
        return utcGuess - utcOffsetSeconds * 1000;
      }
    }
  }

  return null;
}

function resolveLocalClockMinutes(
  utcMs: number | null,
  startDate?: string | null,
  localStartTime?: string | null,
  utcOffsetSeconds?: number | null
): number | null {
  if (localStartTime && typeof localStartTime === "string") {
    const trimmed = localStartTime.trim();
    if (trimmed && !/Z$/i.test(trimmed)) {
      const mins = extractClockMinutes(trimmed);
      if (mins !== null) return mins;
    }
  }

  if (startDate && typeof startDate === "string") {
    const trimmed = startDate.trim();
    if (trimmed.includes("T") && !/Z$/i.test(trimmed)) {
      const mins = extractClockMinutes(trimmed);
      if (mins !== null) return mins;
    }
  }

  if (utcMs !== null && typeof utcOffsetSeconds === "number" && Number.isFinite(utcOffsetSeconds)) {
    const localDate = new Date(utcMs + utcOffsetSeconds * 1000);
    return localDate.getUTCHours() * 60 + localDate.getUTCMinutes();
  }

  return null;
}

function resolveEventTime(input: {
  startDate: string;
  localStartTime?: string | null;
  utcStartTime?: string | null;
  utcOffsetSeconds?: number | null;
  timeOfDay?: "morning" | "afternoon" | "evening" | "night" | "all-day";
}): ResolvedEventTime {
  const calendarDay = (input.startDate || "").trim().slice(0, 10);
  const utcMs = parseUtcInstantMs(
    calendarDay,
    input.utcStartTime,
    input.startDate,
    input.localStartTime,
    input.utcOffsetSeconds
  );
  const localClockMinutes = resolveLocalClockMinutes(
    utcMs,
    input.startDate,
    input.localStartTime,
    input.utcOffsetSeconds
  );
  const timePeriod: TimePeriod | null =
    localClockMinutes !== null
      ? clockMinutesToTimePeriod(localClockMinutes)
      : input.timeOfDay && input.timeOfDay !== "all-day"
        ? input.timeOfDay
        : null;

  const rawLabel =
    input.utcStartTime?.trim() ||
    input.localStartTime?.trim() ||
    (input.timeOfDay && input.timeOfDay !== "all-day" ? input.timeOfDay : input.startDate);

  return {
    calendarDay,
    utcMs,
    localClockMinutes,
    timePeriod,
    rawLabel,
  };
}

function hasConflictingStartTimes(
  existingTime: ResolvedEventTime,
  candidateTime: ResolvedEventTime
): boolean {
  if (existingTime.utcMs !== null && candidateTime.utcMs !== null) {
    return existingTime.utcMs !== candidateTime.utcMs;
  }

  if (existingTime.localClockMinutes !== null && candidateTime.localClockMinutes !== null) {
    return existingTime.localClockMinutes !== candidateTime.localClockMinutes;
  }

  if (existingTime.timePeriod !== null && candidateTime.timePeriod !== null) {
    return existingTime.timePeriod !== candidateTime.timePeriod;
  }

  return false;
}

function candidateHasParticipantIdentifiers(candidate: CandidateEventInput): boolean {
  if (candidate.personSlug?.trim()) return true;
  return (candidate.participants || []).some((p) => Boolean(p.personId?.trim() || p.slug?.trim()));
}

function hasParticipantOverlap(candidate: CandidateEventInput, existing: EventRecord): boolean {
  const existingIds = new Set<string>();
  const existingSlugs = new Set<string>();
  for (const p of existing.participants || []) {
    const id = p.personId?.trim();
    const slug = p.slug?.trim();
    if (id) existingIds.add(id);
    if (slug) existingSlugs.add(slug);
  }

  const candSlug = candidate.personSlug?.trim();
  if (candSlug && (existingSlugs.has(candSlug) || existingIds.has(candSlug))) {
    return true;
  }

  for (const p of candidate.participants || []) {
    const candPId = p.personId?.trim();
    const candPSlug = p.slug?.trim();
    if (candPId && (existingIds.has(candPId) || existingSlugs.has(candPId))) {
      return true;
    }
    if (candPSlug && (existingSlugs.has(candPSlug) || existingIds.has(candPSlug))) {
      return true;
    }
  }

  return false;
}

function isBetterAssessment(candidate: VerificationAssessment, current: VerificationAssessment): boolean {
  const candPriority = CLASSIFICATION_PRIORITY[candidate.classification];
  const currPriority = CLASSIFICATION_PRIORITY[current.classification];
  if (candPriority !== currPriority) {
    return candPriority > currPriority;
  }

  if (Math.abs(candidate.confidenceScore - current.confidenceScore) > 1e-9) {
    return candidate.confidenceScore > current.confidenceScore;
  }

  const candKey = candidate.matchedEventId || candidate.matchedEventSlug || candidate.matchedEventTitle || "";
  const currKey = current.matchedEventId || current.matchedEventSlug || current.matchedEventTitle || "";
  return candKey.localeCompare(currKey) < 0;
}

/**
 * Token similarity using Jaccard coefficient over alphanumeric word tokens.
 */
export function calculateTokenSimilarity(strA: string, strB: string): number {
  const tokenize = (value: string) =>
    new Set(
      value
        .normalize("NFKC")
        .toLowerCase()
        .split(/[^\p{L}\p{M}\p{N}]+/u)
        .filter(Boolean)
    );
  const setA = tokenize(strA);
  const setB = tokenize(strB);

  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }

  const union = new Set([...setA, ...setB]).size;
  return intersection / union;
}

/**
 * Evaluates whether an existing event record is a "stub" (placeholder or sparse entry).
 */
export function evaluateEventStubCompleteness(event: EventRecord): StubAnalysisResult {
  const missingFields: string[] = [];
  let score = 0;

  // 1. Summary quality (20-79 chars inclusive earns middle tier)
  const summaryLen = event.summary ? event.summary.trim().length : 0;
  if (summaryLen >= 80) {
    score += 0.25;
  } else if (summaryLen >= 20) {
    score += 0.15;
  } else {
    missingFields.push("detailed-summary");
  }

  // 2. Venue / place precision (requires both named venue AND valid physical coordinates)
  const venueNorm = normalizeText(event.venueName);
  const hasNamedVenue = !UNKNOWN_PLACE_VALUES.has(venueNorm);
  if (hasNamedVenue && hasValidCoordinates(event.latitude, event.longitude)) {
    score += 0.25;
  } else {
    missingFields.push("specific-venue");
  }

  // 3. Primary sources attached
  if (event.sourceIds && event.sourceIds.length > 0) {
    score += 0.25;
  } else {
    missingFields.push("primary-sources");
  }

  // 4. Participants roster completeness (full 0.25 requires >= 2 participants with distinct documented capacities)
  const participants = event.participants || [];
  if (participants.length >= 2) {
    const distinctCapacities = new Set(
      participants
        .map((p) => normalizeText(p.capacityTitle || p.association))
        .filter((cap) => cap.length > 0 && cap !== "unknown")
    );
    if (distinctCapacities.size >= 2) {
      score += 0.25;
    } else {
      score += 0.15;
      missingFields.push("participant-capacities");
    }
  } else if (participants.length === 1) {
    score += 0.15;
  } else {
    missingFields.push("participant-roster");
  }

  return {
    isStub: score < 0.50,
    completenessScore: score,
    missingFields,
  };
}

/**
 * Intelligently evaluates an incoming candidate event against existing records,
 * returning a 4-tier explainable assessment without assuming duplicate or non-duplicate.
 */
export function evaluateCandidateDuplicateOrStub(
  candidate: CandidateEventInput,
  existingEvents: EventRecord[]
): VerificationAssessment {
  const candidateTime = resolveEventTime(candidate);
  const candidateDay = candidateTime.calendarDay;
  const candCityNorm = normalizeText(candidate.city);
  const filterByParticipant = candidateHasParticipantIdentifiers(candidate);

  // Scope date-collision check to the candidate's participant(s) and include same UTC instants across midnight/timezone boundaries
  const sameDayEvents = existingEvents.filter((e) => {
    if (filterByParticipant && !hasParticipantOverlap(candidate, e)) {
      return false;
    }
    const existingTime = resolveEventTime(e);
    const sameCalendarDay =
      existingTime.calendarDay.length === 10 &&
      candidateDay.length === 10 &&
      existingTime.calendarDay === candidateDay;
    const sameUtcInstant =
      existingTime.utcMs !== null &&
      candidateTime.utcMs !== null &&
      existingTime.utcMs === candidateTime.utcMs;
    return sameCalendarDay || sameUtcInstant;
  });

  if (sameDayEvents.length === 0) {
    return {
      classification: "new-independent-record",
      confidenceScore: 0.95,
      signals: [
        {
          category: "temporal",
          label: "Zero Date Collisions",
          score: 1.0,
          passed: true,
          rationale: filterByParticipant
            ? `No existing records found for the candidate participant(s) on ${candidateDay}. Safe for independent insertion.`
            : `No existing records found on ${candidateDay}. Safe for independent insertion.`,
        },
      ],
      recommendation: "Proceed with clean record creation. No duplicate or stub collision detected.",
    };
  }

  let topAssessment: VerificationAssessment | null = null;

  for (const existing of sameDayEvents) {
    const signals: VerificationSignal[] = [];

    // 1. Geographic Alignment (City + Country + Venue conflict check)
    const existCityNorm = normalizeText(existing.city);
    const countriesCompatible = hasCompatibleCountries(existing.country, candidate.country);
    const cityMatches =
      Boolean(candCityNorm && existCityNorm && candCityNorm === existCityNorm) &&
      countriesCompatible;
    const hasDifferentVenues = hasConflictingVenues(existing.venueName, candidate.venueName);
    const geoScore = cityMatches && !hasDifferentVenues ? 0.25 : 0.05;

    signals.push({
      category: "geographic",
      label: "City / Theatre Alignment",
      score: geoScore,
      passed: cityMatches && !hasDifferentVenues,
      rationale: !countriesCompatible
        ? `Events occur in different countries (${existing.country} vs ${candidate.country}).`
        : !cityMatches
        ? `Events occur in different municipalities (${existing.city} vs ${candidate.city}).`
        : hasDifferentVenues
        ? `Events occur at distinct venues within ${existing.city} (${existing.venueName} vs ${candidate.venueName}).`
        : `Both events share the same theatre (${existing.city}, ${existing.country}).`,
    });

    // 2. Lexical & Subject Overlap
    const existingTitle = existing.eventName || (existing as { title?: string }).title || "";
    const titleSim = calculateTokenSimilarity(candidate.title, existingTitle);
    const summarySim = calculateTokenSimilarity(candidate.summary || "", existing.summary || "");
    const textSim = Math.max(titleSim, summarySim);
    const lexicalScore = textSim * 0.35;

    signals.push({
      category: "lexical",
      label: "Title & Subject Semantic Overlap",
      score: lexicalScore,
      passed: textSim >= 0.40,
      rationale: `Token similarity is ${(textSim * 100).toFixed(1)}% between titles and narrative summaries.`,
    });

    // 3. Stub Analysis (informational only — kept separate from identity match ranking)
    const stubResult = evaluateEventStubCompleteness(existing);
    signals.push({
      category: "stub-quality",
      label: "Existing Record Stub Quality",
      score: stubResult.completenessScore,
      passed: stubResult.isStub,
      rationale: stubResult.isStub
        ? `Existing record '${existingTitle}' is a sparse stub (${(stubResult.completenessScore * 100).toFixed(0)}% complete; missing ${stubResult.missingFields.join(", ")}).`
        : `Existing record is fully articulated (${(stubResult.completenessScore * 100).toFixed(0)}% complete).`,
    });

    // 4. Participant Overlap & Capacity (retains both personId and slug)
    const participantOverlap = hasParticipantOverlap(candidate, existing);
    const participantScore = participantOverlap ? 0.25 : 0.05;

    signals.push({
      category: "participant",
      label: "Participant Roster Overlap",
      score: participantScore,
      passed: participantOverlap,
      rationale: participantOverlap
        ? "Target figure is documented on both records."
        : "Participant rosters appear distinct on this date.",
    });

    // 5. Temporal Session Disambiguation (UTC instants, separate local/UTC time fields, and timeOfDay fallback)
    const existingTime = resolveEventTime(existing);
    const hasDifferentTimes = hasConflictingStartTimes(existingTime, candidateTime);
    const sessionScore = !hasDifferentTimes && !hasDifferentVenues ? 0.15 : 0;

    signals.push({
      category: "temporal",
      label: "Session Time Alignment",
      score: sessionScore,
      passed: !hasDifferentTimes,
      rationale: hasDifferentTimes
        ? `Start times or session periods indicate distinct sessions (${existingTime.rawLabel} vs ${candidateTime.rawLabel}).`
        : "No conflicting session start times detected.",
    });

    // Rank strictly by positive identity evidence; never inflate unrelated stubs
    const identityMatchScore = geoScore + lexicalScore + participantScore + sessionScore;

    let classification: DeduplicationClassification;
    let recommendation: string;

    if (
      cityMatches &&
      participantOverlap &&
      textSim >= 0.65 &&
      !hasDifferentTimes &&
      !hasDifferentVenues
    ) {
      classification = "exact-duplicate";
      recommendation = `Record appears to duplicate existing event '${existingTitle}'. Do not create a new event; corroborate claims and append sources to the existing record.`;
    } else if (
      cityMatches &&
      participantOverlap &&
      stubResult.isStub &&
      textSim >= 0.20 &&
      !hasDifferentTimes &&
      !hasDifferentVenues
    ) {
      classification = "potential-stub-enrichment";
      recommendation = `Existing event '${existingTitle}' is an incomplete stub. Recommend enriching this stub with the candidate's verified sources and details rather than creating a duplicate.`;
    } else if (
      participantOverlap &&
      (hasDifferentTimes || hasDifferentVenues || textSim < 0.25 || !cityMatches)
    ) {
      classification = "distinct-same-day";
      recommendation = `Target figure has an existing event on ${candidateDay}, but evidence indicates a distinct appearance (different session, agenda, venue, or location). Proceed with creation using collision-safe suffix.`;
    } else {
      classification = "distinct-same-day";
      recommendation = `Disjoint agendas detected on ${candidateDay}. Proceed as independent milestone.`;
    }

    const assessment: VerificationAssessment = {
      classification,
      confidenceScore: Math.min(1.0, identityMatchScore),
      matchedEventId: existing.id,
      matchedEventSlug: existing.slug,
      matchedEventTitle: existingTitle,
      signals,
      recommendation,
      stubAnalysis: stubResult,
    };

    if (!topAssessment || isBetterAssessment(assessment, topAssessment)) {
      topAssessment = assessment;
    }
  }

  return (
    topAssessment || {
      classification: "new-independent-record",
      confidenceScore: 0.90,
      signals: [],
      recommendation: "Clean insertion.",
    }
  );
}
