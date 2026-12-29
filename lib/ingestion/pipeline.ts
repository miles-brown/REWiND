import { createHash } from "node:crypto";
import { getRelationalStore, getDb } from "@/lib/db/client";
import * as schema from "@/db/schema";
import { eq, and, or, sql, ilike, isNull } from "drizzle-orm";
import {
  ExtractedCandidateEventSchema,
  type ExtractedCandidateEvent,
  type RawEvidenceItem,
  type IngestionResult,
} from "./types";

function escapeIlikePattern(str: string): string {
  return str.replace(/[%_\\]/g, "\\$&");
}
import {
  isAuthoritativeVenuePlaceMatch,
  resolveEntity,
  resolveEntityAsync,
  resolvePlace,
  resolvePlaceAsync,
  createParticipantStubId,
  resolvePersonEntityInTransaction,
} from "./resolve";
import {
  calculateEventFingerprint,
  findDuplicateEvent,
  findDuplicateEventAsync,
} from "./deduplicate";
import { evaluatePublicationPolicy } from "./policy-evaluator";
import {
  candidateDescribesTargetEvent,
  EMPTY_SHA256_HEX,
  fetchedDocumentCorroboratesCandidate,
  fetchedDocumentPositivelyContradictsCandidate,
  FETCH_PROVENANCE_VERIFIED_HTTP,
  CORPUS_OCCURRENCE_INVALIDATED_REASON,
  hasHardEventIdentityConflict,
  isHardVerificationRejectionReason,
  isQualifyingPrimaryVerificationSource,
  isValidatedLocatorRedirect,
  normalizeHttpLocator,
  SHA256_HEX_RE,
} from "./source-verification";
import {
  recordAuditEvent,
  recordAuditEventInTransaction,
  recordAuditEventStoreOnly,
} from "./audit";

interface VerifiedFetchPayload {
  sourceId: string;
  url: string;
  requestedUrl: string | null;
  sha256: string;
  httpStatus: number;
  rawContent: string | null;
  bodyOmittedForMemory?: boolean;
  contentType: string;
  fetchProvenance: string;
  fetchedAt: Date;
}

/**
 * Builds a source_fetches row strictly from an explicit HTTP fetch result.
 * Manual excerpts supplied via `rawText` / `manualExcerpt` never serve as the
 * HTTP response body or hash input and never synthesize a fetch record.
 */
function buildVerifiedFetchRecord(source: RawEvidenceItem): VerifiedFetchPayload | null {
  const fetchRes = source.fetchResult;
  if (!fetchRes) return null;
  const locator = normalizeHttpLocator(fetchRes.url);
  if (!locator) return null;
  const requestedUrl = normalizeHttpLocator(fetchRes.requestedUrl) || null;
  const rawContent = typeof fetchRes.rawContent === "string" ? fetchRes.rawContent : null;
  let sha256 = "";
  if (rawContent !== null) {
    const computed = createHash("sha256").update(rawContent).digest("hex");
    if (fetchRes.sha256) {
      const supplied = fetchRes.sha256.trim().toLowerCase();
      if (!SHA256_HEX_RE.test(supplied) || supplied !== computed) {
        return null;
      }
    }
    sha256 = computed;
  } else if (fetchRes.sha256 && SHA256_HEX_RE.test(fetchRes.sha256.trim())) {
    sha256 = fetchRes.sha256.trim().toLowerCase();
  }
  if (!sha256) return null;
  const fetchedAtRaw = fetchRes.fetchedAt || source.fetchedAt;
  const parsedDate = fetchedAtRaw ? new Date(fetchedAtRaw) : new Date();
  return {
    sourceId: source.sourceId,
    url: locator,
    requestedUrl,
    sha256,
    httpStatus: fetchRes.httpStatus,
    rawContent,
    ...(fetchRes.bodyOmittedForMemory ? { bodyOmittedForMemory: true } : {}),
    contentType: fetchRes.contentType || "text/plain",
    fetchProvenance: FETCH_PROVENANCE_VERIFIED_HTTP,
    fetchedAt: Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate,
  };
}

function resolveValidatedRetryLocator(
  source: RawEvidenceItem,
  verifiedFetchRecord: VerifiedFetchPayload | null
): string | null {
  if (!verifiedFetchRecord) return null;
  if (
    verifiedFetchRecord.httpStatus < 200 ||
    verifiedFetchRecord.httpStatus >= 300 ||
    verifiedFetchRecord.httpStatus === 204 ||
    verifiedFetchRecord.sha256.toLowerCase() === EMPTY_SHA256_HEX
  ) {
    return null;
  }
  const sourceLocator = normalizeHttpLocator(source.url);
  const reqLocator = verifiedFetchRecord.requestedUrl;
  const finalLocator = verifiedFetchRecord.url;
  if (reqLocator && reqLocator !== finalLocator) {
    if (isValidatedLocatorRedirect(reqLocator, finalLocator)) {
      return sourceLocator === reqLocator && source.url ? source.url.trim() : reqLocator;
    }
    return null;
  }
  if (sourceLocator && sourceLocator === finalLocator && source.url) {
    return source.url.trim();
  }
  return finalLocator;
}

/**
 * Generates a collision-resistant deterministic slug for an event.
 * so distinct same-day events for the same participants do not collide.
 */
export function deriveEventSlug(
  startDate: string,
  participantIds: string[],
  eventType: string,
  city: string,
  title: string
): string {
  const normType = (eventType || "event").toLowerCase().replace(/[^\w]/g, "-");
  const titleHash = createHash("sha256")
    .update(`${title.trim().toLowerCase()}::${normType}`)
    .digest("hex")
    .slice(0, 6);
  const pIds = participantIds.length > 0 ? participantIds.join("-") : "general";
  const citySlug = (city || "unknown").toLowerCase().replace(/[^\w]/g, "-").slice(0, 20);
  return `evt-${startDate.slice(0, 10)}-${pIds}-${normType}-${citySlug}-${titleHash}`;
}

