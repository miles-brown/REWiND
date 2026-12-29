import crypto from "node:crypto";
import { getRelationalStore, getDb } from "@/lib/db/client";
import * as schema from "@/db/schema";
import { eq, asc, desc, count, or, and, ilike, inArray, isNull, sql } from "drizzle-orm";
import { recordAuditEvent, recordAuditEventInTransaction, recordAuditEventStoreOnly } from "@/lib/ingestion/audit";
import { resolveEntity, resolveEntityAsync, createParticipantStubId, resolvePersonEntityInTransaction } from "@/lib/ingestion/resolve";
import { deriveEventSlug } from "@/lib/ingestion/pipeline";
import {
  candidateDescribesTargetEvent,
  CORPUS_OCCURRENCE_INVALIDATED_REASON,
  fetchedDocumentCorroboratesCandidate,
  isHardVerificationRejectionReason,
  isQualifyingPrimaryVerificationSource,
  normalizeHttpLocator,
  QUALIFYING_PRIMARY_SOURCE_TYPES,
  type SourceFetchVerificationRecord,
} from "@/lib/ingestion/source-verification";
export {
  candidateDescribesTargetEvent,
  isQualifyingPrimaryVerificationSource,
  type SourceFetchVerificationRecord,
};

function deriveProvisionalVerificationReason(source?: {
  tier?: string | null;
  sourceType?: string | null;
  url?: string | null;
  archiveUrl?: string | null;
} | null): "missing-verified-fetch" | "non-qualifying-source" {
  if (!source) return "non-qualifying-source";
  const tier = (source.tier || "").trim().toLowerCase();
  const sourceType = (source.sourceType || "").trim().toLowerCase();
  const hasHttpLocator = Boolean(normalizeHttpLocator(source.url) || normalizeHttpLocator(source.archiveUrl));
  return tier === "tier-a" && QUALIFYING_PRIMARY_SOURCE_TYPES.has(sourceType) && hasHttpLocator
    ? "missing-verified-fetch"
    : "non-qualifying-source";
}

export interface EvidenceStats {
  publishedEventsCount: number;
  verifiedClaimsCount: number;
  primarySourcesCount: number;
  pendingReviewCount: number;
  autoPublishedCount: number;
  duplicateCandidatesCount?: number;
  totalCandidatesCount?: number;
}

interface CandidateClaimInput {
  subjectMention?: string;
  claimType?: string;
  statement?: string;
  claimedTime?: string;
  claimedVenue?: string;
  supportingExcerpt?: string;
  confidence?: string;
  claimStatus?: string;
  epistemicClass?: string;
  contradictsClaimId?: string;
  contestationNotes?: string;
}

function escapeIlikePattern(str: string): string {
  return str.replace(/[\\%_]/g, "\\$&");
}

export async function getEvidentiaryStats(): Promise<EvidenceStats> {
  const db = getDb();
  if (db) {
    try {
      const [published] = await db.select({ val: count() }).from(schema.events).where(eq(schema.events.publicationStatus, "published"));
      const [autoPublished] = await db.select({ val: count() }).from(schema.events).where(eq(schema.events.publicationLane, "auto-publish"));
      const [claims] = await db
        .select({ val: count() })
        .from(schema.claims)
        .where(or(eq(schema.claims.confidence, "confirmed"), eq(schema.claims.claimStatus, "ESTABLISHED")));
      const [sources] = await db
        .select({ val: count() })
        .from(schema.sources)
        .where(or(eq(schema.sources.tier, "tier-a"), eq(schema.sources.tier, "tier-b")));
      const [pending] = await db.select({ val: count() }).from(schema.candidateEvents).where(eq(schema.candidateEvents.status, "pending"));
      const [duplicates] = await db
        .select({ val: count() })
        .from(schema.candidateEvents)
        .where(and(eq(schema.candidateEvents.status, "pending"), sql`${schema.candidateEvents.duplicateSimilarity} >= 0.75`));
      const [totalCandidates] = await db.select({ val: count() }).from(schema.candidateEvents);

      return {
        publishedEventsCount: Number(published?.val ?? 0),
        verifiedClaimsCount: Number(claims?.val ?? 0),
        primarySourcesCount: Number(sources?.val ?? 0),
        pendingReviewCount: Number(pending?.val ?? 0),
        autoPublishedCount: Number(autoPublished?.val ?? 0),
        duplicateCandidatesCount: Number(duplicates?.val ?? 0),
        totalCandidatesCount: Number(totalCandidates?.val ?? 0),
      };
    } catch (err) {
      if (process.env.NODE_ENV === "production") {
        throw new Error(`Failed to query evidentiary stats from database: ${err instanceof Error ? err.message : String(err)}`);
      }
      console.warn("Failed to query live evidentiary stats, falling back to store:", err);
    }
  }

  const store = getRelationalStore();
  const published = store.events.filter((e) => e.publicationStatus === "published");
  const autoPublished = store.events.filter((e) => e.publicationLane === "auto-publish");
  const primarySources = store.sources.filter((s) => s.tier === "tier-a" || s.tier === "tier-b");
  const pending = store.candidateEvents.filter((c) => c.status === "pending");
  const verifiedClaims = store.claims.filter((c) => c.confidence === "confirmed" || c.claimStatus === "ESTABLISHED");
  const duplicates = store.candidateEvents.filter((c) => c.status === "pending" && (c.duplicateSimilarity ?? 0) >= 0.75);

  return {
    publishedEventsCount: published.length,
    verifiedClaimsCount: verifiedClaims.length,
    primarySourcesCount: primarySources.length,
    pendingReviewCount: pending.length,
    autoPublishedCount: autoPublished.length,
    duplicateCandidatesCount: duplicates.length,
    totalCandidatesCount: store.candidateEvents.length,
  };
}

export async function getProvisionalPublishedEvents(options?: {
  page?: number;
  pageSize?: number;
  query?: string;
}): Promise<{
  items: Array<{
    id: string;
    slug: string;
    title: string;
    startDate: string;
    verificationStatus: string;
    publicationLane: string;
    updatedAt: string | Date;
  }>;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}> {
  const db = getDb();
  const store = getRelationalStore();
  const pageSize = Math.max(1, Math.min(200, Math.floor(options?.pageSize ?? 50)));
  const page = Math.max(1, Math.floor(options?.page ?? 1));
  const rawQuery = (options?.query || "").trim();

  if (db) {
    try {
      const escapedQuery = rawQuery.replace(/[%_\\]/g, "\\$&");
      const whereClause = rawQuery
        ? and(
            eq(schema.events.publicationStatus, "published"),
            eq(schema.events.verificationStatus, "provisional"),
            or(
              ilike(schema.events.id, `%${escapedQuery}%`),
              ilike(schema.events.slug, `%${escapedQuery}%`),
              ilike(schema.events.title, `%${escapedQuery}%`)
            )
          )
        : and(
            eq(schema.events.publicationStatus, "published"),
            eq(schema.events.verificationStatus, "provisional")
          );

      const [totalRow] = await db
        .select({ total: count() })
        .from(schema.events)
        .where(whereClause);
      const totalCount = Number(totalRow?.total ?? 0);
      const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
      const effectivePage = Math.min(page, totalPages);
      const effectiveOffset = (effectivePage - 1) * pageSize;

      const rows = await db
        .select({
          id: schema.events.id,
          slug: schema.events.slug,
          title: schema.events.title,
          startDate: schema.events.startDate,
          verificationStatus: schema.events.verificationStatus,
          publicationLane: schema.events.publicationLane,
          updatedAt: schema.events.updatedAt,
        })
        .from(schema.events)
        .where(whereClause)
        .orderBy(desc(schema.events.updatedAt), asc(schema.events.id))
        .limit(pageSize)
        .offset(effectiveOffset);

      return {
        items: rows,
        totalCount,
        page: effectivePage,
        pageSize,
        totalPages,
      };
    } catch (err) {
      if (process.env.NODE_ENV === "production") {
        throw new Error(`Failed to query provisional events from database: ${err instanceof Error ? err.message : String(err)}`);
      }
      console.warn("Failed to query provisional events, falling back to store:", err);
    }
  }

  const lowerQ = rawQuery.toLowerCase();
  const filtered = store.events
    .filter((e) => {
      if (e.publicationStatus !== "published" || e.verificationStatus !== "provisional") return false;
      if (!lowerQ) return true;
      return (
        e.id.toLowerCase().includes(lowerQ) ||
        e.slug.toLowerCase().includes(lowerQ) ||
        e.title.toLowerCase().includes(lowerQ)
      );
    })
    .sort((a, b) => {
      const diff = new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    });
  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const effectivePage = Math.min(page, totalPages);
  const effectiveOffset = (effectivePage - 1) * pageSize;
  return {
    items: filtered.slice(effectiveOffset, effectiveOffset + pageSize).map((e) => ({
      id: e.id,
      slug: e.slug,
      title: e.title,
      startDate: e.startDate,
      verificationStatus: e.verificationStatus,
      publicationLane: e.publicationLane,
      updatedAt: e.updatedAt,
    })),
    totalCount,
    page: effectivePage,
    pageSize,
    totalPages,
  };
}

export async function getCandidateQueue() {
  const db = getDb();
  const store = getRelationalStore();

  if (db) {
    try {
      const rows = await db
        .select()
        .from(schema.candidateEvents)
        .orderBy(desc(schema.candidateEvents.createdAt));
      return rows;
    } catch (err) {
      if (process.env.NODE_ENV === "production") {
        throw new Error(`Failed to query review queue from database: ${err instanceof Error ? err.message : String(err)}`);
      }
      console.warn("Failed to query live candidate queue, falling back to store:", err);
    }
  }

  return store.candidateEvents;
}

async function resolveCandidateRecord(
  candidateId: string,
  store: ReturnType<typeof getRelationalStore>,
  db: ReturnType<typeof getDb>
) {
  if (db) {
    try {
      const [dbCandidate] = await db
        .select()
        .from(schema.candidateEvents)
        .where(eq(schema.candidateEvents.id, candidateId));
      if (dbCandidate) return dbCandidate;
    } catch (e) {
      console.warn("Error querying candidate from live db:", e);
    }
  }
  return store.candidateEvents.find((c) => c.id === candidateId);
}

/**
 * Wraps an async database execution promise with initial synchronous fallback properties.
 *
 * CAUTION / ARCHITECTURAL CONTRACT:
 * The immediate synchronous properties (e.g. `result.success`) reflect initial memory store
 * fallback state. Callers awaiting the returned Promise receive the authoritative database result once the
 * async database transaction completes. Synchronous property inspection should be treated as transient
 * state while background persistence completes.
 */
function asAsyncResult<T extends Record<string, unknown>>(promise: Promise<T>, syncFallback: T): Promise<T> & T {
  return Object.assign(promise, syncFallback);
}

