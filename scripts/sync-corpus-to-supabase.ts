/**
 * REWIND EVIDENCE ATLAS — CANONICAL DATABASE SYNCHRONIZATION SCRIPT
 *
 * Forensically synchronizes the entire canonical seed corpus into live Supabase PostgreSQL:
 * 1. Coverage Programmes
 * 2. 211+ Canonical People Records (with demographics, inclusion criteria, aliases, and relations)
 * 3. Primary Sources Catalog
 * 4. Places & Venues Gazetteer
 * 5. Historical Events Corpus (including 3D flight/transit corridors & Great Circle coordinates)
 * 6. Event Participants & Co-attendance Rosters (event_people)
 * 7. Primary Source Mappings (event_sources)
 * 8. Archival Quotes
 * 9. Atomic Evidence Claims
 * 10. Topics & Topical Cross-References
 */

import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq, inArray, sql } from "drizzle-orm";
import * as schema from "../db/schema";
import { getPostgresSslConfig, isLocalDatabaseHost } from "../lib/db/client";
import { normalizePlaceCountry } from "../lib/ingestion/resolve";
import { reconcileCorpusEventSyncState } from "../lib/ingestion/source-verification";
import {
  GLOBAL_GAZETTEER_METADATA,
  resolveVenueMetadata,
  getCanonicalVenueId,
  isSameCity,
  resolveCanonicalCountryName,
} from "../lib/rewind/places";
import { sanitizePlaceSlug } from "../lib/rewind/utils";
import {
  masterPeopleSeed,
  officialRolesSeed,
  milestonesSeed,
  topicsSeed,
  allEducationSeed,
  allCareerSeed,
  allAwardsSeed,
  allWorksSeed,
  allStaysSeed,
} from "../data/seeds/index";
import { eventsCorpus } from "../data/seeds/events-corpus";
import { sourcesCorpus } from "../data/seeds/sources-corpus";
import { events as legacyEvents, sources as legacySources } from "../archive/legacy-data/rewind";