export function processCandidateEvent(
  rawCandidate: ExtractedCandidateEvent,
  source: RawEvidenceItem
): Promise<IngestionResult> & IngestionResult {
  // Validate candidate schema strictly (calendar dates, range validation, field lengths)
  const candidate = ExtractedCandidateEventSchema.parse(rawCandidate);
  const store = getRelationalStore();
  const db = getDb();

  // 1. Resolve Entities Synchronously from Store (for sync return and test fallback)
  const entityResolutions = candidate.participants.map((p) => resolveEntity(p.name));
  const resolvedParticipantIds = entityResolutions
    .map((e) => e.personId)
    .filter((id): id is string => id !== null);

  const resolveParticipantOrMentionSync = (mention: string): string | null => {
    const norm = mention.toLowerCase().trim();
    for (let i = 0; i < candidate.participants.length; i++) {
      const p = candidate.participants[i];
      const res = entityResolutions[i];
      if (
        p.name.toLowerCase().trim() === norm ||
        (res?.canonicalName && res.canonicalName.toLowerCase().trim() === norm) ||
        (res?.personId && res.personId.toLowerCase().trim() === norm)
      ) {
        return res?.personId || null;
      }
    }
    return resolveEntity(mention)?.personId || null;
  };

  // 2. Resolve Place Synchronously
  const placeResolution = resolvePlace(
    candidate.venue,
    candidate.city,
    candidate.country,
    candidate.latitude,
    candidate.longitude
  );

  // 3. Check for Duplicate Events
  const deduplication = findDuplicateEvent(candidate);

  // 4. Resolve Canonical Source Tier from Memory Store if already registered
  let existingSource = store.sources.find((s) => s.id === source.sourceId);
  const effectiveSourceTier = (existingSource?.tier as typeof source.sourceTier) || source.sourceTier;

  // 5. Evaluate Policy Lane using Canonical Source Tier
  const policy = evaluatePublicationPolicy(candidate, effectiveSourceTier, entityResolutions);

  // 6. Generate Candidate ID and Fingerprint
  const fingerprint = calculateEventFingerprint(
    resolvedParticipantIds,
    candidate.startDate,
    candidate.city,
    candidate.eventType
  );
  let candidateId = `cand-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  let publishedEventId: string | undefined;
  let auditPromise: Promise<unknown> | undefined;

  // 7. Ensure Source (and real fetch provenance if fetched) is Registered in Memory Store
  if (!existingSource) {
    existingSource = {
      id: source.sourceId,
      title: source.sourceTitle,
      publisher: source.publisher,
      sourceType: source.sourceType,
      tier: source.sourceTier,
      url: source.url || null,
      archiveUrl: null,
      author: null,
      // Do not copy the event date; source publication date is unknown unless explicitly supplied.
      publicationDate: null,
      trustScore: source.sourceTier === "tier-a" ? 1.0 : source.sourceTier === "tier-b" ? 0.9 : 0.8,
      sourceLevel: null,
      independenceStatus: null,
      derivedFromSourceId: null,
      sourceQuality: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    store.sources.push(existingSource);
  }

  const verifiedFetchRecord = buildVerifiedFetchRecord(source);
  const validatedRetryLocator = resolveValidatedRetryLocator(source, verifiedFetchRecord);
  const isQualifyingArchivalFetch = Boolean(
    verifiedFetchRecord &&
      !verifiedFetchRecord.bodyOmittedForMemory &&
      isQualifyingPrimaryVerificationSource(
        {
          id: source.sourceId,
          tier: "tier-a",
          sourceType: "official-transcript",
          url: existingSource?.url || validatedRetryLocator || source.url || null,
          archiveUrl: existingSource?.archiveUrl || null,
        },
        [verifiedFetchRecord]
      )
  );
  const hasDemonstratedFetchConflict = Boolean(
    isQualifyingArchivalFetch &&
      verifiedFetchRecord &&
      fetchedDocumentPositivelyContradictsCandidate(verifiedFetchRecord, candidate, source.rawText)
  );
  if (!db && existingSource && !normalizeHttpLocator(existingSource.url) && validatedRetryLocator) {
    existingSource.url = validatedRetryLocator;
  }

  // Route demonstrated primary-evidence conflicts to human review before creating public records
  let effectivePolicy = policy;
  if (!deduplication.isDuplicate && hasDemonstratedFetchConflict && (policy.lane === "auto-publish" || policy.lane === "provisional")) {
    effectivePolicy = {
      lane: "human-review",
      ruleId: "REW-POL-EVIDENCE-CONFLICT",
      reason: "Fetched primary document conflicts with candidate metadata; held for human editorial review.",
      isEligible: false,
    };
  }
  if (!db && verifiedFetchRecord) {
    if (!Array.isArray(store.sourceFetches)) {
      store.sourceFetches = [];
    }
    const existingMemFetch = store.sourceFetches.find(
      (f) =>
        f.sourceId === verifiedFetchRecord.sourceId &&
        (normalizeHttpLocator(f.url) || f.url) === verifiedFetchRecord.url &&
        (normalizeHttpLocator(f.requestedUrl) || null) === verifiedFetchRecord.requestedUrl &&
        f.httpStatus === verifiedFetchRecord.httpStatus &&
        f.sha256 === verifiedFetchRecord.sha256 &&
        f.fetchProvenance === verifiedFetchRecord.fetchProvenance
    );
    if (!existingMemFetch) {
      store.sourceFetches.push({
        id: store.sourceFetches.length + 1,
        sourceId: verifiedFetchRecord.sourceId,
        url: verifiedFetchRecord.url,
        requestedUrl: verifiedFetchRecord.requestedUrl,
        sha256: verifiedFetchRecord.sha256,
        httpStatus: verifiedFetchRecord.httpStatus,
        rawContent: verifiedFetchRecord.rawContent,
        contentType: verifiedFetchRecord.contentType,
        fetchProvenance: verifiedFetchRecord.fetchProvenance,
        fetchedAt: verifiedFetchRecord.fetchedAt,
      });
    } else if (
      !existingMemFetch.rawContent &&
      verifiedFetchRecord.rawContent &&
      !verifiedFetchRecord.bodyOmittedForMemory
    ) {
      existingMemFetch.rawContent = verifiedFetchRecord.rawContent;
    }
  }

  // 7. Action Based on Policy Lane (In-Memory Store only when db is absent)
  if (!db) {
    if (effectivePolicy.lane === "auto-publish" || effectivePolicy.lane === "provisional") {
      if (deduplication.isDuplicate && deduplication.matchedEventId) {
        // MERGE PATH: Attach additional evidence and claims to existing event
        publishedEventId = deduplication.matchedEventId;

        const existingClaims = store.claims.filter((c) => c.eventId === publishedEventId);
        const seenMemClaimKeys = new Set<string>();
        const claimsToInsert = candidate.claims.filter((clm) => {
          const normStatement = clm.statement.trim().toLowerCase();
          const subId = resolveParticipantOrMentionSync(clm.subjectMention);
          const key = `${subId ?? ""}::${normStatement}`;
          if (seenMemClaimKeys.has(key)) return false;
          seenMemClaimKeys.add(key);
          return !existingClaims.some(
            (ec) =>
              ec.statement.trim().toLowerCase() === normStatement &&
              ec.subjectId === subId
          );
        });

        const insertedMemClaimIds: string[] = [];
        claimsToInsert.forEach((clm, idx) => {
          const id = `clm-${publishedEventId}-${Date.now()}-${idx}`;
          insertedMemClaimIds.push(id);
          const subId = resolveParticipantOrMentionSync(clm.subjectMention);
          store.claims.push({
            id,
            eventId: publishedEventId!,
            subjectId: subId,
            subjectEntityType: subId ? "person" : "event",
            subjectEntityId: subId || publishedEventId!,
            claimType: clm.claimType,
            statement: clm.statement,
            claimedTime: clm.claimedTime || null,
            claimedVenue: clm.claimedVenue || null,
            sourceId: source.sourceId,
            confidence: "limited",
            claimStatus: "PROVISIONAL",
            epistemicClass: "attributed assertion",
            supportingExcerpt: clm.supportingExcerpt || null,
            contradictsClaimId: null,
            contestationNotes: null,
            legalStatus: null,
            isAttributedOnly: false,
            attributionSpeakerId: null,
            createdAt: new Date(),
          });
        });

        // Merge participant identity into existing in-memory event if present and adopt verified fetch evidence
        const targetEvent = store.events.find((e) => e.id === publishedEventId);
        let memPromotedConfidence: number | null = null;
        let memMergeVerified = false;
        if (targetEvent) {
          const targetPlace = targetEvent.placeId
            ? store.places.find((p) => p.id === targetEvent.placeId)
            : undefined;
          const memEstablishedTargetParticipants = (targetEvent.participants || []).filter(
            (ep) => !ep.fromMismatchedMerge
          );
          const memCandidateParticipants =
            deduplication.resolvedCandidateParticipants ??
            candidate.participants.map((p, idx) => ({
              personId: entityResolutions[idx]?.personId ?? null,
              name: p.name,
            }));
          const describesTarget = candidateDescribesTargetEvent({
            candidate: {
              suggestedTitle: candidate.title,
              suggestedDate: candidate.startDate,
              suggestedPlace: `${candidate.venue}, ${candidate.city}, ${candidate.country}`,
            },
            data: candidate as unknown as Record<string, unknown>,
            targetEvent,
            targetCity: targetPlace?.city || null,
            targetCountry: targetPlace?.country || null,
            targetVenue: targetPlace?.venue || null,
            targetVenueId: targetEvent.venueId || null,
            targetSubvenue: targetEvent.subvenue || null,
            candidateCity: candidate.city,
            candidateCountry: candidate.country,
            candidateVenue: candidate.venue,
            candidateSubvenue: candidate.subvenue || null,
            candidateParticipants: memCandidateParticipants,
            targetParticipants: memEstablishedTargetParticipants,
            strictAutoPromotion: true,
          });
          const memCorroborationTarget = {
            title: targetEvent.title || candidate.title,
            startDate: targetEvent.startDate || candidate.startDate,
            endDate: targetEvent.endDate ?? candidate.endDate ?? null,
            temporalPrecision: targetEvent.temporalPrecision ?? candidate.temporalPrecision ?? null,
            localStartTime: targetEvent.localStartTime ?? null,
            localEndTime: targetEvent.localEndTime ?? null,
            utcStartTime: targetEvent.utcStartTime ?? null,
            utcEndTime: targetEvent.utcEndTime ?? null,
            utcOffsetSeconds: targetEvent.utcOffsetSeconds ?? null,
            venue: targetPlace?.venue || candidate.venue,
            subvenue: targetEvent.subvenue || candidate.subvenue || null,
            city: targetPlace?.city || candidate.city,
            participants: memEstablishedTargetParticipants.map((ep) => ({ name: ep.name || null })),
          };
          const memRejectedIds = new Set(targetEvent.verificationRejectedSourceIds || []);
          const memRequireExplicit = memRejectedIds.has(CORPUS_OCCURRENCE_INVALIDATED_REASON);
          const memFetches = (store.sourceFetches || []).filter((f) => f.sourceId === source.sourceId);
          const hasCorroboratingFetch = memFetches.some(
            (f) =>
              isQualifyingPrimaryVerificationSource(existingSource, [f]) &&
              fetchedDocumentCorroboratesCandidate(f, memCorroborationTarget, source.rawText, {
                requireExplicitTemporalSupport: memRequireExplicit,
              })
          );
          const memLinkEligible = describesTarget && hasCorroboratingFetch && !hasDemonstratedFetchConflict;
          memMergeVerified = policy.lane === "auto-publish" && memLinkEligible;
          if (memMergeVerified && insertedMemClaimIds.length > 0) {
            const promotedSet = new Set(insertedMemClaimIds);
            for (const c of store.claims) {
              if (promotedSet.has(c.id)) {
                c.confidence = "confirmed";
                c.claimStatus = "ESTABLISHED";
                c.epistemicClass = "documented fact";
              }
            }
          }
          if (targetEvent.verificationStatus === "provisional" && memLinkEligible) {
            memPromotedConfidence = Math.max(targetEvent.confidenceScore ?? 0, 0.98);
            targetEvent.verificationStatus = "verified";
            targetEvent.confidenceScore = memPromotedConfidence;
            targetEvent.updatedAt = new Date();
          }
          if (!Array.isArray(targetEvent.sourceIds)) {
            targetEvent.sourceIds = [];
          }
          if (!targetEvent.sourceIds.includes(source.sourceId)) {
            targetEvent.sourceIds.push(source.sourceId);
          }
          if (memLinkEligible) {
            if (!Array.isArray(targetEvent.verificationEligibleSourceIds)) {
              targetEvent.verificationEligibleSourceIds = [];
            }
            if (!targetEvent.verificationEligibleSourceIds.includes(source.sourceId)) {
              targetEvent.verificationEligibleSourceIds.push(source.sourceId);
            }
          }
          if (!Array.isArray(targetEvent.participants)) {
            targetEvent.participants = [];
          }
          candidate.participants.forEach((p, idx) => {
            const pId = entityResolutions[idx]?.personId || resolveEntity(p.name).personId;
            const existingPart = targetEvent.participants!.find(
              (ep) => ep.personId === pId || (ep.name && ep.name.toLowerCase() === p.name.toLowerCase())
            );
            if (!existingPart) {
              targetEvent.participants!.push({
                personId: pId,
                name: p.name,
                role: p.role,
                presenceMode: p.presenceMode || "physical",
                ...(describesTarget ? {} : { fromMismatchedMerge: true }),
              });
            } else if (describesTarget && existingPart.fromMismatchedMerge) {
              existingPart.role = p.role;
              existingPart.presenceMode = p.presenceMode || "physical";
              delete existingPart.fromMismatchedMerge;
            }
          });
        }

        auditPromise = recordAuditEvent(
          "merged",
          policy.ruleId,
          {
            matchedEventId: publishedEventId,
            sourceId: source.sourceId,
            similarity: deduplication.similarity,
            claimsAdded: claimsToInsert.length,
          },
          publishedEventId,
          candidateId
        );
        auditPromise.catch(() => {});
        if (memPromotedConfidence !== null) {
          const promoteAuditPromise = recordAuditEvent(
            "verified-promoted",
            "REW-VER-AUTO-PROMOTE",
            {
              matchedEventId: publishedEventId,
              sourceId: source.sourceId,
              previousVerificationStatus: "provisional",
              verificationStatus: "verified",
              confidenceScore: memPromotedConfidence,
            },
            publishedEventId,
            candidateId
          );
          promoteAuditPromise.catch(() => {});
        }
      } else {
        // NEW EVENT PATH: Create new verified/provisional record
        const resolvedPlaceId =
          placeResolution.confidence > 0 ? placeResolution.placeId : "plc-unverified-origin";
        let existingPlace = store.places.find((p) => p.id === resolvedPlaceId);
        if (!existingPlace) {
          const baseStoreSlug = resolvedPlaceId.replace(/^plc-/, "");
          const takenStoreSlugs = new Set(store.places.map((p) => p.slug.toLowerCase()));
          let candidateStoreSlug = baseStoreSlug;
          for (let suffixIdx = 2; takenStoreSlugs.has(candidateStoreSlug.toLowerCase()); suffixIdx++) {
            candidateStoreSlug = `${baseStoreSlug}-${suffixIdx}`;
          }
          existingPlace = {
            id: resolvedPlaceId,
            slug: candidateStoreSlug,
            venue: placeResolution.venue,
            city: placeResolution.city,
            country: placeResolution.country,
            latitude:
              placeResolution.confidence > 0
                ? placeResolution.latitude ?? (candidate.latitude !== undefined ? candidate.latitude : null)
                : null,
            longitude:
              placeResolution.confidence > 0
                ? placeResolution.longitude ?? (candidate.longitude !== undefined ? candidate.longitude : null)
                : null,
            placeType: "venue",
          };
          store.places.push(existingPlace);
        }

        const baseSlug = deriveEventSlug(
          candidate.startDate,
          resolvedParticipantIds,
          candidate.eventType,
          candidate.city,
          candidate.title
        );
        let eventSlug = baseSlug;
        let collisionIdx = 2;
        while (store.events.some((event) => event.id === eventSlug)) {
          eventSlug = `${baseSlug}-${collisionIdx++}`;
        }
        publishedEventId = eventSlug;

        const newEventMemFetches = (store.sourceFetches || []).filter((f) => f.sourceId === source.sourceId);
        const hasCorroboratingNewEventFetch =
          !hasDemonstratedFetchConflict &&
          newEventMemFetches.some(
            (f) =>
              isQualifyingPrimaryVerificationSource(existingSource, [f]) &&
              fetchedDocumentCorroboratesCandidate(f, candidate, source.rawText)
          );
        const newEventVerified = effectivePolicy.lane === "auto-publish" && hasCorroboratingNewEventFetch;

        store.events.push({
          id: eventSlug,
          slug: eventSlug,
          parentId: null,
          eventType: candidate.eventType,
          title: candidate.title,
          summary: candidate.summary,
          description: candidate.description || null,
          startDate: candidate.startDate,
          endDate: candidate.endDate || null,
          temporalPrecision: candidate.temporalPrecision,
          dayOfWeek: null,
          localStartTime: null,
          localEndTime: null,
          utcStartTime: null,
          utcEndTime: null,
          timezoneId: null,
          utcOffsetSeconds: null,
          timezoneAbbreviation: null,
          dstObserved: null,
          timezoneConfidence: null,
          timeConversionMethod: null,
          timeStandard: null,
          durationSeconds: null,
          durationPrecision: null,
          durationBasis: null,
          holidayApplicable: false,
          holidayName: null,
          holidayType: null,
          holidayJurisdiction: null,
          isTravelEvent: false,
          transportMode: null,
          flightIdentifier: null,
          isDocumentedFlight: false,
          flightCorridor: null,
          departureAirportIata: null,
          arrivalAirportIata: null,
          originWaypoint: null,
          destinationWaypoint: null,
          routeCoordinates: null,
          travelInferences: null,
          journeyLegs: null,
          placeId: resolvedPlaceId,
          seriesId: null,
          venueId: null,
          subvenue: candidate.subvenue || null,
          addressId: null,
          verificationStatus: newEventVerified ? "verified" : "provisional",
          confidenceScore: newEventVerified ? 0.98 : 0.5,
          publicationStatus: "published",
          publicationLane: effectivePolicy.lane,
          significanceScore: 85,
          embedding: null,
          sourceIds: [source.sourceId],
          verificationEligibleSourceIds: hasCorroboratingNewEventFetch ? [source.sourceId] : [],
          participants: candidate.participants.map((p, idx) => ({
            personId: entityResolutions[idx]?.personId || resolveEntity(p.name).personId,
            name: p.name,
            role: p.role,
            presenceMode: p.presenceMode || "physical",
          })),
          createdAt: new Date(),
          updatedAt: new Date(),
        });

        // Add claims
        candidate.claims.forEach((clm, idx) => {
          const subId = resolveParticipantOrMentionSync(clm.subjectMention);
          store.claims.push({
            id: `clm-${eventSlug}-${idx}`,
            eventId: eventSlug,
            subjectId: subId,
            subjectEntityType: subId ? "person" : "event",
            subjectEntityId: subId || eventSlug,
            claimType: clm.claimType,
            statement: clm.statement,
            claimedTime: clm.claimedTime || null,
            claimedVenue: clm.claimedVenue || null,
            sourceId: source.sourceId,
            confidence: newEventVerified ? "confirmed" : "limited",
            claimStatus: newEventVerified ? "ESTABLISHED" : "PROVISIONAL",
            epistemicClass: newEventVerified ? "documented fact" : "attributed assertion",
            supportingExcerpt: clm.supportingExcerpt || null,
            contradictsClaimId: null,
            contestationNotes: null,
            legalStatus: null,
            isAttributedOnly: false,
            attributionSpeakerId: null,
            createdAt: new Date(),
          });
        });

        // Add quotes
        if (candidate.quotes && candidate.quotes.length > 0) {
          candidate.quotes.forEach((q, idx) => {
            const spkId = resolveParticipantOrMentionSync(q.speaker);
            store.quotes.push({
              id: `quo-${eventSlug}-${idx}`,
              eventId: eventSlug,
              speakerId: spkId || createParticipantStubId(q.speaker),
              quote: q.quote,
              context: q.context || null,
              language: "en",
              sourceId: source.sourceId,
              timestampInMedia: null,
              createdAt: new Date(),
            });
          });
        }

        auditPromise = recordAuditEvent(
          "auto-published",
          effectivePolicy.ruleId,
          {
            eventId: eventSlug,
            sourceId: source.sourceId,
            sourceTier: source.sourceTier,
            lane: effectivePolicy.lane,
          },
          eventSlug,
          candidateId
        );
        auditPromise.catch(() => {});
      }
    } else {
      const existingPending = store.candidateEvents.find(
        (c) => c.fingerprint === fingerprint && c.status === "pending"
      );

      if (existingPending) {
        candidateId = existingPending.id;
        const auditEntry = store.auditLog[0];
        const syncResult: IngestionResult = {
          candidateId: existingPending.id,
          fingerprint,
          lane: effectivePolicy.lane,
          publishedEventId: undefined,
          deduplication,
          policy: effectivePolicy,
          auditId: auditEntry ? auditEntry.id : 0,
        };
        return Object.assign(Promise.resolve(syncResult), syncResult);
      } else {
        // Embed sourceId with rawExtraction payload so approval preserves citation
        const rawPayload = JSON.stringify({ ...candidate, sourceId: source.sourceId });

        store.candidateEvents.unshift({
          id: candidateId,
          fingerprint,
          rawExtraction: rawPayload,
          suggestedTitle: candidate.title,
          suggestedDate: candidate.startDate,
          suggestedPlace: `${candidate.venue}, ${candidate.city}, ${candidate.country}`,
          suggestedParticipants: JSON.stringify(candidate.participants),
          primarySourceTier: source.sourceTier,
          assignedLane: effectivePolicy.lane,
          duplicateMatchId: deduplication.matchedEventId || null,
          duplicateSimilarity: deduplication.similarity,
          status: "pending",
          rejectionReason: null,
          createdAt: new Date(),
        });

        auditPromise = recordAuditEvent(
          "queued-for-review",
          effectivePolicy.ruleId,
          {
            candidateId,
            sourceId: source.sourceId,
            reason: effectivePolicy.reason,
          },
          undefined,
          candidateId
        );
        auditPromise.catch(() => {});
      }
    }
  }

  const auditEntry = store.auditLog[0];
  const syncResult: IngestionResult = {
    candidateId,
    fingerprint,
    lane: effectivePolicy.lane,
    publishedEventId,
    deduplication,
    policy: effectivePolicy,
    auditId: auditEntry ? auditEntry.id : 0,
  };

  const asyncPromise = (async () => {
    if (auditPromise) {
      await auditPromise;
    }

    if (!db) {
      return syncResult;
    }

    // In live DB execution: resolve entities against PostgreSQL
    const liveEntityResolutions = await Promise.all(
      candidate.participants.map((p) => resolveEntityAsync(p.name, db))
    );
    const liveResolvedParticipantIds = liveEntityResolutions
      .map((e) => e.personId)
      .filter((id): id is string => id !== null);

    // Resolve place live against database gazetteer
    const livePlaceResolution = await resolvePlaceAsync(
      candidate.venue,
      candidate.city,
      candidate.country,
      candidate.latitude,
      candidate.longitude,
      db
    );

    // Deduplicate against live PostgreSQL database events using authoritative exact/alias place identity
    const liveCandidatePlaceId = isAuthoritativeVenuePlaceMatch(livePlaceResolution)
      ? livePlaceResolution.placeId
      : null;
    const liveDeduplication = await findDuplicateEventAsync(candidate, db, liveCandidatePlaceId);
    syncResult.deduplication = liveDeduplication;

    // Resolve Canonical Source Tier from Database before Policy Evaluation
    const [existingDbSource] = await db
      .select({ id: schema.sources.id, tier: schema.sources.tier })
      .from(schema.sources)
      .where(eq(schema.sources.id, source.sourceId));

    const effectiveLiveSourceTier = (existingDbSource?.tier as typeof source.sourceTier) || source.sourceTier;
    let livePolicy = evaluatePublicationPolicy(candidate, effectiveLiveSourceTier, liveEntityResolutions);
    if (!liveDeduplication.isDuplicate && hasDemonstratedFetchConflict && (livePolicy.lane === "auto-publish" || livePolicy.lane === "provisional")) {
      livePolicy = {
        lane: "human-review",
        ruleId: "REW-POL-EVIDENCE-CONFLICT",
        reason: "Fetched primary document conflicts with candidate metadata; held for human editorial review.",
        isEligible: false,
      };
    }
    const liveFingerprint = calculateEventFingerprint(
      liveResolvedParticipantIds,
      candidate.startDate,
      candidate.city,
      candidate.eventType
    );

    syncResult.lane = livePolicy.lane;
    syncResult.policy = livePolicy;
    syncResult.fingerprint = liveFingerprint;

    const resolveParticipantOrMentionLive = async (mention: string): Promise<string | null> => {
      const norm = mention.toLowerCase().trim();
      for (let i = 0; i < candidate.participants.length; i++) {
        const p = candidate.participants[i];
        const res = liveEntityResolutions[i];
        if (
          p.name.toLowerCase().trim() === norm ||
          (res?.canonicalName && res.canonicalName.toLowerCase().trim() === norm) ||
          (res?.personId && res.personId.toLowerCase().trim() === norm)
        ) {
          return res?.personId || null;
        }
      }
      const direct = await resolveEntityAsync(mention, db);
      return direct?.personId || null;
    };

    let finalLiveSourceTier = effectiveLiveSourceTier;
    let livePersistedClaimsAdded = candidate.claims.length;
    let livePromotedTarget: { eventId: string; confidenceScore: number } | null = null;
    let committedRetryLocator: string | null = null;
    let liveMergeAbortedForConflict = false;

    await db.transaction(async (tx) => {
      // 1. Ensure Source exists in DB
      if (!existingDbSource) {
        await tx
          .insert(schema.sources)
          .values({
            id: source.sourceId,
            title: source.sourceTitle,
            publisher: source.publisher,
            sourceType: source.sourceType,
            tier: source.sourceTier,
            url: source.url || null,
            archiveUrl: null,
            author: null,
            publicationDate: null,
            trustScore: source.sourceTier === "tier-a" ? 1.0 : source.sourceTier === "tier-b" ? 0.9 : 0.8,
          })
          .onConflictDoNothing();
      }

      // Re-read winning persisted source row by sourceId and recompute livePolicy before entering publication branch
      const [winningDbSource] = await tx
        .select({ id: schema.sources.id, tier: schema.sources.tier, url: schema.sources.url })
        .from(schema.sources)
        .where(eq(schema.sources.id, source.sourceId));

      // Fill missing canonical source URL when a trusted retry supplies a validated locator
      if (winningDbSource && !normalizeHttpLocator(winningDbSource.url) && validatedRetryLocator) {
        await tx
          .update(schema.sources)
          .set({ url: validatedRetryLocator })
          .where(eq(schema.sources.id, source.sourceId));
        committedRetryLocator = validatedRetryLocator;
      }

      finalLiveSourceTier = (winningDbSource?.tier as typeof source.sourceTier) || effectiveLiveSourceTier;
      livePolicy = evaluatePublicationPolicy(candidate, finalLiveSourceTier, liveEntityResolutions);
      // Preserve the pre-transaction evidence-conflict hold when the tier-only policy is recomputed
      if (
        !liveDeduplication.isDuplicate &&
        hasDemonstratedFetchConflict &&
        (livePolicy.lane === "auto-publish" || livePolicy.lane === "provisional")
      ) {
        livePolicy = {
          lane: "human-review",
          ruleId: "REW-POL-EVIDENCE-CONFLICT",
          reason: "Fetched primary document conflicts with candidate metadata; held for human editorial review.",
          isEligible: false,
        };
      }
      syncResult.lane = livePolicy.lane;
      syncResult.policy = livePolicy;

      // 2. Hash and preserve fetched source payload in schema.sourceFetches only when real HTTP fetch evidence exists (SOURCE_POLICY.md)
      if (verifiedFetchRecord) {
        const [existingFetch] = await tx
          .select({ id: schema.sourceFetches.id, rawContent: schema.sourceFetches.rawContent })
          .from(schema.sourceFetches)
          .where(
            and(
              eq(schema.sourceFetches.sourceId, verifiedFetchRecord.sourceId),
              eq(schema.sourceFetches.url, verifiedFetchRecord.url),
              verifiedFetchRecord.requestedUrl
                ? eq(schema.sourceFetches.requestedUrl, verifiedFetchRecord.requestedUrl)
                : isNull(schema.sourceFetches.requestedUrl),
              eq(schema.sourceFetches.httpStatus, verifiedFetchRecord.httpStatus),
              eq(schema.sourceFetches.sha256, verifiedFetchRecord.sha256),
              eq(schema.sourceFetches.fetchProvenance, verifiedFetchRecord.fetchProvenance)
            )
          );
        if (!existingFetch) {
          await tx.insert(schema.sourceFetches).values({
            sourceId: verifiedFetchRecord.sourceId,
            url: verifiedFetchRecord.url,
            requestedUrl: verifiedFetchRecord.requestedUrl,
            sha256: verifiedFetchRecord.sha256,
            httpStatus: verifiedFetchRecord.httpStatus,
            rawContent: verifiedFetchRecord.rawContent,
            contentType: verifiedFetchRecord.contentType,
            fetchProvenance: verifiedFetchRecord.fetchProvenance,
            fetchedAt: verifiedFetchRecord.fetchedAt,
          });
        } else if (
          !existingFetch.rawContent &&
          verifiedFetchRecord.rawContent &&
          !verifiedFetchRecord.bodyOmittedForMemory
        ) {
          await tx
            .update(schema.sourceFetches)
            .set({ rawContent: verifiedFetchRecord.rawContent })
            .where(eq(schema.sourceFetches.id, existingFetch.id));
        }
      }

      if (livePolicy.lane === "auto-publish" || livePolicy.lane === "provisional") {
        let isLiveDuplicate = liveDeduplication.isDuplicate && Boolean(liveDeduplication.matchedEventId);
        let abortedMergeForHardConflict = false;
        if (isLiveDuplicate) {
          const targetEventId = liveDeduplication.matchedEventId!;

          // Serialize concurrent duplicate-merge transactions on target event
          await tx.execute(
            sql`SELECT pg_advisory_xact_lock(hashtext(${targetEventId}))`
          );

          // Evaluate candidate identity alignment BEFORE linking eligibility, promotion, or participant classification
          const [lockedTarget] = await tx
            .select({
              id: schema.events.id,
              title: schema.events.title,
              summary: schema.events.summary,
              startDate: schema.events.startDate,
              endDate: schema.events.endDate,
              temporalPrecision: schema.events.temporalPrecision,
              localStartTime: schema.events.localStartTime,
              localEndTime: schema.events.localEndTime,
              utcStartTime: schema.events.utcStartTime,
              utcEndTime: schema.events.utcEndTime,
              utcOffsetSeconds: schema.events.utcOffsetSeconds,
              eventType: schema.events.eventType,
              placeId: schema.events.placeId,
              venueId: schema.events.venueId,
              subvenue: schema.events.subvenue,
              verificationStatus: schema.events.verificationStatus,
              confidenceScore: schema.events.confidenceScore,
              updatedAt: schema.events.updatedAt,
            })
            .from(schema.events)
            .where(eq(schema.events.id, targetEventId))
            .for("update");
          let describesTargetForLiveMerge = false;
          let targetCity: string | null = null;
          let targetCountry: string | null = null;
          let targetVenue: string | null = null;
          let establishedTargetParticipants: Array<{ personId: string; names: string[] }> = [];
          if (lockedTarget) {
            if (lockedTarget.placeId) {
              const [targetPlace] = await tx
                .select({
                  city: schema.places.city,
                  country: schema.places.country,
                  venue: schema.places.venue,
                })
                .from(schema.places)
                .where(eq(schema.places.id, lockedTarget.placeId));
              targetCity = targetPlace?.city || null;
              targetCountry = targetPlace?.country || null;
              targetVenue = targetPlace?.venue || null;
            }
            if (lockedTarget.venueId && !targetVenue) {
              const [targetVenueRow] = await tx
                .select({ name: schema.venues.name })
                .from(schema.venues)
                .where(eq(schema.venues.id, lockedTarget.venueId));
              targetVenue = targetVenueRow?.name || null;
            }
            abortedMergeForHardConflict = hasHardEventIdentityConflict({
              candidate: {
                suggestedTitle: candidate.title,
                suggestedDate: candidate.startDate,
                suggestedPlace: `${candidate.venue}, ${candidate.city}, ${candidate.country}`,
              },
              data: candidate as unknown as Record<string, unknown>,
              targetEvent: lockedTarget,
              targetCity,
              targetCountry,
              targetVenue,
              targetPlaceId: lockedTarget.placeId || null,
              targetVenueId: lockedTarget.venueId || null,
              targetSubvenue: lockedTarget.subvenue || null,
              candidateCity: candidate.city,
              candidateCountry: candidate.country,
              candidateVenue: candidate.venue,
              candidatePlaceId: liveCandidatePlaceId,
              candidateSubvenue: candidate.subvenue || null,
            });
            if (abortedMergeForHardConflict) {
              liveMergeAbortedForConflict = true;
              isLiveDuplicate = false;
              if (
                hasDemonstratedFetchConflict &&
                (livePolicy.lane === "auto-publish" || livePolicy.lane === "provisional")
              ) {
                livePolicy = {
                  lane: "human-review",
                  ruleId: "REW-POL-EVIDENCE-CONFLICT",
                  reason: "Fetched primary document conflicts with candidate metadata; held for human editorial review.",
                  isEligible: false,
                };
                syncResult.lane = livePolicy.lane;
                syncResult.policy = livePolicy;
              }
            } else {
              const targetParticipantRows = await tx
                .select({
                  personId: schema.eventPeople.personId,
                  notes: schema.eventPeople.notes,
                  canonicalName: schema.people.canonicalName,
                  displayName: schema.people.displayName,
                })
                .from(schema.eventPeople)
                .leftJoin(schema.people, eq(schema.eventPeople.personId, schema.people.id))
                .where(eq(schema.eventPeople.eventId, targetEventId));
              establishedTargetParticipants = targetParticipantRows
                .filter((row) => row.notes !== "merged-candidate-mismatch")
                .map((row) => ({
                  personId: row.personId,
                  names: [row.displayName, row.canonicalName].filter((n): n is string => Boolean(n)),
                }));
              const liveCandidateParticipants =
                liveDeduplication.resolvedCandidateParticipants ??
                candidate.participants.map((p, idx) => ({
                  personId:
                    liveEntityResolutions[idx] && liveEntityResolutions[idx].confidence >= 0.9
                      ? liveEntityResolutions[idx].personId
                      : null,
                  name: p.name,
                }));
              describesTargetForLiveMerge = candidateDescribesTargetEvent({
                candidate: {
                  suggestedTitle: candidate.title,
                  suggestedDate: candidate.startDate,
                  suggestedPlace: `${candidate.venue}, ${candidate.city}, ${candidate.country}`,
                },
                data: candidate as unknown as Record<string, unknown>,
                targetEvent: lockedTarget,
                targetCity,
                targetCountry,
                targetVenue,
                targetPlaceId: lockedTarget.placeId || null,
                targetVenueId: lockedTarget.venueId || null,
                targetSubvenue: lockedTarget.subvenue || null,
                candidateCity: candidate.city,
                candidateCountry: candidate.country,
                candidateVenue: candidate.venue,
                candidatePlaceId: liveCandidatePlaceId,
                candidateSubvenue: candidate.subvenue || null,
                candidateParticipants: liveCandidateParticipants,
                targetParticipants: establishedTargetParticipants,
                strictAutoPromotion: true,
              });
            }
          }

          if (!abortedMergeForHardConflict) {
          const [mergedSourceRow] = await tx
            .select({
              id: schema.sources.id,
              tier: schema.sources.tier,
              sourceType: schema.sources.sourceType,
              url: schema.sources.url,
              archiveUrl: schema.sources.archiveUrl,
            })
            .from(schema.sources)
            .where(eq(schema.sources.id, source.sourceId));
          const mergedFetchRows = await tx
            .select({
              sourceId: schema.sourceFetches.sourceId,
              url: schema.sourceFetches.url,
              requestedUrl: schema.sourceFetches.requestedUrl,
              sha256: schema.sourceFetches.sha256,
              httpStatus: schema.sourceFetches.httpStatus,
              fetchProvenance: schema.sourceFetches.fetchProvenance,
              rawContent: schema.sourceFetches.rawContent,
            })
            .from(schema.sourceFetches)
            .where(eq(schema.sourceFetches.sourceId, source.sourceId));
          // Link source to event (load existingLink BEFORE corroboration so occurrence-changed markers enforce explicit temporal support)
          const [existingLink] = await tx
            .select({
              eventId: schema.eventSources.eventId,
              verificationEligible: schema.eventSources.verificationEligible,
              verificationRejectionReason: schema.eventSources.verificationRejectionReason,
            })
            .from(schema.eventSources)
            .where(
              and(
                eq(schema.eventSources.eventId, targetEventId),
                eq(schema.eventSources.sourceId, source.sourceId)
              )
            );
          const liveMergeCorroborationTarget = {
            title: lockedTarget?.title || candidate.title,
            startDate: lockedTarget?.startDate || candidate.startDate,
            endDate: lockedTarget ? lockedTarget.endDate ?? null : candidate.endDate ?? null,
            temporalPrecision: lockedTarget
              ? lockedTarget.temporalPrecision ?? null
              : candidate.temporalPrecision ?? null,
            localStartTime: lockedTarget?.localStartTime ?? null,
            localEndTime: lockedTarget?.localEndTime ?? null,
            utcStartTime: lockedTarget?.utcStartTime ?? null,
            utcEndTime: lockedTarget?.utcEndTime ?? null,
            utcOffsetSeconds: lockedTarget?.utcOffsetSeconds ?? null,
            venue: targetVenue || candidate.venue,
            subvenue: lockedTarget?.subvenue || candidate.subvenue || null,
            city: targetCity || candidate.city,
            participants:
              establishedTargetParticipants.length > 0
                ? establishedTargetParticipants.map((ep) => ({ name: ep.names[0] || null }))
                : candidate.participants.map((p) => ({ name: p.name })),
          };
          const requireExplicitForLiveMerge =
            existingLink?.verificationRejectionReason === CORPUS_OCCURRENCE_INVALIDATED_REASON;
          const liveHasCorroboratingFetch = mergedFetchRows.some(
            (f) =>
              isQualifyingPrimaryVerificationSource(mergedSourceRow, [f]) &&
              fetchedDocumentCorroboratesCandidate(f, liveMergeCorroborationTarget, source.rawText, {
                requireExplicitTemporalSupport: requireExplicitForLiveMerge,
              })
          );
          const liveLinkEligible =
            describesTargetForLiveMerge &&
            liveHasCorroboratingFetch &&
            !hasDemonstratedFetchConflict &&
            !isHardVerificationRejectionReason(existingLink?.verificationRejectionReason);

          if (!existingLink) {
            await tx.insert(schema.eventSources).values({
              eventId: targetEventId,
              sourceId: source.sourceId,
              isPrimary: false,
              verificationEligible: liveLinkEligible,
              verificationRejectionReason: describesTargetForLiveMerge ? null : "candidate-target-mismatch",
            });
          } else if (liveLinkEligible && !existingLink.verificationEligible) {
            await tx
              .update(schema.eventSources)
              .set({ verificationEligible: true, verificationRejectionReason: null })
              .where(
                and(
                  eq(schema.eventSources.eventId, targetEventId),
                  eq(schema.eventSources.sourceId, source.sourceId)
                )
              );
          } else if (
            !describesTargetForLiveMerge &&
            !existingLink.verificationEligible &&
            existingLink.verificationRejectionReason == null
          ) {
            await tx
              .update(schema.eventSources)
              .set({ verificationRejectionReason: "candidate-target-mismatch" })
              .where(
                and(
                  eq(schema.eventSources.eventId, targetEventId),
                  eq(schema.eventSources.sourceId, source.sourceId)
                )
              );
          }

          // Re-evaluate provisional target events when automatic duplicate merge links qualifying verified fetch evidence
          if (lockedTarget?.verificationStatus === "provisional" && liveLinkEligible) {
            if (liveHasCorroboratingFetch) {
              const promotedConfidence = Math.max(lockedTarget.confidenceScore ?? 0, 0.98);
              const updatePredicates = [
                eq(schema.events.id, targetEventId),
                eq(schema.events.verificationStatus, "provisional"),
                lockedTarget.updatedAt
                  ? eq(schema.events.updatedAt, lockedTarget.updatedAt)
                  : isNull(schema.events.updatedAt),
              ];
              const updatedRows = await tx
                .update(schema.events)
                .set({
                  verificationStatus: "verified",
                  confidenceScore: promotedConfidence,
                  updatedAt: new Date(),
                })
                .where(and(...updatePredicates))
                .returning({ id: schema.events.id });
              if (updatedRows.length > 0) {
                livePromotedTarget = {
                  eventId: targetEventId,
                  confidenceScore: promotedConfidence,
                };
                await recordAuditEventInTransaction(
                  tx,
                  "verified-promoted",
                  "REW-VER-AUTO-PROMOTE",
                  {
                    matchedEventId: targetEventId,
                    sourceId: source.sourceId,
                    previousVerificationStatus: "provisional",
                    verificationStatus: "verified",
                    confidenceScore: promotedConfidence,
                  },
                  targetEventId,
                  candidateId
                );
              }
            }
          }

          // Upsert participants into eventPeople — default confidence strictly "limited" unless verified fetch corroborates merge
          const liveMergeVerified = livePolicy.lane === "auto-publish" && liveLinkEligible;
          const participantConfidence = liveMergeVerified ? "confirmed" : "limited";
          const effectiveParticipantConfidence = describesTargetForLiveMerge ? participantConfidence : "limited";

          for (let i = 0; i < candidate.participants.length; i++) {
            const p = candidate.participants[i];
            const res = liveEntityResolutions[i];
            const stubId = createParticipantStubId(p.name, res?.personId);
            const personId = await resolvePersonEntityInTransaction(tx, {
              personId: stubId,
              rawName: p.name,
              roleLabel: p.role,
              promoteToPublished: livePolicy.lane === "auto-publish",
            });

            const [existingEp] = await tx
              .select({
                id: schema.eventPeople.id,
                notes: schema.eventPeople.notes,
              })
              .from(schema.eventPeople)
              .where(
                and(
                  eq(schema.eventPeople.eventId, targetEventId),
                  eq(schema.eventPeople.personId, personId)
                )
              );

            if (!existingEp) {
              await tx.insert(schema.eventPeople).values({
                id: `ep-${targetEventId}-${i}-${Date.now().toString(36).slice(-4)}`,
                eventId: targetEventId,
                personId,
                involvementType: "attendee",
                roleLabel: p.role || "participant",
                presenceConfidence: effectiveParticipantConfidence,
                roleConfidence: effectiveParticipantConfidence,
                attendanceMode: p.presenceMode || "physical",
                notes: describesTargetForLiveMerge ? null : "merged-candidate-mismatch",
              });
            } else if (describesTargetForLiveMerge && existingEp.notes === "merged-candidate-mismatch") {
              await tx
                .update(schema.eventPeople)
                .set({
                  notes: null,
                  roleLabel: p.role || "participant",
                  attendanceMode: p.presenceMode || "physical",
                  presenceConfidence: participantConfidence,
                  roleConfidence: participantConfidence,
                })
                .where(eq(schema.eventPeople.id, existingEp.id));
            }
          }

          const existingClaims = await tx
            .select({
              id: schema.claims.id,
              subjectId: schema.claims.subjectId,
              statement: schema.claims.statement,
            })
            .from(schema.claims)
            .where(eq(schema.claims.eventId, targetEventId));

          const resolvedMergeClaims = await Promise.all(
            candidate.claims.map(async (clm) => ({
              clm,
              subjectId: await resolveParticipantOrMentionLive(clm.subjectMention),
            }))
          );

          const seenMergeClaimKeys = new Set<string>();
          const newClaimRows: Array<typeof schema.claims.$inferInsert> = [];
          const evidenceRows: Array<typeof schema.claimEvidence.$inferInsert> = [];

          for (const { clm, subjectId } of resolvedMergeClaims) {
            const normStatement = clm.statement.trim().toLowerCase();
            const key = `${subjectId ?? ""}::${normStatement}`;
            if (seenMergeClaimKeys.has(key)) continue;
            seenMergeClaimKeys.add(key);

            const existingClaim = existingClaims.find(
              (ec) =>
                ec.statement.trim().toLowerCase() === normStatement &&
                ec.subjectId === subjectId
            );

            let claimId: string;
            if (existingClaim) {
              claimId = existingClaim.id;
            } else {
              const claimKey = `${targetEventId}::${subjectId ?? ""}::${normStatement}`;
              const claimHash = createHash("sha256").update(claimKey).digest("hex").slice(0, 12);
              claimId = `clm-${targetEventId.replace(/^evt-/, "")}-${claimHash}`;
              newClaimRows.push({
                id: claimId,
                eventId: targetEventId,
                subjectId,
                subjectEntityType: subjectId ? "person" : "event",
                subjectEntityId: subjectId || targetEventId,
                claimType: clm.claimType,
                statement: clm.statement,
                claimedTime: clm.claimedTime || null,
                claimedVenue: clm.claimedVenue || null,
                sourceId: source.sourceId,
                confidence: liveMergeVerified ? "confirmed" : "limited",
                claimStatus: liveMergeVerified ? "ESTABLISHED" : "PROVISIONAL",
                epistemicClass: liveMergeVerified ? "documented fact" : "allegation",
                supportingExcerpt: clm.supportingExcerpt || null,
              });
            }

            evidenceRows.push({
              id: `ev-${claimId}-${source.sourceId}`,
              claimId,
              sourceId: source.sourceId,
              evidenceForm: source.sourceType || "direct-citation",
              evidenceStrength: null,
              directness: null,
              citationLocator: null,
              supportingExcerpt: clm.supportingExcerpt || null,
              contradictsClaim: false,
            });
          }

          livePersistedClaimsAdded = newClaimRows.length;

          if (newClaimRows.length > 0) {
            await tx.insert(schema.claims).values(newClaimRows).onConflictDoNothing();
          }
          if (evidenceRows.length > 0) {
            await tx.insert(schema.claimEvidence).values(evidenceRows).onConflictDoNothing();
          }

          // Insert quotes into schema.quotes on merge
          if (candidate.quotes && candidate.quotes.length > 0) {
            const existingQuotes = await tx
              .select({
                id: schema.quotes.id,
                speakerId: schema.quotes.speakerId,
                quote: schema.quotes.quote,
              })
              .from(schema.quotes)
              .where(eq(schema.quotes.eventId, targetEventId));

            const seenBatchQuoteKeys = new Set<string>();
            for (const q of candidate.quotes) {
              const matchingSpeakerId = await resolveParticipantOrMentionLive(q.speaker);
              const speakerStubId = createParticipantStubId(q.speaker, matchingSpeakerId);
              const speakerId = await resolvePersonEntityInTransaction(tx, {
                personId: speakerStubId,
                rawName: q.speaker,
                promoteToPublished: livePolicy.lane === "auto-publish",
              });

              const normQuoteText = q.quote.trim().toLowerCase();
              const quoteBatchKey = `${speakerId}::${normQuoteText}`;
              if (seenBatchQuoteKeys.has(quoteBatchKey)) {
                continue;
              }
              seenBatchQuoteKeys.add(quoteBatchKey);

              const isDupQuote = existingQuotes.some(
                (eqRow) =>
                  eqRow.speakerId === speakerId &&
                  eqRow.quote.trim().toLowerCase() === normQuoteText
              );

              if (!isDupQuote) {
                const contentKey = `${speakerId}::${q.quote}`.toLowerCase().trim();
                const hash = Array.from(contentKey).reduce((h, c) => ((h * 31 + c.charCodeAt(0)) >>> 0), 0);
                const quoteId = `quo-${targetEventId}-${hash.toString(36)}`;
                await tx.insert(schema.quotes).values({
                  id: quoteId,
                  eventId: targetEventId,
                  speakerId,
                  quote: q.quote,
                  context: q.context || null,
                  language: "en",
                  sourceId: source.sourceId,
                });
              }
            }
          }

          await recordAuditEventInTransaction(
            tx,
            "merged",
            livePolicy.ruleId,
            {
              matchedEventId: targetEventId,
              sourceId: source.sourceId,
              similarity: liveDeduplication.similarity,
              claimsAdded: newClaimRows.length,
            },
            targetEventId,
            candidateId
          );

          syncResult.publishedEventId = targetEventId;
          }
        }
        if (!isLiveDuplicate && (livePolicy.lane === "auto-publish" || livePolicy.lane === "provisional")) {
          const baseSlug = deriveEventSlug(
            candidate.startDate,
            liveResolvedParticipantIds,
            candidate.eventType,
            candidate.city,
            candidate.title
          );
          const targetPlaceId =
            livePlaceResolution.confidence > 0 ? livePlaceResolution.placeId : "plc-unverified-origin";
          const basePlaceSlug = targetPlaceId.replace(/^plc-/, "");
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${'rewind-place:' + basePlaceSlug}))`);

          let effectivePlaceId = targetPlaceId;
          if (livePlaceResolution.confidence <= 0) {
            const existingPlaceholderPlaces = await tx
              .select({ id: schema.places.id, slug: schema.places.slug })
              .from(schema.places)
              .where(
                or(
                  eq(schema.places.id, targetPlaceId),
                  ilike(schema.places.slug, escapeIlikePattern(basePlaceSlug)),
                  ilike(schema.places.slug, `${escapeIlikePattern(basePlaceSlug)}-%`)
                )
              );
            const existingTarget = existingPlaceholderPlaces.find((p) => p.id === targetPlaceId);
            if (!existingTarget) {
              const usedSlugs = new Set(existingPlaceholderPlaces.map((p) => p.slug.toLowerCase()));
              let candidateSlug = basePlaceSlug;
              let suffixIdx = 2;
              while (usedSlugs.has(candidateSlug.toLowerCase())) {
                candidateSlug = `${basePlaceSlug}-${suffixIdx}`;
                suffixIdx++;
              }

              await tx
                .insert(schema.places)
                .values({
                  id: targetPlaceId,
                  slug: candidateSlug,
                  venue: livePlaceResolution.venue,
                  city: livePlaceResolution.city,
                  country: livePlaceResolution.country,
                  latitude: null,
                  longitude: null,
                  placeType: "venue",
                })
                .onConflictDoNothing({ target: schema.places.id });
            }
          } else {
            // 1. Query exact place by venue and city
            const placeConditions = [
              ilike(schema.places.city, escapeIlikePattern(livePlaceResolution.city)),
              ilike(schema.places.venue, escapeIlikePattern(livePlaceResolution.venue)),
            ];
            if (livePlaceResolution.country && livePlaceResolution.country !== "International") {
              placeConditions.push(ilike(schema.places.country, escapeIlikePattern(livePlaceResolution.country)));
            }

            const matchingPlacesByVenueCity = livePlaceResolution.city && livePlaceResolution.venue
              ? await tx
                  .select({ id: schema.places.id, city: schema.places.city, venue: schema.places.venue, country: schema.places.country })
                  .from(schema.places)
                  .where(and(...placeConditions))
              : [];

            const existingDbPlaceCandidate = matchingPlacesByVenueCity.length === 1 ? matchingPlacesByVenueCity[0] : null;
            const existingDbPlace =
              existingDbPlaceCandidate &&
              (existingDbPlaceCandidate.city || "unknown").toLowerCase() === (livePlaceResolution.city || "unknown").toLowerCase() &&
              (existingDbPlaceCandidate.venue || "general").toLowerCase() === (livePlaceResolution.venue || "general").toLowerCase() &&
              (existingDbPlaceCandidate.country || "international").toLowerCase() === (livePlaceResolution.country || "international").toLowerCase()
                ? existingDbPlaceCandidate
                : null;

            if (existingDbPlace) {
              effectivePlaceId = existingDbPlace.id;
            } else {
              // 2. Query all existing places with matching base ID or slug prefix
              const existingPlaces = await tx
                .select({ id: schema.places.id, slug: schema.places.slug, city: schema.places.city, venue: schema.places.venue, country: schema.places.country })
                .from(schema.places)
                .where(
                  or(
                    eq(schema.places.id, livePlaceResolution.placeId),
                    ilike(schema.places.id, `${escapeIlikePattern(livePlaceResolution.placeId)}-%`),
                    eq(schema.places.slug, basePlaceSlug),
                    ilike(schema.places.slug, `${escapeIlikePattern(basePlaceSlug)}-%`)
                  )
                );

              const samePlace = existingPlaces.find(
                (p) =>
                  (p.city || "unknown").toLowerCase() === (livePlaceResolution.city || "unknown").toLowerCase() &&
                  (p.venue || "general").toLowerCase() === (livePlaceResolution.venue || "general").toLowerCase() &&
                  (p.country || "international").toLowerCase() === (livePlaceResolution.country || "international").toLowerCase()
              );

              if (samePlace) {
                effectivePlaceId = samePlace.id;
              } else {
                const usedIds = new Set(existingPlaces.map((p) => p.id));
                const usedSlugs = new Set(existingPlaces.map((p) => p.slug));

                let candidateSlug = basePlaceSlug;
                let candidateId = livePlaceResolution.placeId;
                let suffixIdx = 2;

                while (usedIds.has(candidateId) || usedSlugs.has(candidateSlug)) {
                  candidateSlug = `${basePlaceSlug}-${suffixIdx}`;
                  candidateId = `plc-${candidateSlug}`;
                  suffixIdx++;
                }

                effectivePlaceId = candidateId;

                await tx
                  .insert(schema.places)
                  .values({
                    id: effectivePlaceId,
                    slug: candidateSlug,
                    venue: livePlaceResolution.venue,
                    city: livePlaceResolution.city,
                    country: livePlaceResolution.country,
                    latitude:
                      livePlaceResolution.confidence > 0
                        ? livePlaceResolution.latitude ?? (candidate.latitude !== undefined ? candidate.latitude : null)
                        : null,
                    longitude:
                      livePlaceResolution.confidence > 0
                        ? livePlaceResolution.longitude ?? (candidate.longitude !== undefined ? candidate.longitude : null)
                        : null,
                    placeType: "venue",
                  })
                  .onConflictDoNothing();

                const [persistedPlace] = await tx
                  .select({ id: schema.places.id })
                  .from(schema.places)
                  .where(eq(schema.places.id, effectivePlaceId));

                if (persistedPlace) {
                  effectivePlaceId = persistedPlace.id;
                }
              }
            }
          }

          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${'rewind-slug:' + baseSlug}))`);

          let eventSlug = baseSlug;
          let [existingDbEvent] = await tx
            .select({
              id: schema.events.id,
              title: schema.events.title,
              summary: schema.events.summary,
              startDate: schema.events.startDate,
              endDate: schema.events.endDate,
              temporalPrecision: schema.events.temporalPrecision,
              localStartTime: schema.events.localStartTime,
              localEndTime: schema.events.localEndTime,
              utcStartTime: schema.events.utcStartTime,
              utcEndTime: schema.events.utcEndTime,
              utcOffsetSeconds: schema.events.utcOffsetSeconds,
              eventType: schema.events.eventType,
              placeId: schema.events.placeId,
              venueId: schema.events.venueId,
              subvenue: schema.events.subvenue,
            })
            .from(schema.events)
            .where(eq(schema.events.id, eventSlug));

          let lockedPlaceCity: string | null = null;
          let lockedPlaceCountry: string | null = null;
          let lockedPlaceVenue: string | null = null;
          let lockedTargetParticipants: Array<{ personId: string; names: string[] }> = [];

          if (existingDbEvent) {
            if (existingDbEvent.placeId) {
              const [lockedPlace] = await tx
                .select({
                  city: schema.places.city,
                  country: schema.places.country,
                  venue: schema.places.venue,
                })
                .from(schema.places)
                .where(eq(schema.places.id, existingDbEvent.placeId));
              lockedPlaceCity = lockedPlace?.city || null;
              lockedPlaceCountry = lockedPlace?.country || null;
              lockedPlaceVenue = lockedPlace?.venue || null;
            }
            if (existingDbEvent.venueId && !lockedPlaceVenue) {
              const [lockedVenueRow] = await tx
                .select({ name: schema.venues.name })
                .from(schema.venues)
                .where(eq(schema.venues.id, existingDbEvent.venueId));
              lockedPlaceVenue = lockedVenueRow?.name || null;
            }
            const lockedParticipantRows = await tx
              .select({
                personId: schema.eventPeople.personId,
                notes: schema.eventPeople.notes,
                canonicalName: schema.people.canonicalName,
                displayName: schema.people.displayName,
              })
              .from(schema.eventPeople)
              .leftJoin(schema.people, eq(schema.eventPeople.personId, schema.people.id))
              .where(eq(schema.eventPeople.eventId, existingDbEvent.id));
            lockedTargetParticipants = lockedParticipantRows
              .filter((row) => row.notes !== "merged-candidate-mismatch")
              .map((row) => ({
                personId: row.personId,
                names: [row.displayName, row.canonicalName].filter((n): n is string => Boolean(n)),
              }));
            const liveSlugCandidateParticipants =
              liveDeduplication.resolvedCandidateParticipants ??
              candidate.participants.map((p, idx) => ({
                personId:
                  liveEntityResolutions[idx] && liveEntityResolutions[idx].confidence >= 0.9
                    ? liveEntityResolutions[idx].personId
                    : null,
                name: p.name,
              }));
            const isConfirmedSlugMatch = candidateDescribesTargetEvent({
              candidate: {
                suggestedTitle: candidate.title,
                suggestedDate: candidate.startDate,
                suggestedPlace: `${candidate.venue}, ${candidate.city}, ${candidate.country}`,
              },
              data: candidate as unknown as Record<string, unknown>,
              targetEvent: existingDbEvent,
              targetCity: lockedPlaceCity,
              targetCountry: lockedPlaceCountry,
              targetVenue: lockedPlaceVenue,
              targetPlaceId: existingDbEvent.placeId || null,
              targetVenueId: existingDbEvent.venueId || null,
              targetSubvenue: existingDbEvent.subvenue || null,
              candidateCity: candidate.city,
              candidateCountry: candidate.country,
              candidateVenue: candidate.venue,
              candidatePlaceId: liveCandidatePlaceId,
              candidateSubvenue: candidate.subvenue || null,
              candidateParticipants: liveSlugCandidateParticipants,
              targetParticipants: lockedTargetParticipants,
              strictAutoPromotion: true,
            });
            if (!isConfirmedSlugMatch) {
              lockedPlaceCity = null;
              lockedPlaceCountry = null;
              lockedPlaceVenue = null;
              lockedTargetParticipants = [];
              // Disambiguate slug collision between distinct historical events on the same day
              let collisionIdx = 2;
              while (existingDbEvent) {
                eventSlug = `${baseSlug}-${collisionIdx++}`;
                [existingDbEvent] = await tx
                  .select({
                    id: schema.events.id,
                    title: schema.events.title,
                    summary: schema.events.summary,
                    startDate: schema.events.startDate,
                    endDate: schema.events.endDate,
                    temporalPrecision: schema.events.temporalPrecision,
                    localStartTime: schema.events.localStartTime,
                    localEndTime: schema.events.localEndTime,
                    utcStartTime: schema.events.utcStartTime,
                    utcEndTime: schema.events.utcEndTime,
                    utcOffsetSeconds: schema.events.utcOffsetSeconds,
                    eventType: schema.events.eventType,
                    placeId: schema.events.placeId,
                    venueId: schema.events.venueId,
                    subvenue: schema.events.subvenue,
                  })
                  .from(schema.events)
                  .where(eq(schema.events.id, eventSlug));
              }
            }
          }

          const [newEventSourceRow] = await tx
            .select({
              id: schema.sources.id,
              tier: schema.sources.tier,
              sourceType: schema.sources.sourceType,
              url: schema.sources.url,
              archiveUrl: schema.sources.archiveUrl,
            })
            .from(schema.sources)
            .where(eq(schema.sources.id, source.sourceId));
          const newEventFetchRows = await tx
            .select({
              sourceId: schema.sourceFetches.sourceId,
              url: schema.sourceFetches.url,
              requestedUrl: schema.sourceFetches.requestedUrl,
              sha256: schema.sourceFetches.sha256,
              httpStatus: schema.sourceFetches.httpStatus,
              fetchProvenance: schema.sourceFetches.fetchProvenance,
              rawContent: schema.sourceFetches.rawContent,
            })
            .from(schema.sourceFetches)
            .where(eq(schema.sourceFetches.sourceId, source.sourceId));
          const [existingLink] = existingDbEvent
            ? await tx
                .select({
                  eventId: schema.eventSources.eventId,
                  verificationRejectionReason: schema.eventSources.verificationRejectionReason,
                })
                .from(schema.eventSources)
                .where(
                  and(
                    eq(schema.eventSources.eventId, eventSlug),
                    eq(schema.eventSources.sourceId, source.sourceId)
                  )
                )
            : [undefined];
          const slugLinkHardRejected = isHardVerificationRejectionReason(
            existingLink?.verificationRejectionReason
          );
          const slugLinkRequiresExplicitTemporal =
            existingLink?.verificationRejectionReason === CORPUS_OCCURRENCE_INVALIDATED_REASON;
          const slugMatchedCorroborationTarget = existingDbEvent
            ? {
                title: existingDbEvent.title || candidate.title,
                startDate: existingDbEvent.startDate || candidate.startDate,
                endDate: existingDbEvent.endDate ?? null,
                temporalPrecision: existingDbEvent.temporalPrecision ?? null,
                localStartTime: existingDbEvent.localStartTime ?? null,
                localEndTime: existingDbEvent.localEndTime ?? null,
                utcStartTime: existingDbEvent.utcStartTime ?? null,
                utcEndTime: existingDbEvent.utcEndTime ?? null,
                utcOffsetSeconds: existingDbEvent.utcOffsetSeconds ?? null,
                venue: lockedPlaceVenue || candidate.venue,
                subvenue: existingDbEvent.subvenue || candidate.subvenue || null,
                city: lockedPlaceCity || candidate.city,
                participants:
                  lockedTargetParticipants.length > 0
                    ? lockedTargetParticipants.map((p) => ({ name: p.names[0] || p.personId }))
                    : candidate.participants.map((p) => ({ name: p.name })),
              }
            : candidate;
          const liveHasCorroboratingNewEventFetch =
            !hasDemonstratedFetchConflict &&
            !slugLinkHardRejected &&
            newEventFetchRows.some(
              (f) =>
                isQualifyingPrimaryVerificationSource(newEventSourceRow, [f]) &&
                fetchedDocumentCorroboratesCandidate(
                  f,
                  slugMatchedCorroborationTarget,
                  source.rawText,
                  slugLinkRequiresExplicitTemporal
                    ? { requireExplicitTemporalSupport: true }
                    : undefined
                )
            );
          const liveNewEventVerified =
            livePolicy.lane === "auto-publish" && liveHasCorroboratingNewEventFetch;

          if (!existingDbEvent) {
            await tx.insert(schema.events).values({
              id: eventSlug,
              slug: eventSlug,
              parentId: null,
              eventType: candidate.eventType,
              title: candidate.title,
              summary: candidate.summary,
              description: candidate.description || null,
              startDate: candidate.startDate,
              endDate: candidate.endDate || null,
              temporalPrecision: candidate.temporalPrecision,
              placeId: effectivePlaceId,
              subvenue: candidate.subvenue || null,
              seriesId: null,
              venueId: null,
              addressId: null,
              verificationStatus: liveNewEventVerified ? "verified" : "provisional",
              confidenceScore: liveNewEventVerified ? 0.98 : 0.5,
              publicationStatus: "published",
              publicationLane: livePolicy.lane,
              significanceScore: 85,
            });
          }

          syncResult.publishedEventId = eventSlug;

          // Link source to event (reuse existingLink loaded above)
          if (!existingLink) {
            await tx.insert(schema.eventSources).values({
              eventId: eventSlug,
              sourceId: source.sourceId,
              isPrimary: !existingDbEvent,
              verificationEligible: liveHasCorroboratingNewEventFetch,
            });
          }

          const participantConfidence = liveNewEventVerified ? "confirmed" : "limited";

          for (let i = 0; i < candidate.participants.length; i++) {
            const p = candidate.participants[i];
            const res = liveEntityResolutions[i];
            const stubId = createParticipantStubId(p.name, res?.personId);
            const personId = await resolvePersonEntityInTransaction(tx, {
              personId: stubId,
              rawName: p.name,
              roleLabel: p.role,
              promoteToPublished: livePolicy.lane === "auto-publish",
            });

            const [existingEp] = await tx
              .select({ id: schema.eventPeople.id })
              .from(schema.eventPeople)
              .where(
                and(
                  eq(schema.eventPeople.eventId, eventSlug),
                  eq(schema.eventPeople.personId, personId)
                )
              );

            if (!existingEp) {
              await tx.insert(schema.eventPeople).values({
                id: `ep-${eventSlug}-${i}-${Date.now().toString(36).slice(-4)}`,
                eventId: eventSlug,
                personId,
                involvementType: "attendee",
                roleLabel: p.role || "participant",
                presenceConfidence: participantConfidence,
                roleConfidence: participantConfidence,
                attendanceMode: p.presenceMode || "physical",
              });
            }
          }

          const existingClaims = await tx
            .select({
              subjectId: schema.claims.subjectId,
              statement: schema.claims.statement,
            })
            .from(schema.claims)
            .where(eq(schema.claims.eventId, eventSlug));

          const resolvedPubClaims = await Promise.all(
            candidate.claims.map(async (clm) => ({
              clm,
              subjectId: await resolveParticipantOrMentionLive(clm.subjectMention),
            }))
          );

          const seenPubClaimKeys = new Set<string>();
          const claimsToInsert = resolvedPubClaims.filter(({ clm, subjectId }) => {
            const normStatement = clm.statement.trim().toLowerCase();
            const key = `${subjectId ?? ""}::${normStatement}`;
            if (seenPubClaimKeys.has(key)) return false;
            seenPubClaimKeys.add(key);
            return !existingClaims.some(
              (ec) =>
                ec.statement.trim().toLowerCase() === normStatement &&
                ec.subjectId === subjectId
            );
          });

          livePersistedClaimsAdded = claimsToInsert.length;

          if (claimsToInsert.length > 0) {
            const claimRows = claimsToInsert.map(({ clm, subjectId }) => {
              const contentKey = `${clm.subjectMention ?? ""}::${clm.statement}`.toLowerCase().trim();
              const hash = Array.from(contentKey).reduce((h, c) => ((h * 31 + c.charCodeAt(0)) >>> 0), 0);
              const stableId = `clm-${eventSlug}-${hash.toString(36)}`;
              return {
                claim: {
                  id: stableId,
                  eventId: eventSlug,
                  subjectId,
                  subjectEntityType: subjectId ? "person" : "event",
                  subjectEntityId: subjectId || eventSlug,
                  claimType: clm.claimType,
                  statement: clm.statement,
                  claimedTime: clm.claimedTime || null,
                  claimedVenue: clm.claimedVenue || null,
                  sourceId: source.sourceId,
                  confidence: liveNewEventVerified ? "confirmed" : "limited",
                  claimStatus: liveNewEventVerified ? "ESTABLISHED" : "PROVISIONAL",
                  epistemicClass: liveNewEventVerified ? "documented fact" : "attributed assertion",
                  supportingExcerpt: clm.supportingExcerpt || null,
                },
                evidence: {
                  id: `ev-${stableId}-${source.sourceId}`,
                  claimId: stableId,
                  sourceId: source.sourceId,
                  evidenceForm: source.sourceType || "direct-citation",
                  evidenceStrength: null,
                  directness: null,
                  citationLocator: null,
                  supportingExcerpt: clm.supportingExcerpt || null,
                  contradictsClaim: false,
                },
              };
            });

            await tx.insert(schema.claims).values(claimRows.map((r) => r.claim)).onConflictDoNothing();
            await tx.insert(schema.claimEvidence).values(claimRows.map((r) => r.evidence)).onConflictDoNothing();
          }

          // Insert quotes into schema.quotes
          if (candidate.quotes && candidate.quotes.length > 0) {
            const existingQuotes = await tx
              .select({
                id: schema.quotes.id,
                speakerId: schema.quotes.speakerId,
                quote: schema.quotes.quote,
              })
              .from(schema.quotes)
              .where(eq(schema.quotes.eventId, eventSlug));

            const seenBatchQuoteKeys = new Set<string>();
            for (const q of candidate.quotes) {
              const matchingSpeakerId = await resolveParticipantOrMentionLive(q.speaker);
              const speakerStubId = createParticipantStubId(q.speaker, matchingSpeakerId);
              const speakerId = await resolvePersonEntityInTransaction(tx, {
                personId: speakerStubId,
                rawName: q.speaker,
                promoteToPublished: livePolicy.lane === "auto-publish",
              });

              const normQuoteText = q.quote.trim().toLowerCase();
              const quoteBatchKey = `${speakerId}::${normQuoteText}`;
              if (seenBatchQuoteKeys.has(quoteBatchKey)) {
                continue;
              }
              seenBatchQuoteKeys.add(quoteBatchKey);

              const isDupQuote = existingQuotes.some(
                (eqRow) =>
                  eqRow.speakerId === speakerId &&
                  eqRow.quote.trim().toLowerCase() === normQuoteText
              );

              if (!isDupQuote) {
                const contentKey = `${speakerId}::${q.quote}`.toLowerCase().trim();
                const hash = Array.from(contentKey).reduce((h, c) => ((h * 31 + c.charCodeAt(0)) >>> 0), 0);
                const quoteId = `quo-${eventSlug}-${hash.toString(36)}`;
                await tx.insert(schema.quotes).values({
                  id: quoteId,
                  eventId: eventSlug,
                  speakerId,
                  quote: q.quote,
                  context: q.context || null,
                  language: "en",
                  sourceId: source.sourceId,
                });
              }
            }
          }

          // Transactional audit log for auto-published event
          await recordAuditEventInTransaction(
            tx,
            "auto-published",
            livePolicy.ruleId,
            {
              eventId: eventSlug,
              sourceId: source.sourceId,
              sourceTier: finalLiveSourceTier,
              lane: livePolicy.lane,
            },
            eventSlug,
            candidateId
          );
        }
      }
      if (livePolicy.lane !== "auto-publish" && livePolicy.lane !== "provisional") {
        const rawPayload = JSON.stringify({ ...candidate, sourceId: source.sourceId });
        const [existingCand] = await tx
          .select({ id: schema.candidateEvents.id })
          .from(schema.candidateEvents)
          .where(
            and(
              eq(schema.candidateEvents.fingerprint, liveFingerprint),
              eq(schema.candidateEvents.status, "pending")
            )
          );

        if (existingCand) {
          syncResult.candidateId = existingCand.id;
          candidateId = existingCand.id;
        } else {
          await tx.insert(schema.candidateEvents).values({
            id: candidateId,
            fingerprint: liveFingerprint,
            rawExtraction: rawPayload,
            suggestedTitle: candidate.title,
            suggestedDate: candidate.startDate,
            suggestedPlace: `${candidate.venue}, ${candidate.city}, ${candidate.country}`,
            suggestedParticipants: JSON.stringify(candidate.participants),
            primarySourceTier: finalLiveSourceTier,
            assignedLane: livePolicy.lane,
            duplicateMatchId: liveDeduplication.matchedEventId || null,
            duplicateSimilarity: liveDeduplication.similarity,
            status: "pending",
            rejectionReason: null,
          });
        }

        // Transactional audit log for queued candidate
        await recordAuditEventInTransaction(
          tx,
          "queued-for-review",
          livePolicy.ruleId,
          {
            candidateId,
            sourceId: source.sourceId,
            reason: livePolicy.reason,
          },
          undefined,
          candidateId
        );
      }
    });

    // Synchronize in-memory store ONLY after the database transaction commits
    if (committedRetryLocator && existingSource && !normalizeHttpLocator(existingSource.url)) {
      existingSource.url = committedRetryLocator;
    }
    if (liveMergeAbortedForConflict) {
      liveDeduplication.isDuplicate = false;
      liveDeduplication.matchedEventId = undefined;
      syncResult.deduplication = liveDeduplication;
    }
    if (livePromotedTarget) {
      const promotedTarget = livePromotedTarget as { eventId: string; confidenceScore: number };
      const memTarget = store.events.find((e) => e.id === promotedTarget.eventId);
      if (memTarget && memTarget.verificationStatus === "provisional") {
        memTarget.verificationStatus = "verified";
        memTarget.confidenceScore = promotedTarget.confidenceScore;
        memTarget.updatedAt = new Date();
      }
      recordAuditEventStoreOnly(
        "verified-promoted",
        "REW-VER-AUTO-PROMOTE",
        {
          matchedEventId: promotedTarget.eventId,
          sourceId: source.sourceId,
          previousVerificationStatus: "provisional",
          verificationStatus: "verified",
          confidenceScore: promotedTarget.confidenceScore,
        },
        promotedTarget.eventId,
        candidateId
      );
    }

    // Authoritative In-Memory Audit Logging for store synchronization
    if (livePolicy.lane === "auto-publish" || livePolicy.lane === "provisional") {
      if (liveDeduplication.isDuplicate && liveDeduplication.matchedEventId) {
        recordAuditEventStoreOnly(
          "merged",
          livePolicy.ruleId,
          {
            matchedEventId: liveDeduplication.matchedEventId,
            sourceId: source.sourceId,
            similarity: liveDeduplication.similarity,
            claimsAdded: livePersistedClaimsAdded,
          },
          liveDeduplication.matchedEventId,
          candidateId
        );
      } else {
        const publishedId = syncResult.publishedEventId!;
        recordAuditEventStoreOnly(
          "auto-published",
          livePolicy.ruleId,
          {
            eventId: publishedId,
            sourceId: source.sourceId,
            sourceTier: finalLiveSourceTier,
            lane: livePolicy.lane,
          },
          publishedId,
          candidateId
        );
      }
    } else {
      recordAuditEventStoreOnly(
        "queued-for-review",
        livePolicy.ruleId,
        {
          candidateId,
          sourceId: source.sourceId,
          reason: livePolicy.reason,
        },
        undefined,
        candidateId
      );
    }

    return syncResult;
  })();

  asyncPromise.catch(() => {});

  return Object.assign(asyncPromise, syncResult);
}