export function approveCandidate(candidateId: string, editorName = "Senior Historical Editor") {
  const store = getRelationalStore();
  const db = getDb();

  const syncCandidate = store.candidateEvents.find((c) => c.id === candidateId);
  const syncData = syncCandidate
    ? typeof syncCandidate.rawExtraction === "string"
      ? JSON.parse(syncCandidate.rawExtraction)
      : syncCandidate.rawExtraction
    : null;
  const syncSourceId = syncData?.sourceId;

  const syncFallback:
    | { success: false; error: string }
    | {
        success: true;
        eventId: string;
        eventSlug: string;
        verificationStatus: "verified" | "provisional";
        verificationReason?: "missing-verified-fetch" | "non-qualifying-source";
        confidenceScore: number;
      } = !syncCandidate
    ? { success: false, error: "Candidate not found" }
    : syncCandidate.status !== "pending"
    ? { success: false, error: `Candidate is already ${syncCandidate.status} and cannot be approved again` }
    : !syncSourceId || syncSourceId === "src-editorial-approval"
    ? {
        success: false,
        error: "Forensic Rigor Contract: Candidate approval requires a valid verifiable primary or secondary sourceId referencing an archival record (AGENTS.md contract)",
      }
    : {
        success: true,
        eventId: `evt-${syncCandidate.suggestedDate.slice(0, 10)}-cand-sync`,
        eventSlug: `evt-${syncCandidate.suggestedDate.slice(0, 10)}-cand-sync`,
        verificationStatus: "provisional",
        confidenceScore: 0.7,
      };

  const executionPromise = (async () => {
    const candidate = await resolveCandidateRecord(candidateId, store, db);
    if (!candidate) return { success: false, error: "Candidate not found" };

    if (candidate.status !== "pending") {
      return {
        success: false,
        error: `Candidate is already ${candidate.status} and cannot be approved again`,
      };
    }

    const data = typeof candidate.rawExtraction === "string" ? JSON.parse(candidate.rawExtraction) : candidate.rawExtraction;
    const sourceId = data?.sourceId;
    if (!sourceId || sourceId === "src-editorial-approval") {
      return {
        success: false,
        error: "Forensic Rigor Contract: Candidate approval requires a valid verifiable primary or secondary sourceId referencing an archival record (AGENTS.md contract)",
      };
    }

    const extractedVenue = (data?.venue || "").trim() || (candidate.suggestedPlace ? candidate.suggestedPlace.split(",")[0]?.trim() : "") || "Unspecified Location";
    const extractedCity = (data?.city || "").trim() || (candidate.suggestedPlace ? (candidate.suggestedPlace.split(",")[1]?.trim() || candidate.suggestedPlace) : "") || "Unknown City";
    const extractedCountry = (data?.country || "").trim() || (candidate.suggestedPlace ? (candidate.suggestedPlace.split(",")[2]?.trim() || "International") : "") || "International";
    const extractedLat = typeof data?.latitude === "number" && !isNaN(data.latitude) ? data.latitude : null;
    const extractedLng = typeof data?.longitude === "number" && !isNaN(data.longitude) ? data.longitude : null;

    const baseSlug = deriveEventSlug(
      candidate.suggestedDate,
      (Array.isArray(data?.participants) ? data.participants : []).map((p: { name: string }) => resolveEntity(p.name).personId || createParticipantStubId(p.name)),
      data?.eventType || "historical-action",
      extractedCity,
      candidate.suggestedTitle
    );
    let eventSlug = baseSlug;
    const citySlug = (extractedCity || "unknown").toLowerCase().replace(/[^\w]/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "").slice(0, 16) || "unknown";
    const venueSlug = (extractedVenue || "general").toLowerCase().replace(/[^\w]/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "").slice(0, 20) || "general";
    const placeId = `plc-${citySlug}-${venueSlug}`;

    const newClaims: Array<
      typeof schema.claims.$inferInsert & { subjectMention?: string }
    > = [];
    if (Array.isArray(data.claims)) {
      data.claims.forEach(
        (
          clm: CandidateClaimInput & { confidence?: string },
          idx: number
        ) => {
          const resolvedSubject = clm.subjectMention ? resolveEntity(clm.subjectMention) : null;
          const conf = clm.confidence && ["confirmed", "strong", "moderate", "limited", "disputed"].includes(clm.confidence)
            ? clm.confidence
            : "limited";
          newClaims.push({
            id: `clm-${baseSlug}-appr-${Date.now()}-${idx}`,
            eventId: baseSlug,
            subjectId: resolvedSubject?.personId || null,
            claimType: clm.claimType || "presence",
            statement: clm.statement || `${candidate.suggestedTitle} verified by editorial review`,
            claimedTime: clm.claimedTime || candidate.suggestedDate,
            claimedVenue: clm.claimedVenue || candidate.suggestedPlace || null,
            sourceId,
            confidence: conf,
            supportingExcerpt: clm.supportingExcerpt || data.summary || null,
            contradictsClaimId: clm.contradictsClaimId || null,
            contestationNotes: clm.contestationNotes || null,
            subjectMention: clm.subjectMention,
          });
        }
      );
    }

    const eventPeopleRows: Array<typeof schema.eventPeople.$inferInsert & { rawName?: string }> = [];
    if (Array.isArray(data.participants)) {
      data.participants.forEach((p: { name: string; role?: string; involvementType?: string; presenceMode?: string; presenceConfidence?: string; roleConfidence?: string }, idx: number) => {
        const resolved = resolveEntity(p.name);
        const personId = createParticipantStubId(p.name, resolved.personId);
        const presenceConf = p.presenceConfidence && ["confirmed", "strong", "moderate", "limited", "disputed"].includes(p.presenceConfidence)
          ? p.presenceConfidence
          : "limited";
        const roleConf = p.roleConfidence && ["confirmed", "strong", "moderate", "limited", "disputed"].includes(p.roleConfidence)
          ? p.roleConfidence
          : "limited";
        eventPeopleRows.push({
          id: `ep-${baseSlug}-${idx}-${Date.now().toString(36).slice(-4)}`,
          eventId: baseSlug,
          personId,
          involvementType: p.involvementType || "attendee",
          roleLabel: p.role || "participant",
          presenceConfidence: presenceConf,
          roleConfidence: roleConf,
          attendanceMode: p.presenceMode || "physical",
          rawName: p.name,
        });
      });
    }

    let resolvedPlaceId = placeId;
    const persistedClaimIds = new Set<string>();
    const resolvedParticipantMap = new Map<string, string>();
    let finalVerificationStatus: "verified" | "provisional" = "provisional";
    let finalVerificationReason: "missing-verified-fetch" | "non-qualifying-source" | undefined;
    let finalConfidenceScore = 0.7;

    if (db) {
      try {
        await db.transaction(async (tx) => {
          // 1. Claim pending candidate atomically (Codex Issue 5)
          const updateResult = await tx
            .update(schema.candidateEvents)
            .set({ status: "approved" })
            .where(
              and(
                eq(schema.candidateEvents.id, candidateId),
                eq(schema.candidateEvents.status, "pending")
              )
            )
            .returning({ id: schema.candidateEvents.id });

          if (updateResult.length === 0) {
            throw new Error("Candidate was already reviewed or claimed by another editor");
          }

          // 1b. Determine deterministic collision-safe event slug under transaction
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${'rewind-slug:' + baseSlug}))`);

          const existingSlugs = new Set<string>();
          const matchingEvents = await tx
            .select({ id: schema.events.id })
            .from(schema.events)
            .where(or(eq(schema.events.id, baseSlug), ilike(schema.events.id, `${escapeIlikePattern(baseSlug)}-%`)));
          matchingEvents.forEach((e) => existingSlugs.add(e.id));
          store.events.forEach((e) => existingSlugs.add(e.id));

          let collisionIdx = 2;
          while (existingSlugs.has(eventSlug)) {
            eventSlug = `${baseSlug}-${collisionIdx++}`;
          }

          newClaims.forEach((c, idx) => {
            c.id = `clm-${eventSlug}-appr-${Date.now()}-${idx}`;
            c.eventId = eventSlug;
          });
          eventPeopleRows.forEach((ep, idx) => {
            ep.id = `ep-${eventSlug}-${idx}-${Date.now().toString(36).slice(-4)}`;
            ep.eventId = eventSlug;
          });

          // 2. Ensure source exists in schema.sources before linking
          if (sourceId) {
            const [existingSrc] = await tx
              .select({ id: schema.sources.id })
              .from(schema.sources)
              .where(eq(schema.sources.id, sourceId));
            if (!existingSrc) {
              throw new Error(`Archival source "${sourceId}" does not exist in schema.sources.`);
            }
          }

          // 3. Resolve or insert canonical place
          const basePlaceSlug = placeId.replace(/^plc-/, "");
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${'rewind-place:' + basePlaceSlug}))`);

          const placeConditions = [
            ilike(schema.places.city, escapeIlikePattern(extractedCity)),
            ilike(schema.places.venue, escapeIlikePattern(extractedVenue)),
          ];
          if (extractedCountry && extractedCountry !== "International") {
            placeConditions.push(ilike(schema.places.country, escapeIlikePattern(extractedCountry)));
          }

          const matchingPlacesByVenueCity = extractedCity && extractedVenue
            ? await tx
                .select({ id: schema.places.id, city: schema.places.city, venue: schema.places.venue, country: schema.places.country })
                .from(schema.places)
                .where(and(...placeConditions))
            : [];

          const existingDbPlaceCandidate = matchingPlacesByVenueCity.length === 1 ? matchingPlacesByVenueCity[0] : null;
          const existingDbPlace =
            existingDbPlaceCandidate &&
            (existingDbPlaceCandidate.city || "unknown").toLowerCase() === (extractedCity || "unknown").toLowerCase() &&
            (existingDbPlaceCandidate.venue || "general").toLowerCase() === (extractedVenue || "general").toLowerCase() &&
            (existingDbPlaceCandidate.country || "international").toLowerCase() === (extractedCountry || "international").toLowerCase()
              ? existingDbPlaceCandidate
              : null;

          if (existingDbPlace) {
            resolvedPlaceId = existingDbPlace.id;
          } else {
            const existingPlaces = await tx
              .select({ id: schema.places.id, slug: schema.places.slug, city: schema.places.city, venue: schema.places.venue, country: schema.places.country })
              .from(schema.places)
              .where(
                or(
                  eq(schema.places.id, placeId),
                  ilike(schema.places.id, `${escapeIlikePattern(placeId)}-%`),
                  eq(schema.places.slug, basePlaceSlug),
                  ilike(schema.places.slug, `${escapeIlikePattern(basePlaceSlug)}-%`)
                )
              );

            const samePlace = existingPlaces.find(
              (p) =>
                (p.city || "unknown").toLowerCase() === (extractedCity || "unknown").toLowerCase() &&
                (p.venue || "general").toLowerCase() === (extractedVenue || "general").toLowerCase() &&
                (p.country || "international").toLowerCase() === (extractedCountry || "international").toLowerCase()
            );

            if (samePlace) {
              resolvedPlaceId = samePlace.id;
            } else {
              const usedIds = new Set(existingPlaces.map((p) => p.id));
              const usedSlugs = new Set(existingPlaces.map((p) => p.slug));

              let candidateSlug = basePlaceSlug;
              let candidateId = placeId;
              let suffixIdx = 2;

              while (usedIds.has(candidateId) || usedSlugs.has(candidateSlug)) {
                candidateSlug = `${basePlaceSlug}-${suffixIdx}`;
                candidateId = `plc-${candidateSlug}`;
                suffixIdx++;
              }

              resolvedPlaceId = candidateId;

              await tx
                .insert(schema.places)
                .values({
                  id: resolvedPlaceId,
                  slug: candidateSlug,
                  venue: extractedVenue,
                  city: extractedCity,
                  country: extractedCountry,
                  latitude: extractedLat,
                  longitude: extractedLng,
                  placeType: "venue",
                })
                .onConflictDoNothing();

              const [persistedPlace] = await tx
                .select({ id: schema.places.id })
                .from(schema.places)
                .where(eq(schema.places.id, resolvedPlaceId));

              if (persistedPlace) {
                resolvedPlaceId = persistedPlace.id;
              }
            }
          }

          // 4. Derive verification status strictly from qualifying Tier-A primary source and verified locator fetch evidence
          const [sourceRow] = await tx
            .select({
              id: schema.sources.id,
              tier: schema.sources.tier,
              sourceType: schema.sources.sourceType,
              url: schema.sources.url,
              archiveUrl: schema.sources.archiveUrl,
            })
            .from(schema.sources)
            .where(eq(schema.sources.id, sourceId));
          const sourceFetchRows = await tx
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
            .where(eq(schema.sourceFetches.sourceId, sourceId));
          const memFallbackSource = store.sources.find((s) => s.id === sourceId);
          const resolvedSourceMeta = sourceRow || memFallbackSource;
          const approvalCorroborationTarget = {
            title: candidate.suggestedTitle,
            startDate: candidate.suggestedDate,
            endDate: typeof data?.endDate === "string" ? data.endDate : null,
            temporalPrecision: typeof data?.temporalPrecision === "string" ? data.temporalPrecision : null,
            localStartTime: typeof data?.localStartTime === "string" ? data.localStartTime : null,
            localEndTime: typeof data?.localEndTime === "string" ? data.localEndTime : null,
            utcStartTime: typeof data?.utcStartTime === "string" ? data.utcStartTime : null,
            utcEndTime: typeof data?.utcEndTime === "string" ? data.utcEndTime : null,
            utcOffsetSeconds: typeof data?.utcOffsetSeconds === "number" ? data.utcOffsetSeconds : null,
            venue: extractedVenue,
            subvenue: typeof data?.subvenue === "string" ? data.subvenue : null,
            city: extractedCity,
            participants: Array.isArray(data?.participants)
              ? (data.participants as Array<{ name?: string }>)
              : [],
          };
          const approvalRawExcerpt = typeof data?.rawText === "string" ? data.rawText : null;
          const isVerifiedTier = sourceFetchRows.some(
            (f) =>
              isQualifyingPrimaryVerificationSource(resolvedSourceMeta, [f]) &&
              fetchedDocumentCorroboratesCandidate(f, approvalCorroborationTarget, approvalRawExcerpt)
          );
          const derivedVerificationStatus = isVerifiedTier ? "verified" : "provisional";
          const derivedConfidenceScore = isVerifiedTier
            ? 0.98
            : resolvedSourceMeta?.tier === "tier-a" || resolvedSourceMeta?.tier === "tier-b"
              ? 0.85
              : 0.7;
          finalVerificationStatus = derivedVerificationStatus;
          finalVerificationReason = isVerifiedTier ? undefined : deriveProvisionalVerificationReason(resolvedSourceMeta);
          finalConfidenceScore = derivedConfidenceScore;

          // 4b. Insert published event
          await tx.insert(schema.events).values({
            id: eventSlug,
            slug: eventSlug,
            parentId: null,
            eventType: data.eventType || "historical-action",
            title: candidate.suggestedTitle,
            summary: data.summary || candidate.suggestedTitle,
            description: data.description || null,
            startDate: candidate.suggestedDate,
            endDate: data.endDate || null,
            temporalPrecision: data.temporalPrecision || "exact-day",
            placeId: resolvedPlaceId,
            subvenue: data?.subvenue || null,
            seriesId: null,
            venueId: null,
            addressId: null,
            verificationStatus: derivedVerificationStatus,
            confidenceScore: derivedConfidenceScore,
            publicationStatus: "published",
            publicationLane: "human-review",
            significanceScore: 80,
          });

          // 5. Insert evidence link before commit; eligible only when verified status was established
          await tx.insert(schema.eventSources).values({
            eventId: eventSlug,
            sourceId,
            isPrimary: true,
            verificationEligible: derivedVerificationStatus === "verified",
          });

          // 6. Persist approved candidate participants (Codex & Gemini: resolve person canonically and promote to published)
          if (eventPeopleRows.length > 0) {
            for (const ep of eventPeopleRows) {
              const canonicalPersonId = await resolvePersonEntityInTransaction(tx, {
                personId: ep.personId,
                rawName: ep.rawName || ep.personId.replace(/^p-/, ""),
                roleLabel: ep.roleLabel,
                promoteToPublished: true,
              });
              ep.personId = canonicalPersonId;
              if (ep.rawName) {
                resolvedParticipantMap.set(ep.rawName.toLowerCase().trim(), canonicalPersonId);
              }
              resolvedParticipantMap.set(ep.personId.toLowerCase().trim(), canonicalPersonId);
              const epRow = { ...ep };
              delete epRow.rawName;
              await tx.insert(schema.eventPeople).values(epRow);
            }
          }

          // 7. Insert claims with live database subject resolution (batched mention resolution)
          // 7. Insert claims with live database subject resolution (batched mention resolution)
          if (newClaims.length > 0) {
            // Deduplicate within newClaims batch by statement + claimedTime + subjectMention
            const seenClaims = new Set<string>();
            const dedupedNewClaims: typeof newClaims = [];
            for (const clm of newClaims) {
              const key = `${clm.statement.trim().toLowerCase()}::${clm.claimedTime || ""}::${(clm.subjectMention || clm.subjectId || "").trim().toLowerCase()}`;
              if (!seenClaims.has(key)) {
                seenClaims.add(key);
                dedupedNewClaims.push(clm);
              }
            }

            // Check against existing claims for this event
            const existingDbClaims = await tx
              .select({
                statement: schema.claims.statement,
                claimedTime: schema.claims.claimedTime,
                subjectId: schema.claims.subjectId,
              })
              .from(schema.claims)
              .where(eq(schema.claims.eventId, eventSlug));

            const existingClaimKeys = new Set(
              existingDbClaims.map(
                (c) => `${c.statement.trim().toLowerCase()}::${c.claimedTime || ""}::${(c.subjectId || "").trim().toLowerCase()}`
              )
            );

            const claimsToInsert = dedupedNewClaims.filter((clm) => {
              const key = `${clm.statement.trim().toLowerCase()}::${clm.claimedTime || ""}::${(clm.subjectId || "").trim().toLowerCase()}`;
              return !existingClaimKeys.has(key);
            });

            if (claimsToInsert.length > 0) {
              const distinctMentions = Array.from(
                new Set(
                  claimsToInsert
                    .filter((c) => !c.subjectId && c.subjectMention)
                    .map((c) => c.subjectMention!.trim())
                )
              );

              const mentionToSubjectMap = new Map<string, string | null>();

              if (distinctMentions.length > 0) {
                // ── 1. Bulk exact-slug lookup (one round-trip for all mentions) ──────────────
                const mentionToSlug = new Map<string, string>(
                  distinctMentions.map((m) => [m, m.toLowerCase().replace(/[^\w]/g, "-")])
                );
                const allSlugs = Array.from(mentionToSlug.values());
                const slugMatchedPeople = await tx
                  .select({ id: schema.people.id, slug: schema.people.slug })
                  .from(schema.people)
                  .where(inArray(schema.people.slug, allSlugs));
                const slugToPersonId = new Map(slugMatchedPeople.map((p) => [p.slug, p.id]));

                const unmatchedAfterSlug = distinctMentions.filter(
                  (m) => !slugToPersonId.has(mentionToSlug.get(m)!)
                );

                // ── 2. Bulk ILIKE lookup for unmatched names (one round-trip) ─────────────────
                let ilikeMatchedPeople: Array<{ id: string; canonicalName: string; displayName: string }> = [];
                if (unmatchedAfterSlug.length > 0) {
                  ilikeMatchedPeople = await tx
                    .select({ id: schema.people.id, canonicalName: schema.people.canonicalName, displayName: schema.people.displayName })
                    .from(schema.people)
                    .where(
                      or(
                        ...unmatchedAfterSlug.flatMap((m) => {
                          const escaped = escapeIlikePattern(m);
                          return [ilike(schema.people.canonicalName, escaped), ilike(schema.people.displayName, escaped)];
                        })
                      )
                    );
                }

                // Build mention → matched person IDs map (in-memory join)
                const mentionToIlikeIds = new Map<string, string[]>();
                for (const m of unmatchedAfterSlug) {
                  const mLower = m.toLowerCase();
                  const ids = Array.from(
                    new Set(
                      ilikeMatchedPeople
                        .filter((p) => p.canonicalName.toLowerCase() === mLower || p.displayName.toLowerCase() === mLower)
                        .map((p) => p.id)
                    )
                  );
                  mentionToIlikeIds.set(m, ids);
                }

                // Mentions still unresolved after ILIKE (zero matches; skip ambiguous multi-matches)
                const unmatchedForAlias = unmatchedAfterSlug.filter((m) => (mentionToIlikeIds.get(m) || []).length === 0);

                // ── 3. Bulk alias lookup for still-unmatched mentions (one round-trip) ─────────
                let aliasRows: Array<{ personId: string; alias: string }> = [];
                if (unmatchedForAlias.length > 0) {
                  aliasRows = await tx
                    .select({ personId: schema.personAliases.personId, alias: schema.personAliases.alias })
                    .from(schema.personAliases)
                    .where(
                      or(
                        ...unmatchedForAlias.flatMap((m) => {
                          const escaped = escapeIlikePattern(m);
                          return [ilike(schema.personAliases.alias, escaped), eq(schema.personAliases.alias, m)];
                        })
                      )
                    );
                }

                // ── Resolve each mention from the collected results ───────────────────────────
                for (const m of distinctMentions) {
                  const normalizedSlug = mentionToSlug.get(m)!;

                  // Priority 1: exact slug match
                  if (slugToPersonId.has(normalizedSlug)) {
                    mentionToSubjectMap.set(m, slugToPersonId.get(normalizedSlug)!);
                    continue;
                  }

                  // Priority 2: ILIKE name match (only when exactly one result)
                  const ilikeIds = mentionToIlikeIds.get(m) || [];
                  if (ilikeIds.length === 1) {
                    mentionToSubjectMap.set(m, ilikeIds[0]);
                    continue;
                  }
                  if (ilikeIds.length > 1) {
                    mentionToSubjectMap.set(m, null); // ambiguous
                    continue;
                  }

                  // Priority 3: alias match (only when exactly one person has this alias)
                  const mLower = m.toLowerCase();
                  const matchingAliases = aliasRows.filter((a) => a.alias.toLowerCase() === mLower || a.alias === m);
                  const distinctAliasPersonIds = Array.from(new Set(matchingAliases.map((a) => a.personId)));
                  mentionToSubjectMap.set(m, distinctAliasPersonIds.length === 1 ? distinctAliasPersonIds[0] : null);
                }
              }

              const dbClaims = claimsToInsert.map((clm) => {
                let resolvedDbSubjectId = clm.subjectId;
                if (!resolvedDbSubjectId && clm.subjectMention) {
                  resolvedDbSubjectId = mentionToSubjectMap.get(clm.subjectMention.trim()) ?? null;
                }
                const dbRow = { ...clm };
                delete dbRow.subjectMention;
                return {
                  ...dbRow,
                  subjectId: resolvedDbSubjectId,
                  subjectEntityType: resolvedDbSubjectId ? "person" : "event",
                  subjectEntityId: resolvedDbSubjectId || eventSlug,
                  claimStatus: dbRow.claimStatus || "PROVISIONAL",
                  epistemicClass: dbRow.epistemicClass || "unknown",
                };
              });
              await tx.insert(schema.claims).values(dbClaims);
              for (const c of dbClaims) {
                persistedClaimIds.add(c.id);
              }
              const claimEvidenceRows = dbClaims.map((c) => ({
                id: `evd-${c.id}`,
                claimId: c.id,
                sourceId: sourceId || "src-editorial-corroboration",
                evidenceForm: "direct-citation",
                evidenceStrength: null,
                directness: null,
                citationLocator: null,
                supportingExcerpt: c.supportingExcerpt || null,
                contradictsClaim: false,
              }));
              await tx.insert(schema.claimEvidence).values(claimEvidenceRows);
            }
          }

          // 8. Insert review decision
          await tx.insert(schema.reviewDecisions).values({
            candidateId,
            decision: "approved",
            decidedBy: editorName,
            notes: "Editorial review sign-off",
          });

          // 9. Persist audit log entry within the same database transaction (Finding #53)
          await recordAuditEventInTransaction(
            tx,
            "reviewed-approved",
            "REW-REV-MANUAL-SIGN-OFF",
            {
              candidateId,
              publishedEventId: eventSlug,
              approvedBy: editorName,
              sourceId,
              claimsAddedCount: persistedClaimIds.size,
            },
            eventSlug,
            candidateId
          );
        });
      } catch (err) {
        console.error("Live DB transaction failed on approveCandidate:", err);
        return { success: false, error: err instanceof Error ? err.message : "Database transaction failed" };
      }
    }

    if (!db) {
      const memSource = store.sources.find((s) => s.id === data?.sourceId || s.id === sourceId);
      const memFetches = (store.sourceFetches || []).filter((f) => f.sourceId === sourceId || f.sourceId === memSource?.id);
      const memApprovalCorroborationTarget = {
        title: candidate.suggestedTitle,
        startDate: candidate.suggestedDate,
        endDate: typeof data?.endDate === "string" ? data.endDate : null,
        temporalPrecision: typeof data?.temporalPrecision === "string" ? data.temporalPrecision : null,
        localStartTime: typeof data?.localStartTime === "string" ? data.localStartTime : null,
        localEndTime: typeof data?.localEndTime === "string" ? data.localEndTime : null,
        utcStartTime: typeof data?.utcStartTime === "string" ? data.utcStartTime : null,
        utcEndTime: typeof data?.utcEndTime === "string" ? data.utcEndTime : null,
        utcOffsetSeconds: typeof data?.utcOffsetSeconds === "number" ? data.utcOffsetSeconds : null,
        venue: extractedVenue,
        subvenue: typeof data?.subvenue === "string" ? data.subvenue : null,
        city: extractedCity,
        participants: Array.isArray(data?.participants)
          ? (data.participants as Array<{ name?: string }>)
          : [],
      };
      const memApprovalRawExcerpt = typeof data?.rawText === "string" ? data.rawText : null;
      const isMemVerified = memFetches.some(
        (f) =>
          isQualifyingPrimaryVerificationSource(memSource, [f]) &&
          fetchedDocumentCorroboratesCandidate(f, memApprovalCorroborationTarget, memApprovalRawExcerpt)
      );
      finalVerificationStatus = isMemVerified ? "verified" : "provisional";
      finalVerificationReason = isMemVerified ? undefined : deriveProvisionalVerificationReason(memSource);
      finalConfidenceScore = isMemVerified
        ? 0.98
        : memSource?.tier === "tier-a" || memSource?.tier === "tier-b"
          ? 0.85
          : 0.7;

      let collisionIdx = 2;
      while (store.events.some((e) => e.id === eventSlug)) {
        eventSlug = `${baseSlug}-${collisionIdx++}`;
      }
      newClaims.forEach((c, idx) => {
        c.id = `clm-${eventSlug}-appr-${Date.now()}-${idx}`;
        c.eventId = eventSlug;
      });
      eventPeopleRows.forEach((ep, idx) => {
        ep.id = `ep-${eventSlug}-${idx}-${Date.now().toString(36).slice(-4)}`;
        ep.eventId = eventSlug;
      });
    }

    const memCand = store.candidateEvents.find((c) => c.id === candidateId);
    if (memCand) {
      memCand.status = "approved";
    }
    candidate.status = "approved";

    store.events.unshift({
      id: eventSlug,
      slug: eventSlug,
      parentId: null,
      eventType: data.eventType || "historical-action",
      title: candidate.suggestedTitle,
      summary: data.summary || candidate.suggestedTitle,
      description: data.description || null,
      startDate: candidate.suggestedDate,
      endDate: data.endDate || null,
      temporalPrecision: data.temporalPrecision || "exact-day",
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
      subvenue: data.subvenue || null,
      addressId: null,
      verificationStatus: finalVerificationStatus,
      confidenceScore: finalConfidenceScore,
      publicationStatus: "published",
      publicationLane: "human-review",
      significanceScore: 80,
      embedding: null,
      sourceIds: [sourceId],
      verificationEligibleSourceIds: finalVerificationStatus === "verified" ? [sourceId] : [],
      participants: (Array.isArray(data.participants) ? data.participants : []).map((p: { name: string; role?: string; presenceMode?: string }) => {
        const canonicalId =
          resolvedParticipantMap.get(p.name?.toLowerCase().trim()) ||
          resolveEntity(p.name).personId ||
          createParticipantStubId(p.name);
        return {
          personId: canonicalId,
          name: p.name,
          role: p.role,
          presenceMode: p.presenceMode || "physical",
        };
      }),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const existingPlace = store.places.find((p) => p.id === resolvedPlaceId);
    if (!existingPlace) {
      store.places.push({
        id: resolvedPlaceId,
        slug: resolvedPlaceId.replace(/^plc-/, ""),
        venue: extractedVenue,
        city: extractedCity,
        country: extractedCountry,
        latitude: extractedLat,
        longitude: extractedLng,
        placeType: "venue",
      });
    }

    const claimsToSync = persistedClaimIds.size > 0
      ? newClaims.filter((clm) => persistedClaimIds.has(clm.id))
      : db ? [] : newClaims;

    claimsToSync.forEach((clm) => {
      const inMem = {
        id: clm.id,
        eventId: clm.eventId || null,
        sourceId: clm.sourceId || null,
        subjectId: clm.subjectId || null,
        subjectEntityType: clm.subjectId ? "person" : "event",
        subjectEntityId: clm.subjectId || eventSlug,
        claimType: clm.claimType,
        statement: clm.statement,
        claimedTime: clm.claimedTime || null,
        claimedVenue: clm.claimedVenue || null,
        confidence: clm.confidence || "limited",
        claimStatus: clm.claimStatus || (clm.confidence === "confirmed" ? "ESTABLISHED" : "PROVISIONAL"),
        epistemicClass: clm.epistemicClass || (clm.confidence === "confirmed" ? "documented fact" : "unknown"),
        supportingExcerpt: clm.supportingExcerpt || null,
        contradictsClaimId: clm.contradictsClaimId || null,
        contestationNotes: clm.contestationNotes || null,
        legalStatus: null,
        isAttributedOnly: false,
        attributionSpeakerId: null,
        createdAt: new Date(),
      };
      if (!store.claims.some((c) => c.id === inMem.id)) {
        store.claims.push(inMem);
      }
    });

    const recordApprovalAudit = db ? recordAuditEventStoreOnly : recordAuditEvent;
    await recordApprovalAudit(
      "reviewed-approved",
      "REW-REV-MANUAL-SIGN-OFF",
      {
        candidateId,
        publishedEventId: eventSlug,
        approvedBy: editorName,
        sourceId,
        claimsAddedCount: persistedClaimIds.size > 0 ? persistedClaimIds.size : claimsToSync.length,
      },
      eventSlug,
      candidateId
    );

    if (syncFallback.success) {
      syncFallback.eventId = eventSlug;
      syncFallback.eventSlug = eventSlug;
      syncFallback.verificationStatus = finalVerificationStatus;
      syncFallback.verificationReason = finalVerificationReason;
      syncFallback.confidenceScore = finalConfidenceScore;
    }
    return {
      success: true,
      eventId: eventSlug,
      eventSlug,
      verificationStatus: finalVerificationStatus,
      ...(finalVerificationReason ? { verificationReason: finalVerificationReason } : {}),
      confidenceScore: finalConfidenceScore,
    };
  })();

  return asAsyncResult(executionPromise, syncFallback);
}