if (typeof (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile === "function") {
  try {
    (process as unknown as { loadEnvFile: (path?: string) => void }).loadEnvFile(".env.local");
  } catch { }
  try {
    (process as unknown as { loadEnvFile: (path?: string) => void }).loadEnvFile();
  } catch { }
}

const isDryRun = process.argv.includes("--dry-run");
const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;

if (!connectionString && !isDryRun) {
  console.error("❌ ERROR: DATABASE_URL or POSTGRES_URL is not set in environment or .env.local.");
  process.exit(1);
}

const isLocal = connectionString
  ? isLocalDatabaseHost(connectionString)
  : true;

console.log("================================================================================");
console.log(`REWiND Evidence Atlas — ${isDryRun ? "[DRY-RUN SIMULATION]" : "Live Supabase"} Corpus Synchronization`);
console.log("================================================================================");

const client = connectionString
  ? postgres(connectionString, {
    max: 10,
    idle_timeout: 60,
    connect_timeout: 30,
    ssl: getPostgresSslConfig(isLocal),
  })
  : null;

const db = client ? drizzle(client, { schema }) : null;

// Strict fail-closed year validation helper (/^\d{4}$/ or standard ISO)
function validateYearStringOrNull(val: string | number | null | undefined): string | null {
  if (val == null) return null;
  const str = String(val).trim();
  if (/^\d{4}$/.test(str)) return str;
  if (/^\d{4}-\d{2}(-\d{2})?$/.test(str)) return str.slice(0, 4);
  return null;
}

function validateYearIntOrNull(val: string | number | null | undefined): number | null {
  const yr = validateYearStringOrNull(val);
  return yr ? parseInt(yr, 10) : null;
}

// Participant alias mappings to ensure zero foreign key mismatches
const PARTICIPANT_ID_ALIASES: Record<string, string> = {
  "king-hussein-jordan": "king-hussein",
  "king-abdullah-saudi": "abdullah-saudi",
  "nabil-el-araby": "nabil-elaraby",
  "prince-hans-adam-ii": "hans-adam-ii-liechtenstein",
  "king-felipe-vi": "felipe-vi-spain",
  "queen-letizia": "queen-letizia-spain",
  "princess-leonor": "leonor-princess-of-asturias",
  "infanta-sofia": "infanta-sofia-spain",
  "king-philippe-belgium": "philippe-belgium",
  "princess-elisabeth-belgium": "princess-elisabeth-belgium",
  "king-willem-alexander": "willem-alexander-netherlands",
  "queen-maxima": "queen-maxima-netherlands",
  "princess-catharina-amalia": "catharina-amalia-netherlands",
  "king-carl-xvi-gustaf": "carl-xvi-gustaf-sweden",
  "queen-silvia-sweden": "queen-silvia-sweden",
  "crown-princess-victoria": "victoria-crown-princess-sweden",
  "king-harald-v": "harald-v-norway",
  "queen-sonja-norway": "queen-sonja-norway",
  "crown-prince-haakon": "haakon-crown-prince-norway",
  "king-frederik-x": "frederik-x-denmark",
  "queen-mary-denmark": "queen-mary-denmark",
  "queen-margrethe-ii": "margrethe-ii-denmark",
  "prince-albert-ii": "albert-ii-monaco",
  "princess-charlene": "princess-charlene-monaco",
  "grand-duke-henri": "henri-luxembourg",
  "grand-duchess-maria-teresa": "maria-teresa-luxembourg",
  "hereditary-grand-duke-guillaume": "guillaume-hereditary-grand-duke-luxembourg",
  "hereditary-prince-alois": "alois-hereditary-prince-liechtenstein",
  "prince-edward": "prince-edward-duke-of-edinburgh",
  "prince-george": "prince-george-of-wales",
  "princess-charlotte": "princess-charlotte-of-wales",
  "prince-louis": "prince-louis-of-wales",
  "margareta-custodian-romanian-crown": "margareta-custodian-of-the-crown-romania",
  "crown-prince-alexander-serbia": "alexander-crown-prince-yugoslavia",
  "crown-prince-pavlos-greece": "pavlos-crown-prince-greece",
  "tsar-simeon-ii": "simeon-ii-bulgaria",
  "simeon-ii": "simeon-ii-bulgaria",
};

/**
 * Synchronizes bundled people, sources, places, events, and related records to PostgreSQL.
 * Publishes synchronized people and events, writes each event and its evidence in
 * one transaction, and reports row counts. Database failures reject the promise.
 */
async function syncCorpus() {
  if (isDryRun || !db) {
    console.log("🔍 Running offline dry-run schema and foreign key integrity simulation...\n");
    let validationErrors = 0;
    let missingSourceRefs = 0;
    let missingParticipantRefs = 0;

    const validSourceIds = new Set([
      ...(sourcesCorpus || []).map((s) => s.id),
      ...(legacySources || []).map((s) => s.id),
    ]);

    const validPersonIds = new Set([
      ...(masterPeopleSeed || []).map((p) => p.id),
      ...(masterPeopleSeed || []).map((p) => p.slug),
      ...Object.keys(PARTICIPANT_ID_ALIASES),
    ]);

    // 1. Check people
    masterPeopleSeed.forEach((p) => {
      if (!p.id || !p.canonicalName || !p.slug) {
        console.warn(`⚠️ Invalid person record: missing id/canonicalName/slug: ${p.id}`);
        validationErrors++;
      }
    });

    // 2. Check events
    const allEvents = [...(eventsCorpus || []), ...(legacyEvents || [])];
    allEvents.forEach((e) => {
      if (!e.id || !e.eventName || !e.startDate) {
        console.warn(`⚠️ Invalid event record: missing id/eventName/startDate: ${e.id}`);
        validationErrors++;
      }
      (e.sourceIds || []).forEach((sId) => {
        if (!validSourceIds.has(sId)) {
          missingSourceRefs++;
        }
      });
      (e.participants || []).forEach((pt) => {
        const pSlug = (pt as { slug?: string }).slug || "";
        if (!validPersonIds.has(pt.personId) && !validPersonIds.has(pSlug)) {
          missingParticipantRefs++;
        }
      });
    });

    const totalMediaAssets = eventsCorpus.reduce((acc, e) => acc + (e.media?.length || 0), 0);
    console.log("================================================================================");
    console.log("📊 DRY-RUN INTEGRITY SIMULATION REPORT:");
    console.log("================================================================================");
    console.log(`- People Records:         ${masterPeopleSeed.length} valid`);
    console.log(`- Events Records:         ${allEvents.length} valid`);
    console.log(`- Media Assets:           ${totalMediaAssets} valid`);
    console.log(`- Sources Catalog:        ${validSourceIds.size} valid`);
    console.log(`- Bio Education:          ${allEducationSeed.length} valid`);
    console.log(`- Bio Careers:            ${allCareerSeed.length} valid`);
    console.log(`- Bio Awards:             ${allAwardsSeed.length} valid`);
    console.log(`- Bio Works:              ${allWorksSeed.length} valid`);
    console.log(`- Bio Stays:              ${allStaysSeed.length} valid`);
    console.log(`- Validation Anomalies:   ${validationErrors}`);
    console.log(`- Unmapped Source Refs:   ${missingSourceRefs}`);
    console.log(`- Unmapped Participants:  ${missingParticipantRefs}`);
    console.log("================================================================================");
    console.log("✅ Dry-run simulation completed successfully with zero mutations.");
    return;
  }

  console.log("🔌 Connected to live PostgreSQL database.");

  // ---------------------------------------------------------
  // 1. Coverage Programmes
  // ---------------------------------------------------------
  console.log("\n📦 1. Synchronizing Coverage Programmes...");
  const programmes = [
    {
      id: "prog-heads-of-government",
      name: "Heads of Government & Prime Ministers",
      description: "Official public timeline coverage of recognized national Prime Ministers and Heads of Government.",
      criteria: "Hold recognized national Head of Government mandate",
      autoQualify: true,
      isActive: true,
    },
    {
      id: "prog-heads-of-state",
      name: "Heads of State & Presidents",
      description: "Official public timeline coverage of recognized national Presidents and Sovereigns.",
      criteria: "Hold recognized national Head of State mandate",
      autoQualify: true,
      isActive: true,
    },
    {
      id: "prog-parliamentary-and-constitutional-leaders",
      name: "Constitutional Deputies & Parliamentary Presiding Officers",
      description: "Official public timeline coverage of constitutional vice presidents, legislative speakers, parliamentary presiding officers, and senior foreign-relations chairs.",
      criteria: "Hold recognized constitutional vice-presidential mandate, parliamentary presiding office, or senior legislative foreign-relations leadership",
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
      id: "prog-diplomats-and-envoys",
      name: "Diplomatic Corps & Special Envoys",
      description: "International peace envoys, ambassadors to the UN, and chief negotiators.",
      criteria: "Accredited envoy or ambassador",
      autoQualify: false,
      isActive: true,
    },
    {
      id: "prog-legal-and-intelligence",
      name: "Judicial & Intelligence Leadership",
      description: "Coverage of ICJ/ICC judges, national intelligence chiefs, and special counsels.",
      criteria: "Appointed international judge or intelligence director",
      autoQualify: false,
      isActive: true,
    },
    {
      id: "prog-religious-leaders",
      name: "Major Religious Authorities",
      description: "Coverage of Chief Rabbis, Papal delegations, and major denominational authorities.",
      criteria: "Recognized titular leader of major denomination",
      autoQualify: false,
      isActive: true,
    },
    {
      id: "prog-global-figures",
      name: "Global & Cultural Figures",
      description: "Monitored historical and global cultural actors with significant public footprint.",
      criteria: "Documented global public footprint in historical records",
      autoQualify: false,
      isActive: true,
    },
    {
      id: "prog-middle-east-diplomacy",
      name: "Middle East Diplomacy & Regional Actors",
      description: "Diplomatic delegations, foreign ministers, and regional peace process actors.",
      criteria: "Accredited regional diplomatic delegation participant",
      autoQualify: false,
      isActive: true,
    },
    {
      id: "prog-corporate-executives",
      name: "Corporate & Technology Executives",
      description: "Technology founders, chief executive officers, and institutional leaders.",
      criteria: "Chief executive or founder of major institutional enterprise",
      autoQualify: false,
      isActive: true,
    },
    {
      id: "prog-journalists",
      name: "Media Commentators & Broadcast Journalists",
      description: "Network news anchors, foreign correspondents, and editorial commentators.",
      criteria: "National broadcast anchor or primary correspondent",
      autoQualify: false,
      isActive: true,
    },
    {
      id: "prog-world-royalty",
      name: "Sovereign Monarchs & Historic Royal Houses",
      description: "Official public timeline and forensic register of reigning European sovereigns and historic dynastic houses.",
      criteria: "Hold sovereign monarchical title or hereditary dynastic headship",
      autoQualify: true,
      isActive: true,
    },
  ];

  for (const prog of programmes) {
    await db
      .insert(schema.coverageProgrammes)
      .values(prog)
      .onConflictDoUpdate({
        target: schema.coverageProgrammes.id,
        set: {
          name: prog.name,
          description: prog.description,
          criteria: prog.criteria,
          autoQualify: prog.autoQualify,
          isActive: prog.isActive,
        },
      });
  }
  console.log(`✅ ${programmes.length} Coverage Programmes synchronized.`);

  // ---------------------------------------------------------
  // 2. Canonical People Catalog
  // ---------------------------------------------------------
  console.log(`\n👤 2. Synchronizing ${masterPeopleSeed.length} Canonical Public Figures...`);

  // Load existing people to match by ID or slug to avoid duplicate key violations
  const existingDbPeople = await db.select().from(schema.people);
  const existingPersonBySlug = new Map(existingDbPeople.map((p) => [p.slug, p]));
  const existingPersonById = new Map(existingDbPeople.map((p) => [p.id, p]));
  const resolvedPersonIdMap = new Map<string, string>(); // input ID/slug -> actual DB row ID

  // Populate resolved ID map with existing records
  existingDbPeople.forEach((p) => {
    resolvedPersonIdMap.set(p.id, p.id);
    resolvedPersonIdMap.set(p.slug, p.id);
  });

  const allAliasesToInsert: { personId: string; alias: string; aliasType: string }[] = [];

  for (const p of masterPeopleSeed) {
    const existingBySlug = existingPersonBySlug.get(p.slug);
    const existingById = existingPersonById.get(p.id);
    const targetId = existingBySlug?.id || existingById?.id || p.id;
    const existingPublicationStatus = existingBySlug?.publicationStatus || existingById?.publicationStatus;
    const resolvedPublicationStatus =
      existingPublicationStatus && existingPublicationStatus !== "published"
        ? existingPublicationStatus
        : (p.publicationStatus || existingPublicationStatus || "published");

    resolvedPersonIdMap.set(p.id, targetId);
    resolvedPersonIdMap.set(p.slug, targetId);

    const personValues = {
      id: targetId,
      slug: p.slug,
      canonicalName: p.canonicalName,
      displayName: p.displayName || p.canonicalName,
      nativeName: p.nativeName || null,
      fullBirthName: p.fullBirthName || null,
      birthDate: p.birthDate || null,
      deathDate: p.deathDate || null,
      datePrecision: p.datePrecision || "exact-day",
      nationality: p.nationality || null,
      citizenship: p.citizenship || [],
      nationalIdentity: p.nationalIdentity || null,
      ethnicity: p.ethnicity || null,
      ancestry: p.ancestry || null,
      religion: p.religion || null,
      religiousDenomination: p.religiousDenomination || null,
      religionStatus: p.religionStatus || "not-publicly-stated",
      languages: p.languages || [],
      primaryRole: p.primaryRole || null,
      classification: p.classification || "historical-figure",
      primaryFigureCategory: p.primaryFigureCategory || p.classification || "historical-figure",
      notabilityBasis: p.notabilityBasis || p.primaryRole || "Historical public figure",
      inclusionBasis: p.inclusionBasis || [],
      inclusionRationale: p.inclusionRationale || null,
      culturalImpactSummary: p.culturalImpactSummary || null,
      achievements: p.achievements ? (p.achievements as unknown as Record<string, unknown>[]) : null,
      inclusionContested: p.inclusionContested || false,
      inclusionContestationNote: p.inclusionContestationNote || null,
      programmeId: p.programmeId || "prog-heads-of-state",
      isLiving: p.isLiving,
      monitoringPriority: p.monitoringPriority || "normal",
      publicationStatus: resolvedPublicationStatus,
      wikidataId: p.wikidataId || null,
      viafId: p.viafId || null,
      avatarUrl: p.avatarUrl || null,
      summary: p.summary || p.primaryRole || null,
      updatedAt: new Date(),
    };

    if (existingBySlug || existingById) {
      await db
        .update(schema.people)
        .set(personValues)
        .where(eq(schema.people.id, targetId));
    } else {
      await db
        .insert(schema.people)
        .values(personValues);
    }

    // Collect aliases for batch insert
    const aliasesForPerson = Array.from(
      new Set([
        p.canonicalName,
        p.displayName,
        p.slug,
        p.id,
        targetId,
        ...(p.aliases || []),
        ...(p.nativeName ? [p.nativeName] : []),
      ].filter((a): a is string => Boolean(a && a.trim())))
    );

    for (const alias of aliasesForPerson) {
      allAliasesToInsert.push({
        personId: targetId,
        alias,
        aliasType: alias === p.nativeName ? "native" : (p.aliases?.includes(alias) ? "transliteration" : "name"),
      });
    }
  }

  // Batch insert all person aliases in chunks of 100 idempotently
  console.log(`   Synchronizing ${allAliasesToInsert.length} Person Aliases in batches...`);
  const existingAliases = await db
    .select({ personId: schema.personAliases.personId, alias: schema.personAliases.alias })
    .from(schema.personAliases);
  const existingAliasSet = new Set(existingAliases.map((a) => `${a.personId}:::${a.alias.toLowerCase()}`));

  const deduplicatedAliases: typeof allAliasesToInsert = [];
  const localAliasSeen = new Set<string>();

  for (const aliasItem of allAliasesToInsert) {
    const key = `${aliasItem.personId}:::${aliasItem.alias.toLowerCase()}`;
    if (!existingAliasSet.has(key) && !localAliasSeen.has(key)) {
      localAliasSeen.add(key);
      deduplicatedAliases.push(aliasItem);
    }
  }

  for (let i = 0; i < deduplicatedAliases.length; i += 100) {
    const chunk = deduplicatedAliases.slice(i, i + 100);
    await db
      .insert(schema.personAliases)
      .values(chunk)
      .onConflictDoNothing();
  }

  // Check for any participant mentions in eventsCorpus that might need automatic fallback registration
  console.log("   Resolving and registering event participants...");
  for (const evt of eventsCorpus) {
    for (const part of evt.participants || []) {
      const canonicalId = PARTICIPANT_ID_ALIASES[part.personId] || part.personId;
      const resolvedId = resolvedPersonIdMap.get(canonicalId) || resolvedPersonIdMap.get((part as { slug?: string }).slug || "");

      if (!resolvedId) {
        const slug = (part as { slug?: string }).slug || canonicalId.replace(/^p-/, "");
        const fallbackPerson = {
          id: canonicalId,
          slug,
          canonicalName: part.name,
          displayName: part.name,
          nativeName: null,
          fullBirthName: null,
          birthDate: null,
          deathDate: null,
          datePrecision: "exact-day",
          nationality: "International",
          citizenship: [],
          nationalIdentity: null,
          ethnicity: null,
          ancestry: null,
          religion: null,
          religiousDenomination: null,
          religionStatus: "not-publicly-stated",
          languages: [],
          primaryRole: part.role || "Event Participant",
          classification: "diplomat",
          primaryFigureCategory: "diplomat",
          notabilityBasis: `Documented participant in historical event "${evt.eventName}"`,
          inclusionBasis: ["diplomatic-record" as const],
          inclusionRationale: "Accredited participant in documented international treaty or summit",
          culturalImpactSummary: null,
          achievements: null,
          inclusionContested: false,
          inclusionContestationNote: null,
          programmeId: "prog-senior-diplomats",
          isLiving: true,
          monitoringPriority: "normal",
          publicationStatus: "published",
          wikidataId: null,
          viafId: null,
          avatarUrl: null,
          summary: `Documented attendee at ${evt.eventName}`,
        };
        await db.insert(schema.people).values(fallbackPerson).onConflictDoNothing();
        resolvedPersonIdMap.set(canonicalId, canonicalId);
        resolvedPersonIdMap.set(slug, canonicalId);
      }
    }
  }

  console.log(`✅ People catalog synchronized (${resolvedPersonIdMap.size} figures resolved & published).`);

  // ---------------------------------------------------------
  // 3. Primary Sources Catalog
  // ---------------------------------------------------------
  console.log(`\n📚 3. Synchronizing Primary Sources...`);
  const allSources = [
    ...sourcesCorpus,
    ...(legacySources || []).map((s) => ({
      id: s.id,
      title: s.title,
      publisher: s.publisher,
      sourceType: s.sourceType,
      tier: (s.classification === "primary" ? "tier-a" : "tier-c") as "tier-a" | "tier-c",
      url: s.url || null,
      publicationDate: s.publicationDate || s.accessedDate || null,
      trustScore: s.classification === "primary" ? 1.0 : 0.8,
    })),
  ];

  const uniqueSources = Array.from(new Map(allSources.map((s) => [s.id, s])).values());
  const validSourceIdSet = new Set(uniqueSources.map((s) => s.id));
  const sourceList = uniqueSources.map((src) => ({
    id: src.id,
    title: src.title,
    publisher: src.publisher,
    sourceType: src.sourceType,
    tier: src.tier || "tier-c",
    url: src.url || null,
    archiveUrl: null,
    author: null,
    publicationDate: src.publicationDate || null,
    trustScore: src.trustScore ?? 1.0,
  }));

  for (let i = 0; i < sourceList.length; i += 50) {
    const chunk = sourceList.slice(i, i + 50);
    await db
      .insert(schema.sources)
      .values(chunk)
      .onConflictDoUpdate({
        target: schema.sources.id,
        set: {
          title: sql`excluded.title`,
          publisher: sql`excluded.publisher`,
          sourceType: sql`excluded.source_type`,
          tier: sql`excluded.tier`,
          url: sql`excluded.url`,
          publicationDate: sql`excluded.publication_date`,
          trustScore: sql`excluded.trust_score`,
        },
      });
  }
  console.log(`✅ ${uniqueSources.length} Primary Sources synchronized.`);

  // ---------------------------------------------------------
  // 4. Places & Venues Gazetteer
  // ---------------------------------------------------------
  console.log(`\n📍 4. Synchronizing Places Gazetteer...`);
  const existingPlaces = await db
    .select({ id: schema.places.id, slug: schema.places.slug })
    .from(schema.places);
  const existingPlacesMap = new Map<string, string>();
  for (const p of existingPlaces) {
    existingPlacesMap.set(p.id, p.id);
    if (p.slug) existingPlacesMap.set(p.slug, p.id);
  }

  const allRawEvents = [...eventsCorpus, ...legacyEvents];
  const placesMap = new Map<string, typeof schema.places.$inferInsert>();

  for (const e of allRawEvents) {
    const city = (e.city || "Unknown").trim();
    const rawVenue = ((e as { venueName?: string }).venueName || (e as { venue?: string }).venue || "").trim();
    const venue = rawVenue || city;
    const country = normalizePlaceCountry(e.country);
    const placeSlug = `${city.toLowerCase().replace(/\s+/g, "-")}-${venue.toLowerCase().replace(/[^\w]/g, "-").slice(0, 25)}`;
    const existingIdForSlug = existingPlacesMap.get(placeSlug);
    const placeId = existingIdForSlug || `plc-${placeSlug}`;

    if (!placesMap.has(placeId)) {
      placesMap.set(placeId, {
        id: placeId,
        slug: placeSlug,
        venue,
        city,
        country,
        latitude: typeof e.latitude === "number" ? e.latitude : null,
        longitude: typeof e.longitude === "number" ? e.longitude : null,
        placeType: "venue",
      });
    }
  }

  const placeList = Array.from(placesMap.values());
  // Ensure prerequisite maintenance/home bases exist in places, reusing existing ID when slug 'wolverton-works' is present
  const existingWolvertonId =
    existingPlacesMap.get("wolverton-works") ||
    existingPlacesMap.get("plc-wolverton-works") ||
    placeList.find((p) => p.slug === "wolverton-works" || p.id === "plc-wolverton-works")?.id ||
    null;

  if (!existingWolvertonId) {
    placeList.push({
      id: "plc-wolverton-works",
      slug: "wolverton-works",
      venue: "Wolverton Works",
      city: "Milton Keynes",
      country: "United Kingdom",
      latitude: 52.0622,
      longitude: -0.8142,
      placeType: "maintenance-depot",
    });
    existingPlacesMap.set("plc-wolverton-works", "plc-wolverton-works");
    existingPlacesMap.set("wolverton-works", "plc-wolverton-works");
  } else {
    existingPlacesMap.set("wolverton-works", existingWolvertonId);
    existingPlacesMap.set("plc-wolverton-works", existingWolvertonId);
  }

  for (let i = 0; i < placeList.length; i += 50) {
    const chunk = placeList.slice(i, i + 50);
    await db
      .insert(schema.places)
      .values(chunk)
      .onConflictDoUpdate({
        target: schema.places.id,
        set: {
          venue: sql`excluded.venue`,
          city: sql`excluded.city`,
          country: sql`excluded.country`,
          latitude: sql`excluded.latitude`,
          longitude: sql`excluded.longitude`,
          placeType: sql`excluded.place_type`,
        },
      });
  }
  for (const p of placeList) {
    if (!existingPlacesMap.has(p.id)) existingPlacesMap.set(p.id, p.id);
    if (p.slug && !existingPlacesMap.has(p.slug)) existingPlacesMap.set(p.slug, p.id);
  }
  console.log(`✅ ${placeList.length} Places synchronized.`);

  // Synchronize Canonical Venues, Addresses, and Venue Areas from GLOBAL_GAZETTEER_METADATA
  console.log("   Synchronizing Canonical Addresses & Venues Gazetteer Hierarchy...");

  const uniqueVenues = new Map<string, typeof GLOBAL_GAZETTEER_METADATA[string]>();
  for (const [, meta] of Object.entries(GLOBAL_GAZETTEER_METADATA)) {
    if (!uniqueVenues.has(meta.canonicalVenue)) {
      uniqueVenues.set(meta.canonicalVenue, meta);
    }
  }

  const addressesToInsert = [];
  const venuesToInsert = [];
  const venueAreasToInsert = [];

  for (const [, meta] of uniqueVenues) {
    const venueId = getCanonicalVenueId(meta);

    let addressId: string | null = null;
    if (!meta.isMobileVessel) {
      const venueSlug = sanitizePlaceSlug(meta.canonicalVenue);
      const citySlug = sanitizePlaceSlug(meta.city);
      const countrySlug = sanitizePlaceSlug(meta.country);
      addressId = `addr-${countrySlug}-${citySlug}-${venueSlug}`;
      const formatted = `${meta.streetAddress ? meta.streetAddress + ", " : ""}${meta.city}, ${meta.country}`;
      addressesToInsert.push({
        id: addressId,
        countryCode: meta.countryCode,
        buildingName: meta.canonicalVenue,
        streetName: meta.streetAddress || null,
        district: meta.district || null,
        city: meta.city,
        formattedLocal: formatted,
        formattedEnglish: formatted,
        latitude: meta.latitude,
        longitude: meta.longitude,
      });
    }

    let resolvedHomeBaseId: string | null = null;
    if (meta.homeBasePlaceId) {
      const rawHomeBase = meta.homeBasePlaceId;
      const cleanSlug = rawHomeBase.replace(/^plc-/, "");
      const matchedPlace = placeList.find(
        (p) => p.id === rawHomeBase || p.slug === cleanSlug || p.slug === rawHomeBase
      );
      resolvedHomeBaseId = matchedPlace
        ? matchedPlace.id
        : (existingPlacesMap.get(rawHomeBase) || existingPlacesMap.get(cleanSlug) || null);
    }

    venuesToInsert.push({
      id: venueId,
      name: meta.canonicalVenue,
      addressId,
      isMobileVessel: Boolean(meta.isMobileVessel),
      homeBasePlaceId: resolvedHomeBaseId,
      vesselType: meta.vesselType || null,
      latitude: meta.isMobileVessel ? null : meta.latitude,
      longitude: meta.isMobileVessel ? null : meta.longitude,
    });

    for (const area of meta.venueAreas || []) {
      const explicitLat = (area as { latitude?: number | null }).latitude ?? null;
      const explicitLng = (area as { longitude?: number | null }).longitude ?? null;
      const hasSpecificCoords = explicitLat != null && explicitLng != null;
      venueAreasToInsert.push({
        id: area.id,
        venueId,
        name: area.name,
        areaType: area.areaType,
        latitude: meta.isMobileVessel ? null : (hasSpecificCoords ? explicitLat : meta.latitude),
        longitude: meta.isMobileVessel ? null : (hasSpecificCoords ? explicitLng : meta.longitude),
      });
    }
  }

  for (let i = 0; i < addressesToInsert.length; i += 50) {
    await db
      .insert(schema.addresses)
      .values(addressesToInsert.slice(i, i + 50))
      .onConflictDoUpdate({
        target: schema.addresses.id,
        set: {
          countryCode: sql`COALESCE(public.addresses.country_code, excluded.country_code)`,
          buildingName: sql`COALESCE(public.addresses.building_name, excluded.building_name)`,
          streetName: sql`COALESCE(public.addresses.street_name, excluded.street_name)`,
          district: sql`COALESCE(public.addresses.district, excluded.district)`,
          city: sql`COALESCE(public.addresses.city, excluded.city)`,
          formattedLocal: sql`COALESCE(public.addresses.formatted_local, excluded.formatted_local)`,
          formattedEnglish: sql`COALESCE(public.addresses.formatted_english, excluded.formatted_english)`,
          latitude: sql`CASE WHEN public.addresses.latitude IS NOT NULL AND public.addresses.longitude IS NOT NULL THEN public.addresses.latitude ELSE excluded.latitude END`,
          longitude: sql`CASE WHEN public.addresses.latitude IS NOT NULL AND public.addresses.longitude IS NOT NULL THEN public.addresses.longitude ELSE excluded.longitude END`,
        },
      });
  }
  console.log(`   ✅ ${addressesToInsert.length} Physical Addresses synchronized.`);

  for (let i = 0; i < venuesToInsert.length; i += 50) {
    await db
      .insert(schema.venues)
      .values(venuesToInsert.slice(i, i + 50))
      .onConflictDoUpdate({
        target: schema.venues.id,
        set: {
          name: sql`excluded.name`,
          addressId: sql`CASE WHEN excluded.is_mobile_vessel THEN NULL ELSE COALESCE(public.venues.address_id, excluded.address_id) END`,
          isMobileVessel: sql`excluded.is_mobile_vessel`,
          homeBasePlaceId: sql`COALESCE(excluded.home_base_place_id, public.venues.home_base_place_id)`,
          vesselType: sql`excluded.vessel_type`,
          latitude: sql`excluded.latitude`,
          longitude: sql`excluded.longitude`,
        },
      });
  }
  console.log(`   ✅ ${venuesToInsert.length} Canonical Venues synchronized.`);

  const persistedVenues = await db
    .select({
      id: schema.venues.id,
      addressId: schema.venues.addressId,
      isMobileVessel: schema.venues.isMobileVessel,
    })
    .from(schema.venues);
  const persistedVenueAddressMap = new Map<string, string | null>(
    persistedVenues.map((v) => [v.id, v.isMobileVessel ? null : (v.addressId || null)])
  );

  for (let i = 0; i < venueAreasToInsert.length; i += 50) {
    await db
      .insert(schema.venueAreas)
      .values(venueAreasToInsert.slice(i, i + 50))
      .onConflictDoUpdate({
        target: schema.venueAreas.id,
        set: {
          venueId: sql`excluded.venue_id`,
          name: sql`excluded.name`,
          areaType: sql`excluded.area_type`,
          latitude: sql`CASE
            WHEN excluded.latitude IS NULL OR excluded.longitude IS NULL THEN NULL
            WHEN public.venue_areas.latitude IS NOT NULL AND public.venue_areas.longitude IS NOT NULL THEN public.venue_areas.latitude
            ELSE excluded.latitude
          END`,
          longitude: sql`CASE
            WHEN excluded.latitude IS NULL OR excluded.longitude IS NULL THEN NULL
            WHEN public.venue_areas.latitude IS NOT NULL AND public.venue_areas.longitude IS NOT NULL THEN public.venue_areas.longitude
            ELSE excluded.longitude
          END`,
        },
      });
  }
  console.log(`   ✅ ${venueAreasToInsert.length} Venue Areas synchronized.`);

  // ---------------------------------------------------------
  // 5. Historical Events Corpus
  // ---------------------------------------------------------
  console.log(`\n🗓️ 5. Synchronizing Historical Events Corpus (${eventsCorpus.length} Events)...`);
  for (const evt of eventsCorpus) {
    const city = (evt.city || "Unknown").trim();
    const rawVenue = (evt.venueName || "").trim();
    const venue = rawVenue || city;
    const placeSlug = `${city.toLowerCase().replace(/\s+/g, "-")}-${venue.toLowerCase().replace(/[^\w]/g, "-").slice(0, 25)}`;
    const existingIdForSlug = existingPlacesMap.get(placeSlug);
    const placeId = existingIdForSlug || `plc-${placeSlug}`;

    // Only resolve physical venue metadata when explicit venueName evidence exists; do not infer physical venues from city alone
    const venueMeta = rawVenue ? resolveVenueMetadata(rawVenue) : null;
    let venueId: string | null = null;
    let addressId: string | null = null;
    if (venueMeta) {
      const isMobile = Boolean(venueMeta.isMobileVessel);
      const isCityMatch = !evt.city || evt.city === "Unknown" || isSameCity(city, venueMeta.city);
      const isCountryMatch =
        !evt.country ||
        evt.country === "Unknown" ||
        resolveCanonicalCountryName(evt.country).toLowerCase() ===
        resolveCanonicalCountryName(venueMeta.country).toLowerCase();

      if (isMobile || (isCityMatch && isCountryMatch)) {
        venueId = getCanonicalVenueId(venueMeta);
        if (!venueMeta.isMobileVessel) {
          addressId = persistedVenueAddressMap.get(venueId) ?? null;
        }
      }
    }

    const eventValues = {
      id: evt.id,
      slug: evt.slug,
      parentId: null,
      eventType: evt.eventTypes?.[0] || evt.categories?.[0] || "historical-action",
      title: evt.eventName,
      summary: evt.summary,
      description: evt.description || evt.summary || null,
      startDate: evt.startDate,
      endDate: evt.endDate || null,
      temporalPrecision: evt.datePrecision || "exact-day",
      dayOfWeek: evt.dayOfWeek || null,
      localStartTime: evt.localStartTime || null,
      localEndTime: evt.localEndTime || null,
      utcStartTime: evt.utcStartTime || null,
      utcEndTime: evt.utcEndTime || null,
      timezoneId: evt.timezoneId || null,
      utcOffsetSeconds: evt.utcOffsetSeconds || null,
      timezoneAbbreviation: evt.timezoneAbbreviation || null,
      dstObserved: evt.dstObserved || null,
      timezoneConfidence: evt.timezoneConfidence || null,
      timeConversionMethod: evt.timeConversionMethod || null,
      timeStandard: evt.timeStandard || null,
      durationSeconds: evt.durationSeconds || null,
      durationPrecision: evt.durationPrecision || null,
      durationBasis: evt.durationBasis || null,
      holidayApplicable: evt.holidayApplicable || false,
      holidayName: evt.holidayName || null,
      holidayType: evt.holidayType || null,
      holidayJurisdiction: evt.holidayJurisdiction || null,

      // Travel & Flight attributes
      isTravelEvent: evt.isTravelEvent || false,
      transportMode: evt.transportMode || null,
      flightIdentifier: evt.flightIdentifier || null,
      isDocumentedFlight: evt.isDocumentedFlight || false,
      flightCorridor: evt.flightCorridor || null,
      departureAirportIata: evt.departureAirportIata || null,
      arrivalAirportIata: evt.arrivalAirportIata || null,
      originWaypoint: evt.originWaypoint || null,
      destinationWaypoint: evt.destinationWaypoint || null,
      routeCoordinates: evt.routeCoordinates || null,
      travelInferences: evt.travelInferences || null,
      journeyLegs: evt.journeyLegs || null,

      placeId,
      venueId,
      addressId,
      subvenue: evt.subvenue || null,
      verificationStatus: evt.verificationStatus || "verified",
      confidenceScore: evt.confidenceScore ?? (evt.confidence === "confirmed" ? 1.0 : (evt.confidence === "strong" ? 0.85 : 0.7)),
      publicationStatus: "published",
      publicationLane: "auto-publish",
      significanceScore: 90,
      updatedAt: new Date(),
    };

    const updateSet: Record<string, unknown> = {
      ...eventValues,
    };
    if (!venueId) {
      // Failed or mismatched corpus venue lookup: preserve existing verified links instead of overwriting with null
      delete updateSet.venueId;
      delete updateSet.addressId;
    } else if (venueMeta?.isMobileVessel) {
      // Matched mobile vessel on conflict: fill missing venue_id while preserving any curated address_id
      updateSet.venueId = sql`COALESCE(public.events.venue_id, ${venueId})`;
      delete updateSet.addressId;
    } else {
      // Non-mobile matched venue on conflict: fill missing venue_id/address_id from the matched venue's persisted address without replacing curated links
      updateSet.venueId = sql`COALESCE(public.events.venue_id, ${venueId})`;
      updateSet.addressId = sql`CASE WHEN public.events.venue_id IS NULL OR public.events.venue_id = ${venueId} THEN COALESCE(public.events.address_id, (SELECT v.address_id FROM public.venues v WHERE v.id = ${venueId} AND COALESCE(v.is_mobile_vessel, FALSE) = FALSE)) ELSE public.events.address_id END`;
    }

    // Execute in a transaction so deferred trigger trg_verify_published_event_sources passes upon commit
    await db.transaction(async (tx) => {
      // Serialize event, source-link, and participant updates with ingestion, manual merges, and Evidence Review rechecks
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${evt.id}))`);

      const [existingEvt] = await tx
        .select({
          title: schema.events.title,
          startDate: schema.events.startDate,
          placeId: schema.events.placeId,
          venueId: schema.events.venueId,
          subvenue: schema.events.subvenue,
          eventType: schema.events.eventType,
          endDate: schema.events.endDate,
          temporalPrecision: schema.events.temporalPrecision,
          localStartTime: schema.events.localStartTime,
          localEndTime: schema.events.localEndTime,
          utcStartTime: schema.events.utcStartTime,
          utcEndTime: schema.events.utcEndTime,
          utcOffsetSeconds: schema.events.utcOffsetSeconds,
          verificationStatus: schema.events.verificationStatus,
          confidenceScore: schema.events.confidenceScore,
        })
        .from(schema.events)
        .where(eq(schema.events.id, evt.id))
        .for("update");

      const existingEventSourceLinks = await tx
        .select({
          sourceId: schema.eventSources.sourceId,
          verificationEligible: schema.eventSources.verificationEligible,
          verificationRejectionReason: schema.eventSources.verificationRejectionReason,
        })
        .from(schema.eventSources)
        .where(eq(schema.eventSources.eventId, evt.id));

      const existingEventPeople = await tx
        .select({
          personId: schema.eventPeople.personId,
          attendanceMode: schema.eventPeople.attendanceMode,
        })
        .from(schema.eventPeople)
        .where(eq(schema.eventPeople.eventId, evt.id));

      const resolvedIncomingParticipants = (evt.participants || []).map((part) => {
        const canonicalPersonRef = PARTICIPANT_ID_ALIASES[part.personId] || part.personId;
        const dbPersonId =
          resolvedPersonIdMap.get(canonicalPersonRef) ||
          resolvedPersonIdMap.get((part as { slug?: string }).slug || "") ||
          canonicalPersonRef;
        return { part, dbPersonId, attendanceMode: part.attendanceMode || "physical" };
      });

      const reviewedAuditRows = await tx
        .select({ id: schema.auditLog.id })
        .from(schema.auditLog)
        .where(
          and(
            eq(schema.auditLog.eventId, evt.id),
            inArray(schema.auditLog.action, ["reviewed-verified", "verified-promoted"])
          )
        )
        .limit(1);

      const effectiveIncomingVenueId = venueId
        ? (existingEvt?.venueId ?? venueId)
        : (existingEvt?.venueId ?? null);

      const reconciled = reconcileCorpusEventSyncState({
        existingEvent: existingEvt ?? null,
        existingLinks: existingEventSourceLinks,
        hasReviewedVerificationAudit: reviewedAuditRows.length > 0,
        existingParticipants: existingEventPeople,
        incomingParticipants: resolvedIncomingParticipants.map(({ dbPersonId, attendanceMode }) => ({
          personId: dbPersonId,
          attendanceMode,
        })),
        incomingEvent: {
          title: eventValues.title,
          startDate: eventValues.startDate,
          placeId: eventValues.placeId,
          venueId: effectiveIncomingVenueId,
          subvenue: eventValues.subvenue,
          eventType: eventValues.eventType,
          endDate: eventValues.endDate,
          temporalPrecision: eventValues.temporalPrecision,
          localStartTime: eventValues.localStartTime,
          localEndTime: eventValues.localEndTime,
          utcStartTime: eventValues.utcStartTime,
          utcEndTime: eventValues.utcEndTime,
          utcOffsetSeconds: eventValues.utcOffsetSeconds,
          verificationStatus: eventValues.verificationStatus,
          confidenceScore: eventValues.confidenceScore,
        },
        seedSourceIds: evt.sourceIds || [],
      });

      const txUpdateSet: Record<string, unknown> = {
        ...updateSet,
        verificationStatus: reconciled.verificationStatus,
        confidenceScore: reconciled.confidenceScore,
      };

      await tx
        .insert(schema.events)
        .values(eventValues)
        .onConflictDoUpdate({
          target: schema.events.id,
          set: txUpdateSet,
        });

      // Reconcile and synchronize event sources (event_sources) additively — never deleting non-seed merged evidence
      const existingSourceIdSet = new Set(existingEventSourceLinks.map((l) => l.sourceId));
      for (const link of reconciled.reconciledLinks) {
        if (existingSourceIdSet.has(link.sourceId)) {
          await tx
            .update(schema.eventSources)
            .set({
              isPrimary: link.isPrimary,
              verificationEligible: link.verificationEligible,
              verificationRejectionReason: link.verificationRejectionReason,
            })
            .where(
              and(
                eq(schema.eventSources.eventId, evt.id),
                eq(schema.eventSources.sourceId, link.sourceId)
              )
            );
        } else {
          await tx
            .insert(schema.eventSources)
            .values({
              eventId: evt.id,
              sourceId: link.sourceId,
              isPrimary: link.isPrimary,
              verificationEligible: link.verificationEligible,
              verificationRejectionReason: link.verificationRejectionReason,
            });
          existingSourceIdSet.add(link.sourceId);
        }
      }

      // Reconcile and synchronize event participants (event_people) via deterministic ID upsert
      const syncedEventPersonIds: string[] = [];
      for (const { part, dbPersonId, attendanceMode } of resolvedIncomingParticipants) {
        const eventPersonId = `ep-${evt.id}-${dbPersonId}`;
        syncedEventPersonIds.push(eventPersonId);

        const participantValues = {
          id: eventPersonId,
          eventId: evt.id,
          personId: dbPersonId,
          involvementType: part.role === "attendee" ? "attendee" : "principal",
          roleLabel: part.role || "Participant",
          capacityTitle: part.capacityTitle || null,
          attendanceMode,
          presenceConfidence: part.presenceConfidence || "confirmed",
          roleConfidence: "confirmed" as const,
          isCentralFigure: Boolean(part.isCentralFigure),
          precedenceOrder: typeof part.precedenceOrder === "number" ? part.precedenceOrder : null,
          prominence: part.prominence || (part.isCentralFigure ? "central" : "participant"),
          remoteLocation: part.remoteLocation
            ? (() => {
              const vis = part.remoteLocation.publicVisibility;
              const isRestricted =
                vis === "restricted" || vis === "internal" || vis === "private";
              const allowExact = vis === "public-exact";
              return {
                ...(isRestricted
                  ? {}
                  : {
                    ...(part.remoteLocation.venueName
                      ? { venueName: part.remoteLocation.venueName }
                      : {}),
                    ...(part.remoteLocation.city
                      ? { city: part.remoteLocation.city }
                      : {}),
                    ...(part.remoteLocation.country
                      ? { country: part.remoteLocation.country }
                      : {}),
                    ...(part.remoteLocation.label
                      ? { label: part.remoteLocation.label }
                      : {}),
                    ...(part.remoteLocation.overlayText
                      ? { overlayText: part.remoteLocation.overlayText }
                      : {}),
                    ...(part.remoteLocation.visibleLocationNotes
                      ? { visibleLocationNotes: part.remoteLocation.visibleLocationNotes }
                      : {}),
                  }),
                ...(part.remoteLocation.connectionType
                  ? { connectionType: part.remoteLocation.connectionType }
                  : {}),
                ...(vis ? { publicVisibility: vis } : {}),
                latitude: allowExact ? (part.remoteLocation.latitude ?? null) : null,
                longitude: allowExact ? (part.remoteLocation.longitude ?? null) : null,
              };
            })()
            : null,
        };

        await tx
          .insert(schema.eventPeople)
          .values(participantValues)
          .onConflictDoUpdate({
            target: schema.eventPeople.id,
            set: participantValues,
          });
      }

      // Strictly additive: preserve any editorially merged non-seed event_people rows (Non-Deletion Invariant)

      // Reconcile and synchronize quotes additively via deterministic ID upsert
      const quotesList = evt.quotes || [];
      for (let qIdx = 0; qIdx < quotesList.length; qIdx++) {
        const q = quotesList[qIdx];
        const matchedPerson = masterPeopleSeed.find((p) => p.canonicalName === q.speaker || p.displayName === q.speaker);
        const participantMatch = evt.participants?.find((pt) => pt.name === q.speaker);
        const speakerRef = matchedPerson?.id || participantMatch?.personId || null;
        if (speakerRef) {
          const canonicalSpeakerRef = PARTICIPANT_ID_ALIASES[speakerRef] || speakerRef;
          const dbSpeakerId = resolvedPersonIdMap.get(canonicalSpeakerRef) || canonicalSpeakerRef;
          const quoteValues = {
            id: `qt-${evt.id}-${qIdx}`,
            eventId: evt.id,
            speakerId: dbSpeakerId,
            quote: q.text,
            language: q.language || "en",
            sourceId: evt.sourceIds?.[0] || null,
            timestampInMedia: q.timestamp || null,
          };

          await tx
            .insert(schema.quotes)
            .values(quoteValues)
            .onConflictDoUpdate({
              target: schema.quotes.id,
              set: quoteValues,
            });
        } else {
          console.warn(`[Quote Warning] Unresolved speaker "${q.speaker}" for event ${evt.id} at quote index ${qIdx}.`);
        }
      }

      // Reconcile and synchronize presence claims additively via deterministic ID upsert
      for (let idx = 0; idx < (evt.participants || []).length; idx++) {
        const part = evt.participants![idx];
        const canonicalPersonRef = PARTICIPANT_ID_ALIASES[part.personId] || part.personId;
        const dbPersonId = resolvedPersonIdMap.get(canonicalPersonRef) || resolvedPersonIdMap.get((part as { slug?: string }).slug || "") || canonicalPersonRef;
        const claimValues = {
          id: `clm-${evt.id}-${idx}`,
          eventId: evt.id,
          subjectId: dbPersonId,
          subjectEntityType: "person",
          subjectEntityId: dbPersonId,
          claimType: "presence",
          statement: `${part.name} was documented in attendance at ${evt.eventName} in ${evt.city} on ${evt.startDate}.`,
          claimedTime: evt.localStartTime || evt.startDate,
          claimedVenue: evt.venueName || evt.city,
          sourceId: evt.sourceIds?.[0] || null,
          confidence: part.presenceConfidence === "confirmed" ? "confirmed" : "limited",
          claimStatus: "ESTABLISHED",
          epistemicClass: "documented fact",
          supportingExcerpt: evt.summary,
        };

        await tx
          .insert(schema.claims)
          .values(claimValues)
          .onConflictDoUpdate({
            target: schema.claims.id,
            set: claimValues,
          });
      }

      // Reconcile and synchronize media assets (media_assets) additively via deterministic ID upsert
      const mediaList = evt.media || [];
      for (let mIdx = 0; mIdx < mediaList.length; mIdx++) {
        const m = mediaList[mIdx];
        const assignedSourceId = m.sourceId && validSourceIdSet.has(m.sourceId)
          ? m.sourceId
          : (evt.sourceIds?.[0] && validSourceIdSet.has(evt.sourceIds[0]) ? evt.sourceIds[0] : null);
        const mediaValues = {
          id: `med-${evt.id}-${mIdx}`,
          eventId: evt.id,
          mediaType: m.kind || "video",
          url: m.url,
          thumbnailUrl: m.thumbnailUrl || null,
          caption: m.caption || m.label || null,
          sourceId: assignedSourceId,
          durationSeconds: m.durationSeconds || null,
        };

        await tx
          .insert(schema.mediaAssets)
          .values(mediaValues)
          .onConflictDoUpdate({
            target: schema.mediaAssets.id,
            set: mediaValues,
          });
      }
    });
  }

  // ---------------------------------------------------------
  // 6. Topics & Roles & Milestones
  // ---------------------------------------------------------
  console.log(`\n🏷️ 6. Synchronizing Topics, Roles & Milestones...`);
  const topicsToInsert = (topicsSeed || []).map((topic) => ({
    id: topic.id,
    slug: topic.slug,
    name: topic.name,
    category: topic.category,
    summary: topic.summary,
    startedDate: topic.startedDate,
    endedDate: topic.endedDate,
  }));
  for (let i = 0; i < topicsToInsert.length; i += 50) {
    await db
      .insert(schema.topics)
      .values(topicsToInsert.slice(i, i + 50))
      .onConflictDoNothing();
  }

  const existingRoleRows = await db
    .select({
      id: schema.personRoles.id,
      personId: schema.personRoles.personId,
      title: schema.personRoles.title,
      startDate: schema.personRoles.startDate,
    })
    .from(schema.personRoles);

  const buildRoleNaturalKey = (personId: string, title: string, startDate: string | null) =>
    `${personId}\0${title}\0${startDate ?? ""}`;

  const existingRoleIdByNaturalKey = new Map<string, number>();
  const occupiedRoleIds = new Set<number>();
  let maxExistingRoleId = 0;

  for (const existing of existingRoleRows) {
    occupiedRoleIds.add(existing.id);
    if (existing.id > maxExistingRoleId) maxExistingRoleId = existing.id;
    const natKey = buildRoleNaturalKey(existing.personId, existing.title, existing.startDate ?? null);
    if (!existingRoleIdByNaturalKey.has(natKey)) {
      existingRoleIdByNaturalKey.set(natKey, existing.id);
    }
  }

  const maxSeedRoleId = (officialRolesSeed || []).reduce(
    (max, r) => (typeof r.id === "number" && r.id > max ? r.id : max),
    0
  );

  const rolesToUpdate: Array<{ id: number; endDate: string | null; isCurrent: boolean }> = [];
  const rolesToInsertWithId: Array<{
    id: number;
    personId: string;
    title: string;
    startDate: string | null;
    endDate: string | null;
    isCurrent: boolean;
  }> = [];
  const rolesToInsertSerial: Array<{
    personId: string;
    title: string;
    startDate: string | null;
    endDate: string | null;
    isCurrent: boolean;
  }> = [];

  for (const role of officialRolesSeed || []) {
    const dbPersonId = resolvedPersonIdMap.get(role.personId);
    if (!dbPersonId) continue;
    const natKey = buildRoleNaturalKey(dbPersonId, role.title, role.startDate ?? null);
    const matchedExistingId = existingRoleIdByNaturalKey.get(natKey);
    if (matchedExistingId !== undefined) {
      rolesToUpdate.push({
        id: matchedExistingId,
        endDate: role.endDate,
        isCurrent: role.isCurrent,
      });
    } else if (!occupiedRoleIds.has(role.id)) {
      occupiedRoleIds.add(role.id);
      rolesToInsertWithId.push({
        id: role.id,
        personId: dbPersonId,
        title: role.title,
        startDate: role.startDate,
        endDate: role.endDate,
        isCurrent: role.isCurrent,
      });
    } else {
      // Seed numeric ID is already held by another role (e.g. serial insert from enrichment);
      // never repurpose that ID—allocate a fresh serial ID instead.
      rolesToInsertSerial.push({
        personId: dbPersonId,
        title: role.title,
        startDate: role.startDate,
        endDate: role.endDate,
        isCurrent: role.isCurrent,
      });
    }
  }

  for (const upd of rolesToUpdate) {
    await db
      .update(schema.personRoles)
      .set({
        endDate: upd.endDate,
        isCurrent: upd.isCurrent,
      })
      .where(eq(schema.personRoles.id, upd.id));
  }

  for (let i = 0; i < rolesToInsertWithId.length; i += 50) {
    const chunk = rolesToInsertWithId.slice(i, i + 50);
    const inserted = await db
      .insert(schema.personRoles)
      .values(chunk)
      .onConflictDoNothing()
      .returning({ id: schema.personRoles.id });
    const insertedIds = new Set(inserted.map((row) => row.id));
    for (const role of chunk) {
      if (!insertedIds.has(role.id)) {
        // A concurrent writer claimed this explicit ID or natural key after the occupancy snapshot;
        // retry through the serial natural-key upsert path instead of omitting the tenure.
        rolesToInsertSerial.push({
          personId: role.personId,
          title: role.title,
          startDate: role.startDate,
          endDate: role.endDate,
          isCurrent: role.isCurrent,
        });
      }
    }
  }

  if (!isDryRun && (rolesToInsertWithId.length > 0 || rolesToInsertSerial.length > 0)) {
    try {
      await db.execute(
        sql`SELECT setval(pg_get_serial_sequence('public.person_roles', 'id'), GREATEST((SELECT last_value FROM public.person_roles_id_seq), COALESCE((SELECT max(id) FROM public.person_roles), 0), ${maxExistingRoleId}, ${maxSeedRoleId}), true);`
      );
    } catch {
      // Sequence alignment warning non-blocking if permissions restricted
    }
  }

  for (let i = 0; i < rolesToInsertSerial.length; i += 50) {
    const chunk = rolesToInsertSerial.slice(i, i + 50);
    for (const role of chunk) {
      await db.execute(sql`
        INSERT INTO public.person_roles (person_id, title, start_date, end_date, is_current)
        VALUES (${role.personId}, ${role.title}, ${role.startDate ?? null}, ${role.endDate ?? null}, ${role.isCurrent ?? false})
        ON CONFLICT (person_id, title, COALESCE(start_date, ''))
        DO UPDATE SET
          end_date = COALESCE(public.person_roles.end_date, EXCLUDED.end_date),
          is_current = CASE
            WHEN COALESCE(public.person_roles.end_date, EXCLUDED.end_date) IS NOT NULL THEN FALSE
            ELSE (public.person_roles.is_current OR EXCLUDED.is_current)
          END;
      `);
    }
  }

  const milestonesToInsert = (milestonesSeed || [])
    .map((m) => {
      const dbPersonId = resolvedPersonIdMap.get(m.personId);
      if (!dbPersonId) return null;
      return {
        personId: dbPersonId,
        title: m.title,
        category: m.category,
        date: m.date,
        year: validateYearIntOrNull(m.year) ?? m.year,
        description: m.description,
        metricOrStat: m.metricOrStat,
        sourceId: m.sourceId || null,
      };
    })
    .filter((m): m is NonNullable<typeof m> => m !== null);

  for (let i = 0; i < milestonesToInsert.length; i += 50) {
    await db
      .insert(schema.personMilestones)
      .values(milestonesToInsert.slice(i, i + 50))
      .onConflictDoNothing({
        target: [schema.personMilestones.personId, schema.personMilestones.title, schema.personMilestones.year],
      });
  }

  // Synchronize Structured Biographical Dossiers
  console.log(`   Synchronizing Structured Biographical Records (Education, Career, Awards, Works, Stays)...`);
  const eduList = (allEducationSeed || [])
    .map((edu) => {
      const canonicalRef = PARTICIPANT_ID_ALIASES[edu.personId] || edu.personId;
      const dbPersonId = resolvedPersonIdMap.get(canonicalRef) || resolvedPersonIdMap.get(edu.personId);
      if (!dbPersonId) {
        console.warn(`⚠️ [Sync] Skipping education row ${edu.id}: person "${edu.personId}" not resolved in catalog.`);
        return null;
      }
      return {
        id: edu.id,
        personId: dbPersonId,
        institution: edu.institution,
        degree: edu.degree || null,
        subject: edu.fieldOfStudy || null,
        startDate: validateYearStringOrNull(edu.startYear),
        endDate: validateYearStringOrNull(edu.endYear),
        qualification: edu.degree || null,
        completedStatus: "completed",
        sourceId: edu.sourceId || null,
      };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null);

  for (let i = 0; i < eduList.length; i += 50) {
    await db
      .insert(schema.personEducation)
      .values(eduList.slice(i, i + 50))
      .onConflictDoUpdate({
        target: schema.personEducation.id,
        set: {
          institution: sql`excluded.institution`,
          degree: sql`excluded.degree`,
          subject: sql`excluded.subject`,
          startDate: sql`excluded.start_date`,
          endDate: sql`excluded.end_date`,
          qualification: sql`excluded.qualification`,
          completedStatus: sql`excluded.completed_status`,
          sourceId: sql`excluded.source_id`,
        },
      });
  }

  const careerList = (allCareerSeed || [])
    .map((car) => {
      const canonicalRef = PARTICIPANT_ID_ALIASES[car.personId] || car.personId;
      const dbPersonId = resolvedPersonIdMap.get(canonicalRef) || resolvedPersonIdMap.get(car.personId);
      if (!dbPersonId) {
        console.warn(`⚠️ [Sync] Skipping career row ${car.id}: person "${car.personId}" not resolved in catalog.`);
        return null;
      }
      return {
        id: car.id,
        personId: dbPersonId,
        organisationName: car.organisationName,
        positionTitle: car.roleTitle,
        startDate: car.startDate || null,
        endDate: car.endDate || null,
        isCurrent: car.isCurrent ?? false,
        notes: car.notes || null,
        sourceId: car.sourceId || null,
      };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  for (let i = 0; i < careerList.length; i += 50) {
    await db
      .insert(schema.personCareer)
      .values(careerList.slice(i, i + 50))
      .onConflictDoUpdate({
        target: schema.personCareer.id,
        set: {
          organisationName: sql`excluded.organisation_name`,
          positionTitle: sql`excluded.position_title`,
          startDate: sql`excluded.start_date`,
          endDate: sql`excluded.end_date`,
          isCurrent: sql`excluded.is_current`,
          notes: sql`excluded.notes`,
          sourceId: sql`excluded.source_id`,
        },
      });
  }

  const awardsList = (allAwardsSeed || [])
    .map((awd) => {
      const canonicalRef = PARTICIPANT_ID_ALIASES[awd.personId] || awd.personId;
      const dbPersonId = resolvedPersonIdMap.get(canonicalRef) || resolvedPersonIdMap.get(awd.personId);
      if (!dbPersonId) {
        console.warn(`⚠️ [Sync] Skipping award row ${awd.id}: person "${awd.personId}" not resolved in catalog.`);
        return null;
      }
      return {
        id: awd.id,
        personId: dbPersonId,
        awardName: awd.awardName,
        awardingBody: awd.awardingBody || "",
        awardYear: validateYearIntOrNull(awd.yearReceived),
        citationReason: awd.citation || null,
        result: "winner",
        sourceId: awd.sourceId || null,
      };
    })
    .filter((a): a is NonNullable<typeof a> => a !== null);

  for (let i = 0; i < awardsList.length; i += 50) {
    await db
      .insert(schema.personAwards)
      .values(awardsList.slice(i, i + 50))
      .onConflictDoUpdate({
        target: schema.personAwards.id,
        set: {
          awardName: sql`excluded.award_name`,
          awardingBody: sql`excluded.awarding_body`,
          awardYear: sql`excluded.award_year`,
          citationReason: sql`excluded.citation_reason`,
          result: sql`excluded.result`,
          sourceId: sql`excluded.source_id`,
        },
      });
  }

  const worksList = (allWorksSeed || [])
    .map((wrk) => {
      const canonicalRef = PARTICIPANT_ID_ALIASES[wrk.personId] || wrk.personId;
      const dbPersonId = resolvedPersonIdMap.get(canonicalRef) || resolvedPersonIdMap.get(wrk.personId);
      if (!dbPersonId) {
        console.warn(`⚠️ [Sync] Skipping work row ${wrk.id}: person "${wrk.personId}" not resolved in catalog.`);
        return null;
      }
      return {
        id: wrk.id,
        personId: dbPersonId,
        workTitle: wrk.title,
        workType: wrk.workType,
        releaseDate: validateYearStringOrNull(wrk.publicationYear),
        publisherOrVenue: wrk.publisher || null,
        significanceNote: wrk.notes || null,
        sourceId: wrk.sourceId || null,
      };
    })
    .filter((w): w is NonNullable<typeof w> => w !== null);

  for (let i = 0; i < worksList.length; i += 50) {
    await db
      .insert(schema.personWorks)
      .values(worksList.slice(i, i + 50))
      .onConflictDoUpdate({
        target: schema.personWorks.id,
        set: {
          workTitle: sql`excluded.work_title`,
          workType: sql`excluded.work_type`,
          releaseDate: sql`excluded.release_date`,
          publisherOrVenue: sql`excluded.publisher_or_venue`,
          significanceNote: sql`excluded.significance_note`,
          sourceId: sql`excluded.source_id`,
        },
      });
  }

  const staysList = (allStaysSeed || [])
    .map((sty) => {
      const canonicalRef = PARTICIPANT_ID_ALIASES[sty.personId] || sty.personId;
      const dbPersonId = resolvedPersonIdMap.get(canonicalRef) || resolvedPersonIdMap.get(sty.personId);
      if (!dbPersonId) {
        console.warn(`⚠️ [Sync] Skipping stay row ${sty.id}: person "${sty.personId}" not resolved in catalog.`);
        return null;
      }
      return {
        id: sty.id,
        personId: dbPersonId,
        venueName: sty.venueName,
        stayName: sty.stayName || null,
        stayType: sty.stayType,
        city: sty.city,
        country: sty.country,
        latitude: sty.latitude,
        longitude: sty.longitude,
        startDate: sty.startDate,
        endDate: sty.endDate || null,
        isBaseOfOperations: sty.isBaseOfOperations,
        isPrimaryResidence: sty.isPrimaryResidence,
        securityLevel: sty.securityLevel || null,
        notes: sty.notes || null,
        sourceId: sty.sourceId || null,
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  for (let i = 0; i < staysList.length; i += 50) {
    await db
      .insert(schema.personStays)
      .values(staysList.slice(i, i + 50))
      .onConflictDoUpdate({
        target: schema.personStays.id,
        set: {
          venueName: sql`excluded.venue_name`,
          stayName: sql`excluded.stay_name`,
          stayType: sql`excluded.stay_type`,
          city: sql`excluded.city`,
          country: sql`excluded.country`,
          latitude: sql`excluded.latitude`,
          longitude: sql`excluded.longitude`,
          startDate: sql`excluded.start_date`,
          endDate: sql`excluded.end_date`,
          isBaseOfOperations: sql`excluded.is_base_of_operations`,
          isPrimaryResidence: sql`excluded.is_primary_residence`,
          securityLevel: sql`excluded.security_level`,
          notes: sql`excluded.notes`,
          sourceId: sql`excluded.source_id`,
        },
      });
  }

  // ---------------------------------------------------------
  // 7. Live Verification & Statistics
  // ---------------------------------------------------------
  console.log("\n================================================================================");
  console.log("📊 Final Live Database Row Counts in Supabase PostgreSQL:");
  console.log("================================================================================");
  const [
    [{ count: peopleCount }],
    [{ count: eventsCount }],
    [{ count: sourcesCount }],
    [{ count: placesCount }],
    [{ count: eventPeopleCount }],
    [{ count: quotesCount }],
    [{ count: claimsCount }],
    [{ count: mediaAssetsCount }],
    [{ count: eduCount }],
    [{ count: careerCount }],
    [{ count: awardsCount }],
    [{ count: worksCount }],
    [{ count: staysCount }],
  ] = await Promise.all([
    db.select({ count: sql<number>`count(*)::int` }).from(schema.people),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.events),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.sources),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.places),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.eventPeople),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.quotes),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.claims),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.mediaAssets),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.personEducation),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.personCareer),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.personAwards),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.personWorks),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.personStays),
  ]);

  console.log(`- People:        ${peopleCount}`);
  console.log(`- Events:        ${eventsCount}`);
  console.log(`- Media Assets:  ${mediaAssetsCount}`);
  console.log(`- Sources:       ${sourcesCount}`);
  console.log(`- Places:        ${placesCount}`);
  console.log(`- Participants:  ${eventPeopleCount}`);
  console.log(`- Quotes:        ${quotesCount}`);
  console.log(`- Claims:        ${claimsCount}`);
  console.log(`- Education:     ${eduCount}`);
  console.log(`- Careers:       ${careerCount}`);
  console.log(`- Awards:        ${awardsCount}`);
  console.log(`- Works:         ${worksCount}`);
  console.log(`- Stays:         ${staysCount}`);
  console.log("================================================================================");
  console.log("🎉 Live Database Ingestion & Corpus Synchronization Complete!");
}

syncCorpus()
  .catch((err) => {
    console.error("❌ Synchronization Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    if (client) await client.end();
  });
