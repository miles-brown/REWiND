import { getRelationalStore, getDb } from "@/lib/db/client";
import * as schema from "@/db/schema";
import { eq, inArray, like } from "drizzle-orm";
import type { ExtractedCandidateEvent, DeduplicationMatch } from "./types";
import {
  isAuthoritativeVenuePlaceMatch,
  resolveEntity,
  resolveEntityAsync,
  resolvePlace,
  resolvePlaceAsync,
} from "./resolve";
import { hasHardEventIdentityConflict } from "./source-verification";

interface ParticipantIdentity {
  personId: string | null;
  names: string[];
}

function normalizeParticipantName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeCityName(city?: string | null): string {
  return (city || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function participantsOverlap(
  candidateParticipants: ParticipantIdentity[],
  existingParticipants: ParticipantIdentity[]
): boolean {
  return candidateParticipants.some((candidate) =>
    existingParticipants.some((existing) => {
      if (candidate.personId && existing.personId) {
        return candidate.personId === existing.personId;
      }

      return candidate.names.some((candidateName) =>
        existing.names.some((existingName) => existingName === candidateName)
      );
    })
  );
}

// Generate deterministic fingerprint for strict matching
export function calculateEventFingerprint(
  participants: string[],
  startDate: string,
  city: string,
  eventType: string
): string {
  const sortedP = [...participants].sort().join(",");
  const dateDay = startDate.slice(0, 10);
  const normCity = city.toLowerCase().replace(/\s+/g, "");
  return `fp_${sortedP}_${dateDay}_${normCity}_${eventType}`;
}

// Calculate token similarity between two strings (Jaccard)
export function tokenSimilarity(strA: string, strB: string): number {
  const setA = new Set(strA.normalize("NFKC").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const setB = new Set(strB.normalize("NFKC").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));

  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }

  const union = new Set([...setA, ...setB]).size;
  return intersection / union;
}

export function findDuplicateEvent(
  candidate: ExtractedCandidateEvent
): DeduplicationMatch {
  const store = getRelationalStore();
  const candidateDate = candidate.startDate.slice(0, 10);
  const candCity = normalizeCityName(candidate.city);
  const candidateParticipants = (candidate.participants || []).map((participant) => {
    const normalizedName = normalizeParticipantName(participant.name);
    return {
      personId: resolveEntity(participant.name).personId,
      names: normalizedName ? [normalizedName] : [],
    };
  });
  const resolvedCandidatePlace = resolvePlace(
    candidate.venue,
    candidate.city,
    candidate.country,
    candidate.latitude,
    candidate.longitude
  );
  const candidatePlaceId = isAuthoritativeVenuePlaceMatch(resolvedCandidatePlace)
    ? resolvedCandidatePlace.placeId
    : null;

  let highestMatch: DeduplicationMatch = { isDuplicate: false, similarity: 0.0 };

  for (const existing of store.events) {
    const existingDate = existing.startDate.slice(0, 10);
    const existingPlace = store.places.find((p) => p.id === existing.placeId);
    const existingCity = normalizeCityName(existingPlace?.city);

    // 1. Date match (required base prerequisite)
    if (existingDate !== candidateDate) continue;
    const dateScore = 0.30;

    // 2. City match
    let cityScore = 0.0;
    if (existingCity && candCity) {
      if (existingCity === candCity || existingCity.includes(candCity) || candCity.includes(existingCity)) {
        cityScore = 0.20;
      }
    } else {
      cityScore = 0.05; // Neutral when city is unspecified
    }

    // 3. Event Type match
    const typeScore = existing.eventType === candidate.eventType ? 0.15 : 0.0;

    // 4. Text / lexical similarity
    const titleSim = tokenSimilarity(candidate.title, existing.title);
    const summarySim = tokenSimilarity(candidate.summary, existing.summary || "");
    const textSim = Math.max(titleSim, summarySim);
    const textScore = textSim * 0.35;

    // 5. Participants check & similarity (exclude mismatch-marked rows while keeping them for review)
    const rawExistingParticipants =
      (existing as {
        participants?: Array<{ personId?: string; name?: string; fromMismatchedMerge?: boolean; notes?: string | null }>;
      }).participants || [];
    const existingParticipants = rawExistingParticipants
      .filter((participant) => participant.fromMismatchedMerge !== true && participant.notes !== "merged-candidate-mismatch")
      .map((participant) => {
        const normalizedName = normalizeParticipantName(participant.name || "");
        return {
          personId: participant.personId || null,
          names: normalizedName ? [normalizedName] : [],
        };
      });

    if (candidateParticipants.length > 0 && rawExistingParticipants.length > 0) {
      if (existingParticipants.length === 0 || !participantsOverlap(candidateParticipants, existingParticipants)) {
        // Disjoint or unestablished participant sets on same date/city -> distinct events
        continue;
      }
    }

    const combinedScore = dateScore + cityScore + typeScore + textScore;

    // Enforce minimum lexical text similarity (0.20) or near-identical title to prevent collapsing distinct same-day events
    const hasSufficientLexicalAgreement = textSim >= 0.20 || candidate.title.toLowerCase() === existing.title.toLowerCase();

    if (combinedScore >= 0.70 && hasSufficientLexicalAgreement) {
      const existingVenueName =
        existingPlace?.venue ||
        (existing as { venueName?: string | null }).venueName ||
        null;
      const hardConflict = hasHardEventIdentityConflict({
        candidate: {
          suggestedTitle: candidate.title,
          suggestedDate: candidate.startDate,
          suggestedPlace: `${candidate.venue}, ${candidate.city}, ${candidate.country}`,
        },
        data: candidate as unknown as Record<string, unknown>,
        targetEvent: existing,
        targetCity: existingPlace?.city || null,
        targetCountry: existingPlace?.country || null,
        targetVenue: existingVenueName,
        targetPlaceId: existing.placeId || null,
        targetVenueId: existing.venueId || null,
        targetSubvenue: existing.subvenue || null,
        candidateCity: candidate.city,
        candidateCountry: candidate.country,
        candidateVenue: candidate.venue,
        candidatePlaceId,
        candidateSubvenue: candidate.subvenue || null,
      });
      if (hardConflict) {
        continue;
      }
      if (combinedScore > highestMatch.similarity) {
        highestMatch = {
          isDuplicate: true,
          similarity: Math.min(1.0, combinedScore),
          matchedEventId: existing.id,
          matchedEventTitle: existing.title,
          resolvedCandidateParticipants: candidateParticipants,
        };
      }
    }
  }

  return highestMatch;
}

type DatabaseClient =
  | NonNullable<ReturnType<typeof getDb>>
  | Parameters<Parameters<NonNullable<ReturnType<typeof getDb>>["transaction"]>[0]>[0];

/**
 * Deduplicates an extracted candidate event against live PostgreSQL database records.
 * Falls back to in-memory store when database is not connected.
 */
export async function findDuplicateEventAsync(
  candidate: ExtractedCandidateEvent,
  dbInstance?: DatabaseClient | null,
  preResolvedCandidatePlaceId?: string | null
): Promise<DeduplicationMatch> {
  const db = dbInstance !== undefined ? dbInstance : getDb();
  if (!db) {
    return findDuplicateEvent(candidate);
  }

  const candidateDate = candidate.startDate.slice(0, 10);
  const candCity = normalizeCityName(candidate.city);
  const candidatePlaceId =
    preResolvedCandidatePlaceId !== undefined
      ? preResolvedCandidatePlaceId
      : await resolvePlaceAsync(
          candidate.venue,
          candidate.city,
          candidate.country,
          candidate.latitude,
          candidate.longitude,
          db
        ).then((p) => (isAuthoritativeVenuePlaceMatch(p) ? p.placeId : null));
  // Query events on candidate date from DB
  const matchingDateEvents = await db
    .select({
      id: schema.events.id,
      title: schema.events.title,
      summary: schema.events.summary,
      eventType: schema.events.eventType,
      startDate: schema.events.startDate,
      endDate: schema.events.endDate,
      temporalPrecision: schema.events.temporalPrecision,
      localStartTime: schema.events.localStartTime,
      localEndTime: schema.events.localEndTime,
      utcStartTime: schema.events.utcStartTime,
      utcEndTime: schema.events.utcEndTime,
      utcOffsetSeconds: schema.events.utcOffsetSeconds,
      placeId: schema.events.placeId,
      venueId: schema.events.venueId,
      subvenue: schema.events.subvenue,
    })
    .from(schema.events)
    .where(like(schema.events.startDate, `${candidateDate}%`));

  if (matchingDateEvents.length === 0) {
    return { isDuplicate: false, similarity: 0.0 };
  }

  const matchingEventIds = matchingDateEvents.map((e) => e.id);
  const candidateParticipants = await Promise.all(
    (candidate.participants || []).map(async (participant) => {
      const resolved = await resolveEntityAsync(participant.name, db);
      const normalizedName = normalizeParticipantName(participant.name);
      return {
        personId: resolved.personId,
        names: normalizedName ? [normalizedName] : [],
      };
    })
  );

  // Load places and venues for matching events to check city, country, and venue/subvenue alignment
  const placeIds = Array.from(new Set(matchingDateEvents.map((e) => e.placeId).filter(Boolean))) as string[];
  const places = placeIds.length > 0
    ? await db
        .select({
          id: schema.places.id,
          city: schema.places.city,
          country: schema.places.country,
          venue: schema.places.venue,
        })
        .from(schema.places)
        .where(inArray(schema.places.id, placeIds))
    : [];
  const placeMap = new Map(places.map((p) => [p.id, p]));

  const venueIds = Array.from(new Set(matchingDateEvents.map((e) => e.venueId).filter(Boolean))) as string[];
  const venueRows = venueIds.length > 0
    ? await db
        .select({ id: schema.venues.id, name: schema.venues.name })
        .from(schema.venues)
        .where(inArray(schema.venues.id, venueIds))
    : [];
  const venueMap = new Map(venueRows.map((v) => [v.id, v.name]));

  // Load participants for matching events to check participant alignment
  const participantsRows = matchingEventIds.length > 0
    ? await db
        .select({
          eventId: schema.eventPeople.eventId,
          personId: schema.eventPeople.personId,
          notes: schema.eventPeople.notes,
          canonicalName: schema.people.canonicalName,
          displayName: schema.people.displayName,
        })
        .from(schema.eventPeople)
        .leftJoin(schema.people, eq(schema.eventPeople.personId, schema.people.id))
        .where(inArray(schema.eventPeople.eventId, matchingEventIds))
    : [];

  const eventsWithAnyParticipantRows = new Set<string>();
  const participantsByEvent = new Map<string, ParticipantIdentity[]>();
  for (const row of participantsRows) {
    if (!row.eventId) continue;
    eventsWithAnyParticipantRows.add(row.eventId);
    if (row.notes === "merged-candidate-mismatch") {
      continue;
    }
    const participants = participantsByEvent.get(row.eventId) || [];
    const names = [row.displayName, row.canonicalName]
      .filter((name): name is string => Boolean(name))
      .map(normalizeParticipantName)
      .filter(Boolean);
    participants.push({ personId: row.personId || null, names });
    participantsByEvent.set(row.eventId, participants);
  }

  let highestMatch: DeduplicationMatch = { isDuplicate: false, similarity: 0.0 };

  for (const existing of matchingDateEvents) {
    const existingDate = existing.startDate.slice(0, 10);
    const existingPlaceObj = placeMap.get(existing.placeId || "");
    const existingCity = normalizeCityName(existingPlaceObj?.city);

    if (existingDate !== candidateDate) continue;
    const dateScore = 0.30;

    let cityScore = 0.0;
    if (existingCity && candCity) {
      if (existingCity === candCity || existingCity.includes(candCity) || candCity.includes(existingCity)) {
        cityScore = 0.20;
      }
    } else {
      cityScore = 0.05;
    }

    const typeScore = existing.eventType === candidate.eventType ? 0.15 : 0.0;

    const titleSim = tokenSimilarity(candidate.title, existing.title);
    const summarySim = tokenSimilarity(candidate.summary, existing.summary || "");
    const textSim = Math.max(titleSim, summarySim);
    const textScore = textSim * 0.35;

    // Participant identity check: prevent false merge when candidate and existing event have disjoint or mismatch-only participant sets
    const existingParticipants = participantsByEvent.get(existing.id) || [];
    if (candidateParticipants.length > 0 && eventsWithAnyParticipantRows.has(existing.id)) {
      if (existingParticipants.length === 0 || !participantsOverlap(candidateParticipants, existingParticipants)) {
        // Disjoint or mismatch-only participants -> distinct historical events
        continue;
      }
    }

    const combinedScore = dateScore + cityScore + typeScore + textScore;
    const hasSufficientLexicalAgreement = textSim >= 0.20 || candidate.title.toLowerCase() === existing.title.toLowerCase();

    if (combinedScore >= 0.70 && hasSufficientLexicalAgreement) {
      const hardConflict = hasHardEventIdentityConflict({
        candidate: {
          suggestedTitle: candidate.title,
          suggestedDate: candidate.startDate,
          suggestedPlace: `${candidate.venue}, ${candidate.city}, ${candidate.country}`,
        },
        data: candidate as unknown as Record<string, unknown>,
        targetEvent: existing,
        targetCity: existingPlaceObj?.city || null,
        targetCountry: existingPlaceObj?.country || null,
        targetVenue: existingPlaceObj?.venue || venueMap.get(existing.venueId || "") || null,
        targetPlaceId: existing.placeId || null,
        targetVenueId: existing.venueId || null,
        targetSubvenue: existing.subvenue || null,
        candidateCity: candidate.city,
        candidateCountry: candidate.country,
        candidateVenue: candidate.venue,
        candidatePlaceId,
        candidateSubvenue: candidate.subvenue || null,
      });
      if (hardConflict) {
        continue;
      }
      if (combinedScore > highestMatch.similarity) {
        highestMatch = {
          isDuplicate: true,
          similarity: Math.min(1.0, combinedScore),
          matchedEventId: existing.id,
          matchedEventTitle: existing.title,
          resolvedCandidateParticipants: candidateParticipants,
        };
      }
    }
  }

  return highestMatch;
}