export function mergeCandidate(candidateId: string, targetEventId: string, editorName = "Senior Historical Editor") {
  const store = getRelationalStore();
  const db = getDb();

  const syncCandidate = store.candidateEvents.find((c) => c.id === candidateId);
  const syncTarget = store.events.find((e) => e.id === targetEventId);
  const syncData = syncCandidate
    ? typeof syncCandidate.rawExtraction === "string"
      ? JSON.parse(syncCandidate.rawExtraction)
      : syncCandidate.rawExtraction
    : null;
  const syncSourceId = syncData?.sourceId;

  const syncFallback:
    | { success: false; error: string }
    | {
        success: true;
        targetEventId: string;
        eventSlug: string;
        claimsAddedCount: number;
        verificationStatus: string;
        promotedToVerified: boolean;
        promotionSkippedReason?: string;
      } = !syncCandidate || !syncTarget
    ? { success: false, error: "Candidate or target event not found" }
    : syncCandidate.status !== "pending"
    ? { success: false, error: `Candidate is already ${syncCandidate.status} and cannot be merged` }
    : !syncSourceId || syncSourceId === "src-editorial-corroboration"
    ? {
        success: false,
        error: "Forensic Rigor Contract: Merging candidate requires a valid verifiable primary or secondary sourceId referencing an archival record (AGENTS.md contract)",
      }
    : {
        success: true,
        targetEventId,
        eventSlug: syncTarget.slug || targetEventId,
        claimsAddedCount: 0,
        verificationStatus: syncTarget.verificationStatus,
        promotedToVerified: false,
      };

  const executionPromise = (async () => {
    const candidate = await resolveCandidateRecord(candidateId, store, db);
    if (!candidate) return { success: false, error: "Candidate not found" };

    if (candidate.status !== "pending") {
      return {
        success: false,
        error: `Candidate is already ${candidate.status} and cannot be merged`,
      };
    }

    let targetEvent: typeof schema.events.$inferSelect | undefined;
    if (db) {
      try {
        const [dbEvt] = await db.select().from(schema.events).where(eq(schema.events.id, targetEventId));
        if (dbEvt) targetEvent = dbEvt;
      } catch (e) {
        console.warn("Error querying target event from live db:", e);
      }
    }
    if (!targetEvent) {
      targetEvent = store.events.find((e) => e.id === targetEventId);
    }
    if (!targetEvent) return { success: false, error: "Candidate or target event not found" };

    const data = typeof candidate.rawExtraction === "string" ? JSON.parse(candidate.rawExtraction) : candidate.rawExtraction;
    const sourceId = data?.sourceId;
    if (!sourceId || sourceId === "src-editorial-corroboration") {
      return {
        success: false,
        error: "Forensic Rigor Contract: Merging candidate requires a valid verifiable primary or secondary sourceId referencing an archival record (AGENTS.md contract)",
      };
    }

    const mergedParticipants: string[] = [];
    if (Array.isArray(data.participants)) {
      data.participants.forEach((p: { name: string }) => {
        const resolved = resolveEntity(p.name);
        if (resolved.canonicalName) {
          mergedParticipants.push(resolved.canonicalName);
        } else if (p.name) {
          mergedParticipants.push(p.name);
        }
      });
    }

    const claimsToInsert: Array<
      ReturnType<typeof getRelationalStore>["claims"][0] & { subjectMention?: string }
    > = [];
    const seenInMemory = new Set<string>();
    if (Array.isArray(data.claims)) {
      data.claims.forEach((clm: CandidateClaimInput, idx: number) => {
        const resolvedSubject = clm.subjectMention ? resolveEntity(clm.subjectMention) : null;
        const subjectId = resolvedSubject?.personId || null;
        const statement = clm.statement || "Corroborating claim";
        const stmtNorm = statement.trim().toLowerCase();
        const dedupeKey = `${subjectId || "none"}::${stmtNorm}`;

        const isDuplicateClaim = store.claims.some(
          (existing) =>
            existing.eventId === targetEventId &&
            existing.statement.toLowerCase().trim() === stmtNorm &&
            existing.subjectId === subjectId
        );

        if (!isDuplicateClaim && !seenInMemory.has(dedupeKey)) {
          seenInMemory.add(dedupeKey);
          claimsToInsert.push({
            id: `clm-${targetEventId}-mrg-${Date.now()}-${idx}`,
            eventId: targetEventId,
            subjectId,
            subjectEntityType: subjectId ? "person" : "event",
            subjectEntityId: subjectId || targetEventId,
            claimType: clm.claimType || "presence",
            statement,
            claimedTime: clm.claimedTime || null,
            claimedVenue: clm.claimedVenue || null,
            sourceId,
            confidence: clm.confidence && ["confirmed", "strong", "moderate", "limited", "disputed"].includes(clm.confidence) ? clm.confidence : "limited",
            claimStatus: clm.claimStatus || "PROVISIONAL",
            epistemicClass: clm.epistemicClass || "unknown",
            supportingExcerpt: clm.supportingExcerpt || null,
            contradictsClaimId: clm.contradictsClaimId || null,
            contestationNotes: clm.contestationNotes || null,
            legalStatus: null,
            isAttributedOnly: false,
            attributionSpeakerId: null,
            createdAt: new Date(),
            subjectMention: clm.subjectMention,
          });
        }
      });
    }

    const resolvedParticipantMap = new Map<string, string>();

    const dbResult: {
      persistedClaimIds: string[] | null;
      describesTarget: boolean;
      targetVerificationStatus: string | null;
      promotedVerification?: { verificationStatus: "verified"; confidenceScore: number } | null;
      promotionSkippedReason?: string | null;
    } = {
      persistedClaimIds: null,
      describesTarget: false,
      targetVerificationStatus: null,
      promotedVerification: null,
      promotionSkippedReason: null,
    };

    if (db) {
      try {
        await db.transaction(async (tx) => {
          // 1. Claim pending candidate atomically (Codex Issue 5)
          const updateResult = await tx
            .update(schema.candidateEvents)
            .set({ status: "merged" })
            .where(
              and(
                eq(schema.candidateEvents.id, candidateId),
                eq(schema.candidateEvents.status, "pending")
              )
            )
            .returning({ id: schema.candidateEvents.id });

          if (updateResult.length === 0) {
            throw new Error("Candidate was already reviewed or claimed by another editor");
          }

          // Lock target event under transaction to serialize concurrent candidate merges
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${targetEventId}))`);

          // 1. Ensure Source exists in DB
          if (sourceId) {
            const [existingSrc] = await tx
              .select({ id: schema.sources.id })
              .from(schema.sources)
              .where(eq(schema.sources.id, sourceId));
            if (!existingSrc) {
              throw new Error(`Archival source "${sourceId}" does not exist in schema.sources.`);
            }
          }

          // Evaluate candidate-target identity alignment against independently established target participants BEFORE linking eligibility or inserting merge participants
          const [lockedTarget] = await tx
            .select({
              id: schema.events.id,
              slug: schema.events.slug,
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

          const dbParticipantInputs = Array.isArray(data.participants)
            ? (data.participants as Array<{ name?: string }>).filter((p) => p && typeof p.name === "string" && p.name.trim())
            : [];
          const dbCandidateParticipants = await Promise.all(
            dbParticipantInputs.map(async (p) => {
              const resolved = await resolveEntityAsync(p.name!, tx);
              // Only exact identity (1.0) or unambiguous alias (0.95) may establish participant overlap;
              // surname-only matches (0.80) stay restricted to editorial review suggestions.
              return {
                personId: resolved.confidence >= 0.9 ? resolved.personId || null : null,
                name: p.name!,
              };
            })
          );

          let describesTargetForDbMerge = false;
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
            describesTargetForDbMerge = candidateDescribesTargetEvent({
              candidate,
              data,
              targetEvent: lockedTarget,
              targetCity,
              targetCountry,
              targetVenue,
              targetPlaceId: lockedTarget.placeId || null,
              targetVenueId: lockedTarget.venueId || null,
              targetSubvenue: lockedTarget.subvenue || null,
              candidateSubvenue: typeof data?.subvenue === "string" ? data.subvenue : null,
              ...(dbCandidateParticipants.length > 0 ? { candidateParticipants: dbCandidateParticipants } : {}),
              targetParticipants: establishedTargetParticipants,
            });
          }
          dbResult.describesTarget = describesTargetForDbMerge;
          dbResult.targetVerificationStatus = lockedTarget?.verificationStatus || null;

          // Load source + fetch rows so eligibility and provisional->verified promotion both require document corroboration
          const [mergedSourceRow] = await tx
            .select({
              id: schema.sources.id,
              tier: schema.sources.tier,
              sourceType: schema.sources.sourceType,
              url: schema.sources.url,
              archiveUrl: schema.sources.archiveUrl,
            })
            .from(schema.sources)
            .where(eq(schema.sources.id, sourceId));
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
            .where(eq(schema.sourceFetches.sourceId, sourceId));
          // 2. Link Source to Event (read existingLink first so occurrence-changed markers enforce explicit temporal support)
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
                eq(schema.eventSources.sourceId, sourceId)
              )
            );
          const mergeCorroborationTarget = {
            title: lockedTarget?.title || candidate.suggestedTitle,
            startDate: lockedTarget?.startDate || candidate.suggestedDate,
            endDate: lockedTarget ? lockedTarget.endDate ?? null : (typeof data?.endDate === "string" ? data.endDate : null),
            temporalPrecision: lockedTarget
              ? lockedTarget.temporalPrecision ?? null
              : (typeof data?.temporalPrecision === "string" ? data.temporalPrecision : null),
            localStartTime: lockedTarget?.localStartTime ?? null,
            localEndTime: lockedTarget?.localEndTime ?? null,
            utcStartTime: lockedTarget?.utcStartTime ?? null,
            utcEndTime: lockedTarget?.utcEndTime ?? null,
            utcOffsetSeconds: lockedTarget?.utcOffsetSeconds ?? null,
            venue: targetVenue || (typeof data?.venue === "string" ? data.venue : null),
            subvenue: lockedTarget?.subvenue || (typeof data?.subvenue === "string" ? data.subvenue : null),
            city: targetCity || (typeof data?.city === "string" ? data.city : null),
            participants:
              establishedTargetParticipants.length > 0
                ? establishedTargetParticipants.map((ep) => ({ name: ep.names[0] || null }))
                : dbParticipantInputs,
          };
          const dbMergeRawExcerpt = typeof data?.rawText === "string" ? data.rawText : null;
          const requireExplicitForDbMerge =
            existingLink?.verificationRejectionReason === CORPUS_OCCURRENCE_INVALIDATED_REASON;
          const hasCorroboratingDbMergeFetch = mergedFetchRows.some(
            (f) =>
              isQualifyingPrimaryVerificationSource(mergedSourceRow, [f]) &&
              fetchedDocumentCorroboratesCandidate(f, mergeCorroborationTarget, dbMergeRawExcerpt, {
                requireExplicitTemporalSupport: requireExplicitForDbMerge,
              })
          );
          const dbLinkEligible =
            describesTargetForDbMerge &&
            hasCorroboratingDbMergeFetch &&
            !isHardVerificationRejectionReason(existingLink?.verificationRejectionReason);

          if (!existingLink) {
            await tx.insert(schema.eventSources).values({
              eventId: targetEventId,
              sourceId,
              isPrimary: false,
              verificationEligible: dbLinkEligible,
              verificationRejectionReason: describesTargetForDbMerge ? null : "candidate-target-mismatch",
            });
          } else if (dbLinkEligible && !existingLink.verificationEligible) {
            await tx
              .update(schema.eventSources)
              .set({ verificationEligible: true, verificationRejectionReason: null })
              .where(
                and(
                  eq(schema.eventSources.eventId, targetEventId),
                  eq(schema.eventSources.sourceId, sourceId)
                )
              );
          } else if (
            !describesTargetForDbMerge &&
            !existingLink.verificationEligible &&
            existingLink.verificationRejectionReason == null
          ) {
            await tx
              .update(schema.eventSources)
              .set({ verificationRejectionReason: "candidate-target-mismatch" })
              .where(
                and(
                  eq(schema.eventSources.eventId, targetEventId),
                  eq(schema.eventSources.sourceId, sourceId)
                )
              );
          }

          // Re-evaluate provisional target events when a qualifying verified Tier-A source is merged and corroborates the target event
          if (lockedTarget?.verificationStatus === "provisional") {
            if (dbLinkEligible) {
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
                dbResult.promotedVerification = {
                  verificationStatus: "verified",
                  confidenceScore: promotedConfidence,
                };
              }
            } else if (!describesTargetForDbMerge) {
              dbResult.promotionSkippedReason = "candidate-target-mismatch";
            }
          }

          // 3. Upsert participants from merged candidate into schema.eventPeople
          if (Array.isArray(data.participants)) {
            const participantConfidence = dbLinkEligible ? "confirmed" : "limited";
            for (let i = 0; i < data.participants.length; i++) {
              const p = data.participants[i];
              if (!p || !p.name) continue;
              const resolved = resolveEntity(p.name);
              const stubId = createParticipantStubId(p.name, resolved.personId);
              const personId = await resolvePersonEntityInTransaction(tx, {
                personId: stubId,
                rawName: p.name,
                roleLabel: p.role,
              });
              resolvedParticipantMap.set(p.name.toLowerCase().trim(), personId);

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

              const resolvedPresenceConfidence = !describesTargetForDbMerge
                ? "limited"
                : p.confidence && ["confirmed", "strong", "moderate", "limited", "disputed"].includes(p.confidence)
                  ? p.confidence
                  : participantConfidence;
              const resolvedRoleConfidence = !describesTargetForDbMerge
                ? "limited"
                : p.confidence && ["confirmed", "strong", "moderate", "limited", "disputed"].includes(p.confidence)
                  ? p.confidence
                  : participantConfidence;

              if (!existingEp) {
                await tx.insert(schema.eventPeople).values({
                  id: `ep-${targetEventId}-${i}-${Date.now().toString(36).slice(-4)}`,
                  eventId: targetEventId,
                  personId,
                  involvementType: "attendee",
                  roleLabel: p.role || "participant",
                  presenceConfidence: resolvedPresenceConfidence,
                  roleConfidence: resolvedRoleConfidence,
                  attendanceMode: p.presenceMode || "physical",
                  notes: describesTargetForDbMerge ? null : "merged-candidate-mismatch",
                });
              } else if (describesTargetForDbMerge && existingEp.notes === "merged-candidate-mismatch") {
                await tx
                  .update(schema.eventPeople)
                  .set({
                    notes: null,
                    roleLabel: p.role || "participant",
                    attendanceMode: p.presenceMode || "physical",
                    presenceConfidence: resolvedPresenceConfidence,
                    roleConfidence: resolvedRoleConfidence,
                  })
                  .where(eq(schema.eventPeople.id, existingEp.id));
              }
            }
          }

          if (claimsToInsert.length > 0) {
            const distinctMentions = Array.from(
              new Set(
                claimsToInsert
                  .filter((c) => !c.subjectId && c.subjectMention)
                  .map((c) => c.subjectMention!.trim())
              )
            );

            const mentionToSubjectMap = new Map<string, string | null>();

            if (distinctMentions.length > 0) {
              // ── 1. Bulk exact-slug lookup (one round-trip for all mentions) ──────────────
              const mentionToSlug = new Map<string, string>(
                distinctMentions.map((m) => [m, m.toLowerCase().replace(/[^\w]/g, "-")])
              );
              const allSlugs = Array.from(mentionToSlug.values());
              const slugMatchedPeople = await tx
                .select({ id: schema.people.id, slug: schema.people.slug })
                .from(schema.people)
                .where(inArray(schema.people.slug, allSlugs));
              const slugToPersonId = new Map(slugMatchedPeople.map((p) => [p.slug, p.id]));

              const unmatchedAfterSlug = distinctMentions.filter(
                (m) => !slugToPersonId.has(mentionToSlug.get(m)!)
              );

              // ── 2. Bulk ILIKE lookup for unmatched names (one round-trip) ─────────────────
              let ilikeMatchedPeople: Array<{ id: string; canonicalName: string; displayName: string }> = [];
              if (unmatchedAfterSlug.length > 0) {
                ilikeMatchedPeople = await tx
                  .select({ id: schema.people.id, canonicalName: schema.people.canonicalName, displayName: schema.people.displayName })
                  .from(schema.people)
                  .where(
                    or(
                      ...unmatchedAfterSlug.flatMap((m) => {
                        const escaped = escapeIlikePattern(m);
                        return [ilike(schema.people.canonicalName, escaped), ilike(schema.people.displayName, escaped)];
                      })
                    )
                  );
              }

              // Build mention → matched person IDs map (in-memory join)
              const mentionToIlikeIds = new Map<string, string[]>();
              for (const m of unmatchedAfterSlug) {
                const mLower = m.toLowerCase();
                const ids = Array.from(
                  new Set(
                    ilikeMatchedPeople
                      .filter((p) => p.canonicalName.toLowerCase() === mLower || p.displayName.toLowerCase() === mLower)
                      .map((p) => p.id)
                  )
                );
                mentionToIlikeIds.set(m, ids);
              }

              // Mentions still unresolved after ILIKE (zero matches; skip ambiguous multi-matches)
              const unmatchedForAlias = unmatchedAfterSlug.filter((m) => (mentionToIlikeIds.get(m) || []).length === 0);

              // ── 3. Bulk alias lookup for still-unmatched mentions (one round-trip) ─────────
              let aliasRows: Array<{ personId: string; alias: string }> = [];
              if (unmatchedForAlias.length > 0) {
                aliasRows = await tx
                  .select({ personId: schema.personAliases.personId, alias: schema.personAliases.alias })
                  .from(schema.personAliases)
                  .where(
                    or(
                      ...unmatchedForAlias.flatMap((m) => {
                        const escaped = escapeIlikePattern(m);
                        return [ilike(schema.personAliases.alias, escaped), eq(schema.personAliases.alias, m)];
                      })
                    )
                  );
              }

              // ── Resolve each mention from the collected results ───────────────────────────
              for (const m of distinctMentions) {
                const normalizedSlug = mentionToSlug.get(m)!;

                // Priority 1: exact slug match
                if (slugToPersonId.has(normalizedSlug)) {
                  mentionToSubjectMap.set(m, slugToPersonId.get(normalizedSlug)!);
                  continue;
                }

                // Priority 2: ILIKE name match (only when exactly one result)
                const ilikeIds = mentionToIlikeIds.get(m) || [];
                if (ilikeIds.length === 1) {
                  mentionToSubjectMap.set(m, ilikeIds[0]);
                  continue;
                }
                if (ilikeIds.length > 1) {
                  mentionToSubjectMap.set(m, null); // ambiguous
                  continue;
                }

                // Priority 3: alias match (only when exactly one person has this alias)
                const mLower = m.toLowerCase();
                const matchingAliases = aliasRows.filter((a) => a.alias.toLowerCase() === mLower || a.alias === m);
                const distinctAliasPersonIds = Array.from(new Set(matchingAliases.map((a) => a.personId)));
                mentionToSubjectMap.set(m, distinctAliasPersonIds.length === 1 ? distinctAliasPersonIds[0] : null);
              }
            }

            const existingDbClaims = await tx
              .select({
                subjectId: schema.claims.subjectId,
                statement: schema.claims.statement,
              })
              .from(schema.claims)
              .where(eq(schema.claims.eventId, targetEventId));

            const resolvedDbClaims: Array<typeof schema.claims.$inferInsert> = [];
            const seenInBatch = new Set<string>();

            for (const clm of claimsToInsert) {
              let resolvedDbSubjectId = clm.subjectId;
              if (!resolvedDbSubjectId && clm.subjectMention) {
                resolvedDbSubjectId = mentionToSubjectMap.get(clm.subjectMention.trim()) ?? null;
              }

              clm.subjectId = resolvedDbSubjectId;
              const stmtNorm = clm.statement.trim().toLowerCase();
              const dedupeKey = `${resolvedDbSubjectId || "none"}::${stmtNorm}`;

              const isDbDuplicate = existingDbClaims.some(
                (ec) =>
                  ec.statement.trim().toLowerCase() === stmtNorm &&
                  ec.subjectId === resolvedDbSubjectId
              );

              if (!isDbDuplicate && !seenInBatch.has(dedupeKey)) {
                seenInBatch.add(dedupeKey);
                resolvedDbClaims.push({
                  id: clm.id,
                  eventId: clm.eventId,
                  subjectId: resolvedDbSubjectId,
                  subjectEntityType: resolvedDbSubjectId ? "person" : "event",
                  subjectEntityId: resolvedDbSubjectId || targetEventId,
                  claimType: clm.claimType,
                  statement: clm.statement,
                  claimedTime: clm.claimedTime,
                  claimedVenue: clm.claimedVenue,
                  sourceId: clm.sourceId,
                  confidence: clm.confidence,
                  claimStatus: clm.claimStatus || "PROVISIONAL",
                  epistemicClass: clm.epistemicClass || "unknown",
                  supportingExcerpt: clm.supportingExcerpt,
                  contradictsClaimId: clm.contradictsClaimId || null,
                  contestationNotes: clm.contestationNotes || null,
                });
              }
            }

            if (resolvedDbClaims.length > 0) {
              await tx.insert(schema.claims).values(resolvedDbClaims);
              dbResult.persistedClaimIds = resolvedDbClaims.map((c) => c.id!).filter(Boolean);
              const claimEvidenceRows = resolvedDbClaims.map((c) => ({
                id: `evd-${c.id}`,
                claimId: c.id!,
                sourceId: sourceId || "src-editorial-corroboration",
                evidenceForm: "direct-citation",
                evidenceStrength: null,
                directness: null,
                citationLocator: null,
                supportingExcerpt: c.supportingExcerpt || null,
                contradictsClaim: false,
              }));
              await tx.insert(schema.claimEvidence).values(claimEvidenceRows);
            } else {
              dbResult.persistedClaimIds = [];
            }
          }

          await tx.insert(schema.reviewDecisions).values({
            candidateId,
            decision: "merged",
            decidedBy: editorName,
            notes: `Merged into ${targetEventId}`,
          });

          await recordAuditEventInTransaction(
            tx,
            "reviewed-merged",
            "REW-REV-MANUAL-MERGE",
            {
              candidateId,
              targetEventId,
              mergedBy: editorName,
              sourceId,
              claimsAddedCount: dbResult.persistedClaimIds?.length ?? claimsToInsert.length,
              mergedParticipants,
              similarityScore: candidate.duplicateSimilarity,
              ...(dbResult.promotedVerification
                ? {
                    previousVerificationStatus: "provisional",
                    resultingVerificationStatus: dbResult.promotedVerification.verificationStatus,
                    verificationSourceId: sourceId,
                  }
                : {}),
              ...(dbResult.promotionSkippedReason ? { promotionSkippedReason: dbResult.promotionSkippedReason } : {}),
            },
            targetEventId,
            candidateId
          );
        });
      } catch (err) {
        console.error("Live DB transaction failed on mergeCandidate:", err);
        return { success: false, error: err instanceof Error ? err.message : "Database transaction failed" };
      }
    }

    const memCand = store.candidateEvents.find((c) => c.id === candidateId);
    if (memCand) {
      memCand.status = "merged";
    }
    candidate.status = "merged";

    let existingSource = store.sources.find((s) => s.id === sourceId);
    if (!existingSource && sourceId !== "src-editorial-corroboration") {
      existingSource = {
        id: sourceId,
        title: data.sourceTitle || `Corroborating Source: ${candidate.suggestedTitle}`,
        publisher: data.publisher || "Archival Source",
        sourceType: data.sourceType || "official-transcript",
        tier: candidate.primarySourceTier === "tier-a" ? "tier-a" : "tier-b",
        url: data.url || null,
        archiveUrl: null,
        author: null,
        publicationDate: candidate.suggestedDate,
        trustScore: 0.95,
        sourceLevel: null,
        independenceStatus: null,
        derivedFromSourceId: null,
        sourceQuality: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      store.sources.push(existingSource);
    }

    let promotionSkippedReason = dbResult.promotionSkippedReason || null;
    const memTargetEvent = store.events.find((e) => e.id === targetEventId);
    let describesTargetForMemMerge = true;
    let promotedInMem = false;
    if (memTargetEvent) {
      if (!db) {
        const targetPlace = memTargetEvent.placeId
          ? store.places.find((p) => p.id === memTargetEvent.placeId)
          : undefined;
        describesTargetForMemMerge = candidateDescribesTargetEvent({
          candidate,
          data,
          targetEvent: memTargetEvent,
          targetCity: targetPlace?.city || null,
          targetCountry: targetPlace?.country || null,
          targetVenue: targetPlace?.venue || null,
          targetPlaceId: memTargetEvent.placeId || null,
          targetVenueId: memTargetEvent.venueId || null,
          targetSubvenue: memTargetEvent.subvenue || null,
          candidateSubvenue: typeof data?.subvenue === "string" ? data.subvenue : null,
          targetParticipants: (memTargetEvent.participants || []).filter((ep) => !ep.fromMismatchedMerge),
        });
      }
      const memFetchesForMerge = (store.sourceFetches || []).filter(
        (f) => f.sourceId === sourceId || f.sourceId === existingSource?.id
      );
      const memTargetPlace = memTargetEvent.placeId
        ? store.places.find((p) => p.id === memTargetEvent.placeId)
        : undefined;
      const memEstablishedParticipants = (memTargetEvent.participants || []).filter(
        (ep) => !ep.fromMismatchedMerge
      );
      const memMergeCorroborationTarget = {
        title: memTargetEvent.title || candidate.suggestedTitle,
        startDate: memTargetEvent.startDate || candidate.suggestedDate,
        endDate: memTargetEvent.endDate ?? null,
        temporalPrecision: memTargetEvent.temporalPrecision ?? null,
        localStartTime: memTargetEvent.localStartTime ?? null,
        localEndTime: memTargetEvent.localEndTime ?? null,
        utcStartTime: memTargetEvent.utcStartTime ?? null,
        utcEndTime: memTargetEvent.utcEndTime ?? null,
        utcOffsetSeconds: memTargetEvent.utcOffsetSeconds ?? null,
        venue: memTargetPlace?.venue || (typeof data?.venue === "string" ? data.venue : null),
        subvenue: memTargetEvent.subvenue || (typeof data?.subvenue === "string" ? data.subvenue : null),
        city: memTargetPlace?.city || (typeof data?.city === "string" ? data.city : null),
        participants:
          memEstablishedParticipants.length > 0
            ? memEstablishedParticipants.map((ep) => ({ name: ep.name || null }))
            : Array.isArray(data?.participants)
              ? (data.participants as Array<{ name?: string }>)
              : [],
      };
      const memMergeRawExcerpt = typeof data?.rawText === "string" ? data.rawText : null;
      const memMergeRequireExplicit = (memTargetEvent.verificationRejectedSourceIds || []).includes(
        CORPUS_OCCURRENCE_INVALIDATED_REASON
      );
      const hasCorroboratingMemMergeFetch = memFetchesForMerge.some(
        (f) =>
          isQualifyingPrimaryVerificationSource(existingSource, [f]) &&
          fetchedDocumentCorroboratesCandidate(f, memMergeCorroborationTarget, memMergeRawExcerpt, {
            requireExplicitTemporalSupport: memMergeRequireExplicit,
          })
      );
      if (dbResult.promotedVerification) {
        memTargetEvent.verificationStatus = dbResult.promotedVerification.verificationStatus;
        memTargetEvent.confidenceScore = dbResult.promotedVerification.confidenceScore;
        promotedInMem = true;
      } else if (!db && memTargetEvent.verificationStatus === "provisional") {
        if (hasCorroboratingMemMergeFetch) {
          if (describesTargetForMemMerge) {
            memTargetEvent.verificationStatus = "verified";
            memTargetEvent.confidenceScore = Math.max(memTargetEvent.confidenceScore ?? 0, 0.98);
            promotedInMem = true;
          } else {
            promotionSkippedReason = "candidate-target-mismatch";
          }
        } else if (!describesTargetForMemMerge) {
          promotionSkippedReason = "candidate-target-mismatch";
        }
      }
      const describesTargetForMerge = db ? dbResult.describesTarget : describesTargetForMemMerge;
      const eligibleForMemMerge = db ? Boolean(dbResult.promotedVerification) : (describesTargetForMemMerge && hasCorroboratingMemMergeFetch);
      if (!Array.isArray(memTargetEvent.sourceIds)) {
        memTargetEvent.sourceIds = [];
      }
      if (!memTargetEvent.sourceIds.includes(sourceId)) {
        memTargetEvent.sourceIds.push(sourceId);
      }
      if (describesTargetForMerge && eligibleForMemMerge) {
        if (!Array.isArray(memTargetEvent.verificationEligibleSourceIds)) {
          memTargetEvent.verificationEligibleSourceIds = [];
        }
        if (!memTargetEvent.verificationEligibleSourceIds.includes(sourceId)) {
          memTargetEvent.verificationEligibleSourceIds.push(sourceId);
        }
        if (Array.isArray(memTargetEvent.verificationRejectedSourceIds)) {
          memTargetEvent.verificationRejectedSourceIds = memTargetEvent.verificationRejectedSourceIds.filter(
            (id) => id !== sourceId
          );
        }
      } else if (!describesTargetForMerge) {
        if (!memTargetEvent.verificationEligibleSourceIds?.includes(sourceId)) {
          if (!Array.isArray(memTargetEvent.verificationRejectedSourceIds)) {
            memTargetEvent.verificationRejectedSourceIds = [];
          }
          if (!memTargetEvent.verificationRejectedSourceIds.includes(sourceId)) {
            memTargetEvent.verificationRejectedSourceIds.push(sourceId);
          }
        }
      }
      if ("people" in memTargetEvent && Array.isArray((memTargetEvent as { people?: string[] }).people)) {
        const peopleList = (memTargetEvent as { people: string[] }).people;
        mergedParticipants.forEach((p) => {
          if (!peopleList.includes(p)) {
            peopleList.push(p);
          }
        });
      }
      if (!Array.isArray(memTargetEvent.participants)) {
        memTargetEvent.participants = [];
      }
      if (Array.isArray(data.participants)) {
        data.participants.forEach((p: { name: string; role?: string; presenceMode?: string }) => {
          const resolved = resolveEntity(p.name);
          const pId =
            resolvedParticipantMap.get(p.name.toLowerCase().trim()) ||
            resolved.personId ||
            createParticipantStubId(p.name);
          const existingMemPart = memTargetEvent.participants!.find(
            (ep) => ep.personId === pId || (ep.name && ep.name.toLowerCase() === p.name.toLowerCase())
          );
          if (!existingMemPart) {
            memTargetEvent.participants!.push({
              personId: pId,
              name: p.name,
              role: p.role,
              presenceMode: p.presenceMode || "physical",
              ...(describesTargetForMerge ? {} : { fromMismatchedMerge: true }),
            });
          } else if (describesTargetForMerge && existingMemPart.fromMismatchedMerge) {
            existingMemPart.role = p.role;
            existingMemPart.presenceMode = p.presenceMode || "physical";
            delete existingMemPart.fromMismatchedMerge;
          }
        });
      }
    }

    const persistedIds = dbResult.persistedClaimIds;
    const claimsToSync = persistedIds !== null
      ? claimsToInsert.filter((c) => persistedIds.includes(c.id))
      : claimsToInsert;

    claimsToSync.forEach((c) => {
      const inMem = { ...c };
      delete inMem.subjectMention;
      store.claims.push(inMem);
    });

    const actualAddedCount = persistedIds !== null ? persistedIds.length : claimsToInsert.length;

    const resultingStatus = db
      ? (dbResult.promotedVerification?.verificationStatus || dbResult.targetVerificationStatus || targetEvent.verificationStatus)
      : (memTargetEvent?.verificationStatus || targetEvent.verificationStatus);
    const promotedToVerified = db ? Boolean(dbResult.promotedVerification) : promotedInMem;

    const recordMergeAudit = db ? recordAuditEventStoreOnly : recordAuditEvent;
    await recordMergeAudit(
      "reviewed-merged",
      "REW-REV-MANUAL-MERGE",
      {
        candidateId,
        targetEventId,
        mergedBy: editorName,
        sourceId,
        claimsAddedCount: actualAddedCount,
        mergedParticipants,
        similarityScore: candidate.duplicateSimilarity,
        ...(promotedToVerified
          ? {
              previousVerificationStatus: "provisional",
              resultingVerificationStatus: resultingStatus,
              verificationSourceId: sourceId,
            }
          : {}),
        ...(promotionSkippedReason ? { promotionSkippedReason } : {}),
      },
      targetEventId,
      candidateId
    );
    if (syncFallback.success) {
      syncFallback.eventSlug = memTargetEvent?.slug || targetEvent.slug || targetEventId;
      syncFallback.claimsAddedCount = actualAddedCount;
      syncFallback.verificationStatus = resultingStatus;
      syncFallback.promotedToVerified = promotedToVerified;
      if (promotionSkippedReason) {
        syncFallback.promotionSkippedReason = promotionSkippedReason;
      }
    }
    const mergedEventSlug = memTargetEvent?.slug || targetEvent.slug || targetEventId;
    return {
      success: true,
      targetEventId,
      eventSlug: mergedEventSlug,
      claimsAddedCount: actualAddedCount,
      verificationStatus: resultingStatus,
      promotedToVerified,
      ...(promotionSkippedReason ? { promotionSkippedReason } : {}),
    };
  })();

  return asAsyncResult(executionPromise, syncFallback);
}

export function rejectCandidate(candidateId: string, reason: string, editorName = "Senior Historical Editor") {
  const store = getRelationalStore();
  const db = getDb();

  const syncCandidate = store.candidateEvents.find((c) => c.id === candidateId);
  const syncFallback: { success: boolean; error?: string } = !syncCandidate
    ? { success: false, error: "Candidate not found" }
    : syncCandidate.status !== "pending"
    ? { success: false, error: `Candidate is already ${syncCandidate.status} and cannot be rejected again` }
    : { success: true };

  const executionPromise = (async () => {
    const candidate = await resolveCandidateRecord(candidateId, store, db);
    if (!candidate) return { success: false, error: "Candidate not found" };

    if (candidate.status !== "pending") {
      return {
        success: false,
        error: `Candidate is already ${candidate.status} and cannot be rejected again`,
      };
    }

    if (db) {
      try {
        await db.transaction(async (tx) => {
          // Claim pending candidate atomically (Codex Issue 5)
          const updateResult = await tx
            .update(schema.candidateEvents)
            .set({ status: "rejected", rejectionReason: reason })
            .where(
              and(
                eq(schema.candidateEvents.id, candidateId),
                eq(schema.candidateEvents.status, "pending")
              )
            )
            .returning({ id: schema.candidateEvents.id });

          if (updateResult.length === 0) {
            throw new Error("Candidate was already reviewed or claimed by another editor");
          }

          await tx.insert(schema.reviewDecisions).values({
            candidateId,
            decision: "rejected",
            decidedBy: editorName,
            notes: reason,
          });

          await recordAuditEventInTransaction(
            tx,
            "reviewed-rejected",
            "REW-REV-MANUAL-REJECT",
            {
              candidateId,
              reason,
              rejectedBy: editorName,
            },
            undefined,
            candidateId
          );
        });
      } catch (err) {
        console.error("Live DB transaction failed on rejectCandidate:", err);
        return { success: false, error: err instanceof Error ? err.message : "Database transaction failed" };
      }
    }

    const memCand = store.candidateEvents.find((c) => c.id === candidateId);
    if (memCand) {
      memCand.status = "rejected";
      memCand.rejectionReason = reason;
    }
    candidate.status = "rejected";
    candidate.rejectionReason = reason;

    const recordRejectionAudit = db ? recordAuditEventStoreOnly : recordAuditEvent;
    await recordRejectionAudit(
      "reviewed-rejected",
      "REW-REV-MANUAL-REJECT",
      {
        candidateId,
        reason,
        rejectedBy: editorName,
      },
      undefined,
      candidateId
    );

    return { success: true };
  })();

  return asAsyncResult(executionPromise, syncFallback);
}

export function ingestSampleCandidateStream(editorActor = "Autonomous Ingestion Adapter") {
  const store = getRelationalStore();
  const db = getDb();
  const uniqueSuffix = crypto.randomUUID();
  const candidateId = `cand-stream-${uniqueSuffix}`;
  const fingerprint = `fp_geneva_arms_control_${crypto.createHash("sha256").update(uniqueSuffix).digest("hex").slice(0, 16)}`;

  const sampleCandidate = {
    id: candidateId,
    fingerprint,
    suggestedTitle: "Trilateral Diplomatic Consultations on Regional Security Framework",
    suggestedDate: "2013-11-14",
    suggestedPlace: "Palais des Nations, Geneva",
    suggestedParticipants: JSON.stringify([
      { name: "Benjamin Netanyahu", role: "Prime Minister" },
      { name: "John Kerry", role: "U.S. Secretary of State" },
    ]),
    primarySourceTier: "tier-a",
    assignedLane: "auto-publish",
    duplicateMatchId: null,
    duplicateSimilarity: 0.11,
    status: "pending",
    rejectionReason: null,
    createdAt: new Date(),
    rawExtraction: JSON.stringify({
      summary: "High-level bilateral diplomatic consultation convened at the UN European Headquarters to review compliance parameters, regional security guarantees, and telemetry verification.",
      eventType: "bilateral-meeting",
      venue: "Palais des Nations",
      city: "Geneva",
      country: "Switzerland",
      sourceId: "src-un-geneva-press-2013",
      sourceTitle: "United Nations Information Service Geneva Press Record",
      sourcePublisher: "United Nations Secretariat",
      sourceTier: "tier-a",
      claims: [
        {
          subjectMention: "Benjamin Netanyahu",
          claimType: "presence",
          statement: "Convened with international delegation members at the Palais des Nations diplomatic hall.",
          claimedTime: "2013-11-14T14:00:00Z",
          claimedVenue: "Palais des Nations",
          supportingExcerpt: "Official protocol communique issued by the UN Information Service in Geneva.",
        },
        {
          subjectMention: "Benjamin Netanyahu",
          claimType: "statement",
          statement: "Emphasized strict verification benchmarks for regional non-proliferation enforcement.",
          supportingExcerpt: "'Any credible agreement must require complete dismantlement of enrichment centrifuges.'",
        },
      ],
      participants: [
        { name: "Benjamin Netanyahu", role: "Prime Minister of Israel" },
        { name: "John Kerry", role: "U.S. Secretary of State" },
      ],
    }),
  };

  const syncFallback: { success: boolean; candidateId: string; sampleCandidate: typeof sampleCandidate; error?: string } = {
    success: true,
    candidateId,
    sampleCandidate,
  };

  const executionPromise = (async () => {
    if (db) {
      try {
        await db.insert(schema.candidateEvents).values({
          id: sampleCandidate.id,
          fingerprint: sampleCandidate.fingerprint,
          suggestedTitle: sampleCandidate.suggestedTitle,
          suggestedDate: sampleCandidate.suggestedDate,
          suggestedPlace: sampleCandidate.suggestedPlace,
          suggestedParticipants: sampleCandidate.suggestedParticipants,
          primarySourceTier: sampleCandidate.primarySourceTier,
          assignedLane: sampleCandidate.assignedLane,
          duplicateMatchId: sampleCandidate.duplicateMatchId,
          duplicateSimilarity: sampleCandidate.duplicateSimilarity,
          status: sampleCandidate.status,
          rejectionReason: sampleCandidate.rejectionReason,
          rawExtraction: sampleCandidate.rawExtraction,
          createdAt: sampleCandidate.createdAt,
        });

        await recordAuditEvent(
          "discovered",
          "INGEST-STREAM-SAMPLE",
          {
            candidateId,
            trigger: "stream_demonstration",
            injectedBy: editorActor,
            timestamp: new Date().toISOString(),
          },
          undefined,
          candidateId
        );
      } catch (err) {
        console.error("Live DB insertion failed on ingestSampleCandidateStream:", err);
        if (process.env.NODE_ENV === "production") {
          return {
            success: false,
            candidateId,
            sampleCandidate,
            error: `Failed to persist sample candidate stream to database: ${err instanceof Error ? err.message : String(err)}`,
          };
        }
      }
    }

    store.candidateEvents.unshift(sampleCandidate);

    if (!db) {
      await recordAuditEvent(
        "discovered",
        "INGEST-STREAM-SAMPLE",
        {
          candidateId,
          trigger: "stream_demonstration",
          injectedBy: editorActor,
          timestamp: new Date().toISOString(),
        },
        undefined,
        candidateId
      );
    }

    return {
      success: true,
      candidateId,
      sampleCandidate,
    };
  })();

  return asAsyncResult(executionPromise, syncFallback);
}

/**
 * Re-evaluates an existing provisional event against all linked sources and recorded
 * HTTP fetch proofs, promoting it to "verified" once a linked Tier-A primary source
 * satisfies isQualifyingPrimaryVerificationSource.
 */
export async function verifyEvent(
  eventId: string,
  editorName = "Senior Historical Editor",
  dbOverride?: ReturnType<typeof getDb>
): Promise<{
  success: boolean;
  eventId?: string;
  eventSlug?: string;
  verificationStatus?: string;
  verifiedBySourceId?: string;
  confidenceScore?: number;
  alreadyVerified?: boolean;
  isInternalError?: boolean;
  error?: string;
}> {
  const store = getRelationalStore();
  const db = dbOverride !== undefined ? dbOverride : getDb();

  if (db) {
    try {
      let txResult: {
        success: boolean;
        eventId?: string;
        eventSlug?: string;
        verificationStatus?: string;
        verifiedBySourceId?: string;
        confidenceScore?: number;
        alreadyVerified?: boolean;
        isInternalError?: boolean;
        error?: string;
      } = { success: false, error: "Event not found" };

      await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${eventId}))`);
        const [evt] = await tx
          .select({
            id: schema.events.id,
            slug: schema.events.slug,
            title: schema.events.title,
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
            verificationStatus: schema.events.verificationStatus,
            confidenceScore: schema.events.confidenceScore,
            updatedAtText: sql<string>`${schema.events.updatedAt}::text`,
          })
          .from(schema.events)
          .where(eq(schema.events.id, eventId))
          .for("update");

        if (!evt) {
          txResult = { success: false, error: "Event not found" };
          return;
        }
        if (evt.verificationStatus === "verified") {
          txResult = {
            success: true,
            eventId: evt.id,
            eventSlug: evt.slug,
            verificationStatus: "verified",
            confidenceScore: evt.confidenceScore ?? undefined,
            alreadyVerified: true,
          };
          return;
        }
        if (evt.verificationStatus !== "provisional") {
          txResult = {
            success: false,
            eventId: evt.id,
            eventSlug: evt.slug,
            verificationStatus: evt.verificationStatus,
            error: `Event has status "${evt.verificationStatus}" and cannot be automatically verified`,
          };
          return;
        }

        let targetVenueName: string | null = null;
        let targetCityName: string | null = null;
        if (evt.placeId) {
          const [placeRow] = await tx
            .select({ venue: schema.places.venue, city: schema.places.city })
            .from(schema.places)
            .where(eq(schema.places.id, evt.placeId));
          targetVenueName = placeRow?.venue || null;
          targetCityName = placeRow?.city || null;
        }
        if (evt.venueId && !targetVenueName) {
          const [venueRow] = await tx
            .select({ name: schema.venues.name })
            .from(schema.venues)
            .where(eq(schema.venues.id, evt.venueId));
          targetVenueName = venueRow?.name || null;
        }
        const participantRows = await tx
          .select({
            notes: schema.eventPeople.notes,
            displayName: schema.people.displayName,
            canonicalName: schema.people.canonicalName,
          })
          .from(schema.eventPeople)
          .leftJoin(schema.people, eq(schema.eventPeople.personId, schema.people.id))
          .where(eq(schema.eventPeople.eventId, eventId));
        const corroborationTarget = {
          title: evt.title,
          startDate: evt.startDate,
          endDate: evt.endDate ?? null,
          temporalPrecision: evt.temporalPrecision ?? null,
          localStartTime: evt.localStartTime ?? null,
          localEndTime: evt.localEndTime ?? null,
          utcStartTime: evt.utcStartTime ?? null,
          utcEndTime: evt.utcEndTime ?? null,
          utcOffsetSeconds: evt.utcOffsetSeconds ?? null,
          venue: targetVenueName,
          subvenue: evt.subvenue || null,
          city: targetCityName,
          participants: participantRows
            .filter((r) => r.notes !== "merged-candidate-mismatch")
            .map((r) => ({ name: r.displayName || r.canonicalName || null })),
        };

        const linkedSources = await tx
          .select({
            id: schema.sources.id,
            tier: schema.sources.tier,
            sourceType: schema.sources.sourceType,
            url: schema.sources.url,
            archiveUrl: schema.sources.archiveUrl,
            verificationEligible: schema.eventSources.verificationEligible,
            verificationRejectionReason: schema.eventSources.verificationRejectionReason,
          })
          .from(schema.eventSources)
          .innerJoin(schema.sources, eq(schema.eventSources.sourceId, schema.sources.id))
          .where(eq(schema.eventSources.eventId, eventId));

        if (linkedSources.length === 0) {
          txResult = {
            success: false,
            eventId: evt.id,
            eventSlug: evt.slug,
            verificationStatus: "provisional",
            error: "No linked Tier-A primary source has verified HTTP fetch provenance",
          };
          return;
        }

        const fetchRows = await tx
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
          .where(inArray(schema.sourceFetches.sourceId, linkedSources.map((s) => s.id)));

        const qualifyingSource = linkedSources.find((src) => {
          // Never allow recheck to override an explicit event-identity conflict rejection
          if (isHardVerificationRejectionReason(src.verificationRejectionReason)) return false;
          return fetchRows
            .filter((f) => f.sourceId === src.id)
            .some(
              (f) =>
                isQualifyingPrimaryVerificationSource(src, [f]) &&
                fetchedDocumentCorroboratesCandidate(f, corroborationTarget, null, {
                  requireExplicitTemporalSupport:
                    src.verificationRejectionReason === CORPUS_OCCURRENCE_INVALIDATED_REASON,
                })
            );
        });
        if (!qualifyingSource) {
          txResult = {
            success: false,
            eventId: evt.id,
            eventSlug: evt.slug,
            verificationStatus: "provisional",
            error: "No linked Tier-A primary source has a verified HTTP fetch corroborating this event",
          };
          return;
        }

        const promotedConfidence = Math.max(evt.confidenceScore ?? 0, 0.98);
        const updated = await tx
          .update(schema.events)
          .set({
            verificationStatus: "verified",
            confidenceScore: promotedConfidence,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.events.id, eventId),
              eq(schema.events.verificationStatus, "provisional"),
              eq(schema.events.title, evt.title),
              eq(schema.events.startDate, evt.startDate),
              evt.endDate == null ? isNull(schema.events.endDate) : eq(schema.events.endDate, evt.endDate),
              evt.temporalPrecision == null
                ? isNull(schema.events.temporalPrecision)
                : eq(schema.events.temporalPrecision, evt.temporalPrecision),
              evt.localStartTime == null
                ? isNull(schema.events.localStartTime)
                : eq(schema.events.localStartTime, evt.localStartTime),
              evt.localEndTime == null
                ? isNull(schema.events.localEndTime)
                : eq(schema.events.localEndTime, evt.localEndTime),
              evt.utcStartTime == null
                ? isNull(schema.events.utcStartTime)
                : eq(schema.events.utcStartTime, evt.utcStartTime),
              evt.utcEndTime == null
                ? isNull(schema.events.utcEndTime)
                : eq(schema.events.utcEndTime, evt.utcEndTime),
              evt.utcOffsetSeconds == null
                ? isNull(schema.events.utcOffsetSeconds)
                : eq(schema.events.utcOffsetSeconds, evt.utcOffsetSeconds),
              evt.placeId === null ? isNull(schema.events.placeId) : eq(schema.events.placeId, evt.placeId),
              evt.venueId === null ? isNull(schema.events.venueId) : eq(schema.events.venueId, evt.venueId),
              evt.subvenue === null ? isNull(schema.events.subvenue) : eq(schema.events.subvenue, evt.subvenue),
              evt.updatedAtText == null
                ? isNull(schema.events.updatedAt)
                : sql`${schema.events.updatedAt}::text = ${evt.updatedAtText}`,
              sql`EXISTS (SELECT 1 FROM public.event_sources es WHERE es.event_id = ${eventId} AND es.source_id = ${qualifyingSource.id} AND (es.verification_rejection_reason IS NULL OR es.verification_rejection_reason = ${CORPUS_OCCURRENCE_INVALIDATED_REASON}))`
            )
          )
          .returning({ id: schema.events.id });

        if (updated.length > 0) {
          if (
            !qualifyingSource.verificationEligible ||
            qualifyingSource.verificationRejectionReason === CORPUS_OCCURRENCE_INVALIDATED_REASON
          ) {
            await tx
              .update(schema.eventSources)
              .set({ verificationEligible: true, verificationRejectionReason: null })
              .where(
                and(
                  eq(schema.eventSources.eventId, eventId),
                  eq(schema.eventSources.sourceId, qualifyingSource.id),
                  or(
                    isNull(schema.eventSources.verificationRejectionReason),
                    eq(schema.eventSources.verificationRejectionReason, CORPUS_OCCURRENCE_INVALIDATED_REASON)
                  )
                )
              );
          }

          await recordAuditEventInTransaction(
            tx,
            "reviewed-verified",
            "REW-REV-VERIFY-EVENT",
            {
              eventId,
              verifiedBy: editorName,
              sourceId: qualifyingSource.id,
              previousVerificationStatus: "provisional",
              verificationStatus: "verified",
              confidenceScore: promotedConfidence,
            },
            eventId
          );
          txResult = {
            success: true,
            eventId,
            eventSlug: evt.slug,
            verificationStatus: "verified",
            verifiedBySourceId: qualifyingSource.id,
            confidenceScore: promotedConfidence,
          };
        } else {
          txResult = {
            success: false,
            eventId,
            eventSlug: evt.slug,
            verificationStatus: evt.verificationStatus,
            error: "Event verification state changed concurrently",
          };
        }
      });

      if (txResult.success && !txResult.alreadyVerified) {
        const memEvt = store.events.find((e) => e.id === eventId);
        if (memEvt) {
          memEvt.verificationStatus = "verified";
          memEvt.confidenceScore = txResult.confidenceScore ?? Math.max(memEvt.confidenceScore ?? 0, 0.98);
          memEvt.updatedAt = new Date();
        }
        recordAuditEventStoreOnly(
          "reviewed-verified",
          "REW-REV-VERIFY-EVENT",
          {
            eventId,
            verifiedBy: editorName,
            sourceId: txResult.verifiedBySourceId,
            previousVerificationStatus: "provisional",
            verificationStatus: "verified",
            confidenceScore: txResult.confidenceScore,
          },
          eventId
        );
      }

      return txResult;
    } catch (err) {
      console.error("Live DB transaction failed on verifyEvent:", err);
      return {
        success: false,
        isInternalError: true,
        error: err instanceof Error ? err.message : "Database transaction failed",
      };
    }
  }

  const memEvt = store.events.find((e) => e.id === eventId);
  if (!memEvt) {
    return { success: false, error: "Event not found" };
  }
  if (memEvt.verificationStatus === "verified") {
    return {
      success: true,
      eventId: memEvt.id,
      eventSlug: memEvt.slug,
      verificationStatus: "verified",
      confidenceScore: memEvt.confidenceScore ?? undefined,
      alreadyVerified: true,
    };
  }
  if (memEvt.verificationStatus !== "provisional") {
    return {
      success: false,
      eventId: memEvt.id,
      eventSlug: memEvt.slug,
      verificationStatus: memEvt.verificationStatus,
      error: `Event has status "${memEvt.verificationStatus}" and cannot be automatically verified`,
    };
  }

  const memPlace = memEvt.placeId ? store.places.find((p) => p.id === memEvt.placeId) : undefined;
  const memCorroborationTarget = {
    title: memEvt.title,
    startDate: memEvt.startDate,
    endDate: memEvt.endDate ?? null,
    temporalPrecision: memEvt.temporalPrecision ?? null,
    localStartTime: memEvt.localStartTime ?? null,
    localEndTime: memEvt.localEndTime ?? null,
    utcStartTime: memEvt.utcStartTime ?? null,
    utcEndTime: memEvt.utcEndTime ?? null,
    utcOffsetSeconds: memEvt.utcOffsetSeconds ?? null,
    venue: memPlace?.venue || null,
    subvenue: memEvt.subvenue || null,
    city: memPlace?.city || null,
    participants: (memEvt.participants || [])
      .filter((ep) => !ep.fromMismatchedMerge)
      .map((ep) => ({ name: ep.name || null })),
  };
  const rejectedSourceIds = new Set(memEvt.verificationRejectedSourceIds || []);
  const memRequireExplicitTemporalSupport = rejectedSourceIds.has(CORPUS_OCCURRENCE_INVALIDATED_REASON);
  const candidateSourceIds = Array.from(
    new Set([...(memEvt.sourceIds || []), ...(memEvt.verificationEligibleSourceIds || [])])
  ).filter((sid) => !rejectedSourceIds.has(sid) && sid !== CORPUS_OCCURRENCE_INVALIDATED_REASON);

  const qualifyingSource = candidateSourceIds
    .map((sid) => store.sources.find((s) => s.id === sid))
    .find((src) => {
      if (!src) return false;
      const fetches = (store.sourceFetches || []).filter((f) => f.sourceId === src.id);
      return fetches.some(
        (f) =>
          isQualifyingPrimaryVerificationSource(src, [f]) &&
          fetchedDocumentCorroboratesCandidate(f, memCorroborationTarget, null, {
            requireExplicitTemporalSupport: memRequireExplicitTemporalSupport,
          })
      );
    });

  if (!qualifyingSource) {
    return {
      success: false,
      eventId,
      eventSlug: memEvt.slug,
      verificationStatus: "provisional",
      error: "No linked Tier-A primary source has a verified HTTP fetch corroborating this event",
    };
  }
  if (!Array.isArray(memEvt.verificationEligibleSourceIds)) {
    memEvt.verificationEligibleSourceIds = [];
  }
  if (!memEvt.verificationEligibleSourceIds.includes(qualifyingSource.id)) {
    memEvt.verificationEligibleSourceIds.push(qualifyingSource.id);
  }

  const promotedConfidence = Math.max(memEvt.confidenceScore ?? 0, 0.98);
  memEvt.verificationStatus = "verified";
  memEvt.confidenceScore = promotedConfidence;
  memEvt.updatedAt = new Date();

  await recordAuditEvent(
    "reviewed-verified",
    "REW-REV-VERIFY-EVENT",
    {
      eventId,
      verifiedBy: editorName,
      sourceId: qualifyingSource.id,
      previousVerificationStatus: "provisional",
      verificationStatus: "verified",
      confidenceScore: promotedConfidence,
    },
    eventId
  );

  return {
    success: true,
    eventId,
    eventSlug: memEvt.slug,
    verificationStatus: "verified",
    verifiedBySourceId: qualifyingSource.id,
    confidenceScore: promotedConfidence,
  };
}


