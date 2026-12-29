import { getDb } from "@/lib/db/client";
import * as schema from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { processCandidateEvent } from "@/lib/ingestion/pipeline";
import { fetchSourceLocator, normalizeHttpLocator } from "@/lib/ingestion/source-verification";
import type { RawEvidenceItem, SourceFetchResult } from "@/lib/ingestion/types";
import { people, sources, events } from "../archive/legacy-data/rewind";

export function createSourceFetchCoordinator(
  fetchFn: (url: string) => Promise<SourceFetchResult | null> = (url) => fetchSourceLocator(url),
  maxAttemptsPerLocator = 2,
  maxRetainedEntryBodyBytes = 256 * 1024,
  maxTotalRetainedBodyBytes = 4 * 1024 * 1024
) {
  const successBySourceId = new Map<string, SourceFetchResult>();
  const successByLocator = new Map<string, SourceFetchResult>();
  const failureAttemptsByLocator = new Map<string, number>();
  const lastNon2xxByLocator = new Map<string, SourceFetchResult>();
  const recordedFailures = new Set<string>();
  const failures: Array<{ sourceId: string; url: string; reason: string }> = [];

  let requestsAttempted = 0;
  let succeededCount = 0;
  let failedCount = 0;
  let cacheHits = 0;
  let retainedBodyBytes = 0;

  function compactFetchForCache(res: SourceFetchResult, allowBodyRetention: boolean): SourceFetchResult {
    const compactBase: SourceFetchResult = {
      requestedUrl: res.requestedUrl,
      url: res.url,
      httpStatus: res.httpStatus,
      sha256: res.sha256,
      contentType: res.contentType,
      fetchedAt: res.fetchedAt,
    };
    if (!allowBodyRetention || typeof res.rawContent !== "string") {
      return compactBase;
    }
    const bodyBytes = Buffer.byteLength(res.rawContent, "utf8");
    if (
      bodyBytes <= maxRetainedEntryBodyBytes &&
      retainedBodyBytes + bodyBytes <= maxTotalRetainedBodyBytes
    ) {
      retainedBodyBytes += bodyBytes;
      return { ...compactBase, rawContent: res.rawContent };
    }
    return { ...compactBase, bodyOmittedForMemory: true };
  }

  async function acquire(sourceId: string, url: string): Promise<SourceFetchResult | null> {
    const locatorKey = normalizeHttpLocator(url) || url.trim();
    const cachedSuccess = successBySourceId.get(sourceId) || successByLocator.get(locatorKey);
    if (cachedSuccess) {
      cacheHits++;
      if (cachedSuccess.bodyOmittedForMemory && !cachedSuccess.rawContent) {
        const db = getDb();
        if (db && cachedSuccess.sha256) {
          try {
            const [persisted] = await db
              .select({ rawContent: schema.sourceFetches.rawContent })
              .from(schema.sourceFetches)
              .where(
                and(
                  eq(schema.sourceFetches.sourceId, sourceId),
                  eq(schema.sourceFetches.sha256, cachedSuccess.sha256)
                )
              )
              .limit(1);
            if (persisted?.rawContent) {
              return { ...cachedSuccess, rawContent: persisted.rawContent, bodyOmittedForMemory: false };
            }
          } catch {
            // Fall through to bounded HTTP recovery attempt
          }
        }
        const priorRecoveryAttempts = failureAttemptsByLocator.get(locatorKey) || 0;
        if (priorRecoveryAttempts >= maxAttemptsPerLocator) {
          return cachedSuccess;
        }
        requestsAttempted++;
        const refetched = await fetchFn(url);
        if (refetched && refetched.httpStatus >= 200 && refetched.httpStatus < 300) {
          if (typeof refetched.rawContent === "string") {
            succeededCount++;
            return refetched;
          }
          // Successful 2xx large-body response does not consume failure retry budget
          return refetched;
        }
        failureAttemptsByLocator.set(locatorKey, priorRecoveryAttempts + 1);
        failedCount++;
        const recoveryReason = refetched
          ? `HTTP ${refetched.httpStatus} (body-recovery refetch)`
          : "connection or read failure / timeout (body-recovery refetch)";
        const recoveryReportKey = `${sourceId}::${locatorKey}::${recoveryReason}`;
        if (!recordedFailures.has(recoveryReportKey)) {
          recordedFailures.add(recoveryReportKey);
          failures.push({
            sourceId,
            url: refetched?.url || url,
            reason: recoveryReason,
          });
        }
      }
      return cachedSuccess;
    }

    const priorAttempts = failureAttemptsByLocator.get(locatorKey) || 0;
    if (priorAttempts >= maxAttemptsPerLocator) {
      cacheHits++;
      return lastNon2xxByLocator.get(locatorKey) || null;
    }

    requestsAttempted++;
    const result = await fetchFn(url);

    if (result && result.httpStatus >= 200 && result.httpStatus < 300) {
      succeededCount++;
      const cachedEntry = compactFetchForCache(result, true);
      successBySourceId.set(sourceId, cachedEntry);
      successByLocator.set(locatorKey, cachedEntry);
      return result;
    }

    failureAttemptsByLocator.set(locatorKey, priorAttempts + 1);
    failedCount++;
    const reason = result ? `HTTP ${result.httpStatus}` : "connection or read failure / timeout";
    const reportKey = `${sourceId}::${locatorKey}::${reason}`;
    if (!recordedFailures.has(reportKey)) {
      recordedFailures.add(reportKey);
      failures.push({
        sourceId,
        url: result?.url || url,
        reason,
      });
    }
    if (result) {
      lastNon2xxByLocator.set(locatorKey, compactFetchForCache(result, false));
      console.warn(
        `⚠️ Non-2xx source fetch (${result.httpStatus}) for "${sourceId}" (${result.url}); retaining fetch observation for audit.`
      );
    } else {
      console.warn(`⚠️ Source fetch failed for "${sourceId}" (${url}); continuing ingestion without fetch proof.`);
    }
    return result;
  }

  return {
    acquire,
    getStats: () => ({
      requestsAttempted,
      succeededCount,
      failedCount,
      cacheHits,
      retainedBodyBytes,
      failures,
    }),
  };
}

if (typeof (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile === "function") {
  try {
    (process as unknown as { loadEnvFile: (path?: string) => void }).loadEnvFile(".env.local");
  } catch {}
  try {
    (process as unknown as { loadEnvFile: (path?: string) => void }).loadEnvFile();
  } catch {}
}

async function runIngestion() {
  console.log("=================================================");
  console.log("REWiND Forensic Ingestion Pipeline Runner");
  console.log("=================================================");

  const db = getDb();
  if (!db) {
    console.error("❌ Live database client is not available. Please verify DATABASE_URL.");
    process.exit(1);
  }

  console.log(" Connected to live Supabase PostgreSQL.");

  // 1. Initialize Coverage Programmes
  console.log("\n📦 1. Seeding Coverage Programmes...");
  const programmeValues = [
    {
      id: "prog-heads-of-government",
      name: "Heads of Government & Prime Ministers",
      description: "Official public timeline coverage of recognized national Prime Ministers and Heads of Government.",
      criteria: "Hold recognized national Head of Government mandate",
      autoQualify: true,
      isActive: true,
    },
    {
      id: "prog-senior-diplomats",
      name: "Foreign Ministers & Senior Diplomats",
      description: "Coverage of bilateral treaties, multilateral summits, and diplomatic envoys.",
      criteria: "Credentialed treaty signatory or special envoy",
      autoQualify: false,
      isActive: true,
    },
    {
      id: "prog-religious-leaders",
      name: "Major Religious Authorities",
      description: "Coverage of Chief Rabbis, Papal delegations, and major denominational heads.",
      criteria: "Recognized titular leader of major denomination",
      autoQualify: false,
      isActive: true,
    },
  ];

  for (const prog of programmeValues) {
    await db.insert(schema.coverageProgrammes).values(prog).onConflictDoNothing();
  }
  console.log(" Coverage programmes initialized.");

  // 2. Seed Base People Catalog as published entities
  console.log(`\n👤 2. Initializing ${people.length} People Catalog entries...`);
  for (const p of people) {
    const personId = p.id;
    const nameLower = p.name.toLowerCase();
    let classification = "diplomat";
    let programmeId = "prog-senior-diplomats";
    let nationality = "Israel";

    if (nameLower.includes("clinton") || nameLower.includes("trump") || nameLower.includes("biden") || nameLower.includes("bush")) {
      classification = "head-of-state";
      programmeId = "prog-heads-of-government";
      nationality = "United States";
    } else if (nameLower.includes("netanyahu") || nameLower.includes("rabin") || nameLower.includes("peres") || nameLower.includes("sharon") || nameLower.includes("olmert") || nameLower.includes("barak")) {
      classification = "politician";
      programmeId = "prog-heads-of-government";
      nationality = "Israel";
    } else if (nameLower.includes("arafat") || nameLower.includes("abbas")) {
      classification = "head-of-state";
      programmeId = "prog-heads-of-government";
      nationality = "State of Palestine";
    } else if (nameLower.includes("hussein") || nameLower.includes("abdullah")) {
      classification = "monarch";
      programmeId = "prog-heads-of-government";
      nationality = "Jordan";
    } else if (nameLower.includes("mubarak") || nameLower.includes("sadat")) {
      classification = "head-of-state";
      programmeId = "prog-heads-of-government";
      nationality = "Egypt";
    } else if (nameLower.includes("schneerson")) {
      classification = "religious-leader";
      programmeId = "prog-religious-leaders";
      nationality = "United States";
    }

    await db
      .insert(schema.people)
      .values({
        id: personId,
        slug: p.slug,
        canonicalName: p.name,
        displayName: p.name,
        birthDate: p.birth || null,
        deathDate: p.death || null,
        datePrecision: "exact-day",
        nationality,
        primaryRole: p.description,
        classification,
        notabilityBasis: p.description,
        programmeId,
        isLiving: !p.death,
        monitoringPriority: "normal",
        publicationStatus: "published",
        summary: p.description,
      })
      .onConflictDoNothing();

    // Insert canonical aliases
    await db
      .insert(schema.personAliases)
      .values([
        { personId, alias: p.name, aliasType: "canonical" },
        { personId, alias: p.slug, aliasType: "slug" },
      ])
      .onConflictDoNothing();
  }
  console.log(" People catalog initialized.");

  // 3. Process Events through Ingestion Pipeline
  console.log(`\n🚀 3. Processing ${events.length} Historical Events through Forensic Ingestion Pipeline...`);
  const shouldFetchSources = process.argv.includes("--fetch-sources");
  const sourcesMap = new Map(sources.map((s) => [s.id, s]));

  let publishedCount = 0;
  let candidateCount = 0;
  let mergedCount = 0;
  let failedCount = 0;
  const fetchCoordinator = createSourceFetchCoordinator();

  for (let i = 0; i < events.length; i++) {
    const rawEvt = events[i];
    const primarySourceId = rawEvt.sourceIds?.[0];
    if (!primarySourceId || !sourcesMap.has(primarySourceId)) {
      console.warn(
        `⚠️ Skipping event "${rawEvt.eventName}" (${rawEvt.startDate}): sourceId "${primarySourceId || "none"}" is missing from sources dataset.`
      );
      failedCount++;
      continue;
    }
    const src = sourcesMap.get(primarySourceId)!;

    let sourceTier: "tier-a" | "tier-b" | "tier-c" | "tier-d" = "tier-c";
    if (
      src.classification === "primary" ||
      src.sourceType === "official-record" ||
      src.sourceType === "transcript" ||
      src.sourceType === "archive-video" ||
      src.sourceType === "archive-photo"
    ) {
      sourceTier = "tier-a";
    } else if (src.sourceType === "retrospective") {
      sourceTier = "tier-d";
    } else if (src.sourceType === "contemporary-report") {
      sourceTier = "tier-c";
    } else {
      sourceTier = "tier-c";
    }

    const sourceTypeMapping: Record<string, "official-transcript" | "broadcast-video" | "government-record" | "wire-report"> = {
      "official-record": "official-transcript",
      "archive-video": "broadcast-video",
      "archive-photo": "government-record",
      "transcript": "official-transcript",
      "contemporary-report": "wire-report",
      "retrospective": "wire-report",
    };

    const fetchResult = shouldFetchSources && src.url ? await fetchCoordinator.acquire(src.id, src.url) : null;
    const rawEvidence: RawEvidenceItem = {
      sourceId: src.id,
      sourceTitle: src.title,
      publisher: src.publisher,
      sourceType: sourceTypeMapping[src.sourceType] || "official-transcript",
      sourceTier,
      url: src.url || undefined,
      ...(fetchResult ? { fetchResult } : {}),
    };

    // Map Event Types
    let eventType: "bilateral-meeting" | "multilateral-summit" | "speech-plenary" | "press-conference" | "interview" | "official-visit" | "signing-ceremony" | "parliamentary-debate" | "historical-action" = "bilateral-meeting";
    const typesStr = (rawEvt.eventTypes || rawEvt.categories || []).join(" ").toLowerCase();
    if (typesStr.includes("press")) eventType = "press-conference";
    else if (typesStr.includes("speech") || typesStr.includes("address")) eventType = "speech-plenary";
    else if (typesStr.includes("interview")) eventType = "interview";
    else if (typesStr.includes("summit") || typesStr.includes("multilateral")) eventType = "multilateral-summit";
    else if (typesStr.includes("signing") || typesStr.includes("agreement")) eventType = "signing-ceremony";
    else if (typesStr.includes("election") || typesStr.includes("parliament") || typesStr.includes("knesset")) eventType = "parliamentary-debate";
    else if (typesStr.includes("visit") || typesStr.includes("diplomatic")) eventType = "official-visit";
    else if (typesStr.includes("action") || typesStr.includes("historical")) eventType = "historical-action";

    // Build discrete claims
    const claims = [];
    if (rawEvt.participants && rawEvt.participants.length > 0) {
      for (const part of rawEvt.participants) {
        claims.push({
          subjectMention: part.name,
          claimType: "presence" as const,
          statement: `${part.name} was documented in attendance at ${rawEvt.venueName || rawEvt.city} on ${rawEvt.startDate}.`,
          claimedTime: rawEvt.localStartTime || undefined,
          claimedVenue: rawEvt.venueName || undefined,
          supportingExcerpt: `Documented participant presence in archival record (${src.title}).`,
        });
      }
    } else {
      claims.push({
        subjectMention: "Benjamin Netanyahu",
        claimType: "presence" as const,
        statement: `Benjamin Netanyahu was documented present at ${rawEvt.venueName || rawEvt.city} on ${rawEvt.startDate}.`,
        claimedTime: rawEvt.localStartTime || undefined,
        claimedVenue: rawEvt.venueName || undefined,
        supportingExcerpt: `Documented event presence in official archive (${src.title}).`,
      });
    }

    // Build quotes
    const candidateQuotes = (rawEvt.quotes || []).map((q) => ({
      speaker: q.speaker,
      quote: q.text,
      context: `Verbatim statement during ${rawEvt.eventName}`,
    }));

    const candidate = {
      title: rawEvt.eventName,
      summary: rawEvt.summary,
      startDate: rawEvt.startDate,
      endDate: (rawEvt as { endDate?: string | null }).endDate || undefined,
      subvenue: (rawEvt as { subvenue?: string | null }).subvenue || undefined,
      temporalPrecision: rawEvt.datePrecision === "month" ? ("month" as const) : rawEvt.datePrecision === "year" ? ("year" as const) : ("exact-day" as const),
      eventType,
      venue: rawEvt.venueName || rawEvt.city,
      city: rawEvt.city,
      country: rawEvt.country,
      latitude: rawEvt.latitude !== null && rawEvt.latitude !== undefined ? rawEvt.latitude : undefined,
      longitude: rawEvt.longitude !== null && rawEvt.longitude !== undefined ? rawEvt.longitude : undefined,
      participants: (rawEvt.participants || [{ name: "Benjamin Netanyahu", role: "principal", presenceConfidence: "confirmed" }]).map((p) => ({
        name: p.name,
        role: (p.role === "secondary" ? "secondary" : p.role === "attendee" ? "attendee" : "principal") as "principal" | "secondary" | "attendee",
        presenceMode: "physical" as const,
      })),
      claims,
      quotes: candidateQuotes,
      hasSensitiveLegalMatters: false,
      involvesLivingPersonPrivateMovement: false,
      involvesMinors: false,
    };

    try {
      const result = await processCandidateEvent(candidate, rawEvidence);
      if (result.publishedEventId) {
        if (result.deduplication?.isDuplicate) {
          mergedCount++;
        } else {
          publishedCount++;
        }
      } else {
        candidateCount++;
      }
    } catch (err: unknown) {
      console.warn(`⚠️ Warning processing event "${rawEvt.eventName}" (${rawEvt.startDate}):`, (err as Error).message);
      failedCount++;
    }

    if ((i + 1) % 10 === 0 || i === events.length - 1) {
      console.log(`Processed ${i + 1}/${events.length} events...`);
    }
  }

  console.log("\n=================================================");
  console.log(" Ingestion Summary:");
  console.log(`- Auto-published new events: ${publishedCount}`);
  console.log(`- Merged evidence into existing events: ${mergedCount}`);
  console.log(`- Queued for review: ${candidateCount}`);
  console.log(`- Failed: ${failedCount}`);
  if (shouldFetchSources) {
    const fetchStats = fetchCoordinator.getStats();
    console.log(`- Source fetch requests attempted: ${fetchStats.requestsAttempted} (cache hits: ${fetchStats.cacheHits})`);
    console.log(`- Source fetches succeeded (2xx): ${fetchStats.succeededCount}`);
    console.log(`- Source fetches failed / non-2xx: ${fetchStats.failedCount}`);
    if (fetchStats.failures.length > 0) {
      for (const f of fetchStats.failures.slice(0, 10)) {
        console.warn(`  • ${f.sourceId} (${f.url}): ${f.reason}`);
      }
    }
  }
  console.log("=================================================");

  // Count current database rows
  const dbEvents = await db.select().from(schema.events);
  const dbPeople = await db.select().from(schema.people);
  const dbPlaces = await db.select().from(schema.places);
  const dbSources = await db.select().from(schema.sources);
  const dbClaims = await db.select().from(schema.claims);
  const dbQuotes = await db.select().from(schema.quotes);

  console.log("\n Live Database Row Counts in Supabase:");
  console.log(`- Events: ${dbEvents.length}`);
  console.log(`- People: ${dbPeople.length}`);
  console.log(`- Places: ${dbPlaces.length}`);
  console.log(`- Sources: ${dbSources.length}`);
  console.log(`- Claims: ${dbClaims.length}`);
  console.log(`- Quotes: ${dbQuotes.length}`);
  if (failedCount > 0) {
    console.error(`\n❌ Ingestion finished with ${failedCount} failures.`);
    process.exit(1);
  } else {
    console.log("\n Ingestion successfully finished!");
    process.exit(0);
  }
}

const isMainEntrypoint =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  process.argv[1].replace(/\\/g, "/").endsWith("scripts/run-forensic-ingestion.ts");

if (isMainEntrypoint) {
  runIngestion().catch((err) => {
    console.error("Ingestion failed:", err);
    process.exit(1);
  });
}
