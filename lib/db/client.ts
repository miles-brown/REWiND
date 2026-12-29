import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/db/schema";
import { testPeople, testEvents, testSources, type TestPerson } from "./test-fixtures";
import { masterPeopleSeed, officialRolesSeed, milestonesSeed, topicsSeed } from "@/data/seeds";

export function isLocalDatabaseHost(connStr: string): boolean {
  try {
    const url = new URL(connStr);
    const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    return (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1"
    );
  } catch {
    return false;
  }
}

const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;

export const isLiveDbConnected = Boolean(
  connectionString && (connectionString.startsWith("postgres://") || connectionString.startsWith("postgresql://"))
);

// Global Drizzle ORM client connected to live PostgreSQL / Supabase
let liveDb: ReturnType<typeof drizzle<typeof schema>> | null = null;

// Trusted Root CA certificate for Supabase managed PostgreSQL instances (prod-ca-2021)
export const SUPABASE_PROD_ROOT_CA = `-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----`;

export function getPostgresSslConfig(isLocal: boolean): boolean | { ca?: string; rejectUnauthorized: boolean } {
  if (isLocal) return false;
  const ca = process.env.DATABASE_SSL_CA || process.env.SUPABASE_SSL_CA || SUPABASE_PROD_ROOT_CA;
  return {
    ca,
    rejectUnauthorized: true,
  };
}

/**
 * Returns the singleton Drizzle ORM client connected to live PostgreSQL.
 *
 * Security & Forensic Data Integrity Note:
 * - Production / Remote Environments (Supabase, AWS RDS, etc.): Strict TLS certificate
 *   verification (`rejectUnauthorized: true` with trusted Supabase Root CA) is enforced to
 *   prevent man-in-the-middle (MITM) eavesdropping and ensure evidentiary integrity of historical records.
 * - Local Development: `ssl: false` is conditionally allowed ONLY for local loopback hosts
 *   (`localhost`, `127.0.0.1`, `::1`) where local PostgreSQL instances operate without TLS.
 *   Non-local environments MUST never disable SSL.
 */
export function getDb() {
  if (liveDb) return liveDb;
  const connStr = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  const isConnected = Boolean(
    connStr && (connStr.startsWith("postgres://") || connStr.startsWith("postgresql://"))
  );
  if (isConnected && connStr) {
    const isLocal = isLocalDatabaseHost(connStr);
    const client = postgres(connStr, {
      max: 10,
      prepare: false,
      ssl: getPostgresSslConfig(isLocal),
    });
    liveDb = drizzle(client, { schema });
    return liveDb;
  }
  return null;
}

export type RelationalEventRecord = typeof schema.events.$inferSelect & {
  sourceIds?: string[];
  verificationEligibleSourceIds?: string[];
  verificationRejectedSourceIds?: string[];
  participants?: Array<{
    personId?: string | null;
    name?: string;
    role?: string;
    presenceMode?: string;
    fromMismatchedMerge?: boolean;
  }>;
};

export type MemoryPersonRoleRecord = typeof schema.personRoles.$inferSelect & {
  organisationName?: string | null;
};

// In-memory relational state cache used when a live PostgreSQL instance is not configured
export interface MemoryRelationalStore {
  people: (typeof schema.people.$inferSelect)[];
  personAliases: (typeof schema.personAliases.$inferSelect)[];
  personRoles: MemoryPersonRoleRecord[];
  personMilestones: (typeof schema.personMilestones.$inferSelect)[];
  topics: (typeof schema.topics.$inferSelect)[];
  eventTopics: (typeof schema.eventTopics.$inferSelect)[];
  places: (typeof schema.places.$inferSelect)[];
  events: RelationalEventRecord[];
  sources: (typeof schema.sources.$inferSelect)[];
  sourceFetches: (typeof schema.sourceFetches.$inferSelect)[];
  claims: (typeof schema.claims.$inferSelect)[];
  candidateEvents: (typeof schema.candidateEvents.$inferSelect)[];
  auditLog: (typeof schema.auditLog.$inferSelect)[];
  quotes: (typeof schema.quotes.$inferSelect)[];
}

function resolvePersonMetadata(p: TestPerson): {
  nationality: string;
  classification: string;
  programmeId: string;
  notabilityBasis: string;
} {
  const nameLower = p.name.toLowerCase();
  const descLower = p.description.toLowerCase();

  if (nameLower.includes("clinton") || nameLower.includes("obama") || nameLower.includes("biden") || nameLower.includes("bush") || nameLower.includes("trump")) {
    return {
      nationality: "United States",
      classification: "head-of-state",
      programmeId: "prog-heads-of-state",
      notabilityBasis: "President of the United States",
    };
  }
  if (nameLower.includes("arafat") || nameLower.includes("abbas")) {
    return {
      nationality: "State of Palestine",
      classification: "head-of-state",
      programmeId: "prog-heads-of-state",
      notabilityBasis: "Chairman of the PLO / President of Palestinian National Authority",
    };
  }
  if (nameLower.includes("hussein") || nameLower.includes("abdullah")) {
    return {
      nationality: "Jordan",
      classification: "monarch",
      programmeId: "prog-heads-of-state",
      notabilityBasis: "King of the Hashemite Kingdom of Jordan",
    };
  }
  if (nameLower.includes("sadat") || nameLower.includes("mubarak") || nameLower.includes("sisi")) {
    return {
      nationality: "Egypt",
      classification: "head-of-state",
      programmeId: "prog-heads-of-state",
      notabilityBasis: "President of the Arab Republic of Egypt",
    };
  }

  // Israeli Prime Ministers & Leaders
  return {
    nationality: "Israel",
    classification: descLower.includes("president") ? "head-of-state" : "prime-minister",
    programmeId: descLower.includes("president") ? "prog-heads-of-state" : "prog-heads-of-government",
    notabilityBasis: `Served as recognized national ${descLower.includes("president") ? "President" : "Prime Minister"} of Israel`,
  };
}

function mapToCanonicalEventType(categories: string[], types: string[]): "bilateral-meeting" | "multilateral-summit" | "speech-plenary" | "press-conference" | "interview" | "official-visit" | "signing-ceremony" | "parliamentary-debate" | "historical-action" {
  const allTags = [...(categories || []), ...(types || [])].map((t) => t.toLowerCase()).join(" ");

  if (allTags.includes("speech") || allTags.includes("address") || allTags.includes("knesset") || allTags.includes("plenary")) {
    return "speech-plenary";
  }
  if (allTags.includes("summit") || allTags.includes("treaty") || allTags.includes("accord") || allTags.includes("peace")) {
    return "multilateral-summit";
  }
  if (allTags.includes("bilateral") || allTags.includes("meeting") || allTags.includes("talks") || allTags.includes("diplomatic")) {
    return "bilateral-meeting";
  }
  if (allTags.includes("press") || allTags.includes("conference") || allTags.includes("briefing")) {
    return "press-conference";
  }
  if (allTags.includes("signing") || allTags.includes("ceremony")) {
    return "signing-ceremony";
  }
  if (allTags.includes("visit") || allTags.includes("trip") || allTags.includes("travel")) {
    return "official-visit";
  }
  if (allTags.includes("interview")) {
    return "interview";
  }
  if (allTags.includes("parliament") || allTags.includes("debate") || allTags.includes("legislation")) {
    return "parliamentary-debate";
  }

  return "historical-action";
}

function initializeSeedStore(): MemoryRelationalStore {
  // In production, fallback in-memory store is empty to ensure no prototype records enter the production path
  if (process.env.NODE_ENV === "production") {
    return {
      people: [],
      personAliases: [],
      personRoles: [],
      personMilestones: [],
      topics: [],
      eventTopics: [],
      places: [],
      events: [],
      sources: [],
      sourceFetches: [],
      claims: [],
      candidateEvents: [],
      auditLog: [],
      quotes: [],
    };
  }

  // Load test fixtures in non-production environments to populate in-memory store
  const people = testPeople;
  const events = testEvents;
  const sources = testSources;

  const personIdToSlug = new Map((people || []).map((p) => [p.id, p.slug]));

  const legacyPeopleMap = new Map<string, typeof schema.people.$inferSelect>();

  (people || []).forEach((p) => {
    const meta = resolvePersonMetadata(p);
    legacyPeopleMap.set(p.slug, {
      id: p.slug,
      slug: p.slug,
      canonicalName: p.name,
      displayName: p.name,
      nativeName: null,
      fullBirthName: null,
      birthDate: p.birth,
      deathDate: p.death || null,
      datePrecision: "exact-day",
      nationality: meta.nationality,
      citizenship: [],
      nationalIdentity: null,
      ethnicity: null,
      ancestry: null,
      religion: null,
      religiousDenomination: null,
      religionStatus: "not-publicly-stated",
      languages: [],
      primaryRole: p.description,
      classification: meta.classification,
      primaryFigureCategory: meta.classification || "historical-figure",
      notabilityBasis: meta.notabilityBasis,
      inclusionBasis: [],
      inclusionRationale: null,
      culturalImpactSummary: null,
      achievements: null,
      inclusionContested: false,
      inclusionContestationNote: null,
      programmeId: meta.programmeId,
      isLiving: p.death == null,
      monitoringPriority: "normal",
      publicationStatus: "published",
      wikidataId: null,
      viafId: null,
      avatarUrl: null,
      summary: p.description,
      embedding: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  // Overlay Master Canonical Expansion Figures
  (masterPeopleSeed || []).forEach((p) => {
    legacyPeopleMap.set(p.slug, {
      id: p.id,
      slug: p.slug,
      canonicalName: p.canonicalName,
      displayName: p.displayName,
      nativeName: p.nativeName,
      fullBirthName: p.fullBirthName || null,
      birthDate: p.birthDate,
      deathDate: p.deathDate,
      datePrecision: p.datePrecision,
      nationality: p.nationality,
      citizenship: p.citizenship || [],
      nationalIdentity: p.nationalIdentity || null,
      ethnicity: p.ethnicity || null,
      ancestry: p.ancestry || null,
      religion: p.religion || null,
      religiousDenomination: p.religiousDenomination || null,
      religionStatus: p.religionStatus || "not-publicly-stated",
      languages: p.languages || [],
      primaryRole: p.primaryRole,
      classification: p.classification,
      primaryFigureCategory: p.primaryFigureCategory || p.classification || "historical-figure",
      notabilityBasis: p.notabilityBasis,
      inclusionBasis: p.inclusionBasis || [],
      inclusionRationale: p.inclusionRationale || null,
      culturalImpactSummary: p.culturalImpactSummary || null,
      achievements: p.achievements ? (p.achievements as unknown as Record<string, unknown>[]) : null,
      inclusionContested: p.inclusionContested || false,
      inclusionContestationNote: p.inclusionContestationNote || null,
      programmeId: p.programmeId,
      isLiving: p.isLiving,
      monitoringPriority: p.monitoringPriority,
      publicationStatus: p.publicationStatus,
      wikidataId: p.wikidataId,
      viafId: p.viafId,
      avatarUrl: p.avatarUrl,
      summary: p.summary,
      embedding: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  const seedPeople = Array.from(legacyPeopleMap.values());

  let aliasCounter = 1;
  const seedAliases: (typeof schema.personAliases.$inferSelect)[] = [];
  seedPeople.forEach((p) => {
    seedAliases.push({
      id: aliasCounter++,
      personId: p.slug,
      alias: p.canonicalName,
      aliasType: "name",
    });
    if (p.displayName && p.displayName !== p.canonicalName) {
      seedAliases.push({
        id: aliasCounter++,
        personId: p.slug,
        alias: p.displayName,
        aliasType: "display_name",
      });
    }
    seedAliases.push({
      id: aliasCounter++,
      personId: p.slug,
      alias: p.id,
      aliasType: "id",
    });
  });

  (masterPeopleSeed || []).forEach((p) => {
    (p.aliases || []).forEach((alias) => {
      seedAliases.push({
        id: aliasCounter++,
        personId: p.slug,
        alias,
        aliasType: "transliteration",
      });
    });
  });

  const seedPlaces: (typeof schema.places.$inferSelect)[] = Array.from(
    new Map(
      (events || []).map((e) => {
        const slug = `${(e.city || "unknown").toLowerCase().replace(/\s+/g, "-")}-${(e.venueName || "general").toLowerCase().replace(/[^\w]/g, "-").slice(0, 20)}`;
        return [
          slug,
          {
            id: `plc-${slug}`,
            slug,
            venue: e.venueName || e.city || "Venue",
            city: e.city || "Unknown",
            country: e.country || "Unknown",
            latitude: e.latitude ?? null,
            longitude: e.longitude ?? null,
            placeType: "venue",
          },
        ];
      })
    ).values()
  );

  const seedSources: (typeof schema.sources.$inferSelect)[] = (sources || []).map((s) => ({
    id: s.id,
    title: s.title,
    publisher: s.publisher,
    sourceType: s.sourceType,
    tier: s.classification === "primary" ? "tier-a" : "tier-c",
    url: s.url || null,
    archiveUrl: null,
    author: null,
    publicationDate: s.publicationDate || s.accessedDate || null,
    trustScore: s.classification === "primary" ? 1.0 : 0.8,
    sourceLevel: null,
    independenceStatus: null,
    derivedFromSourceId: null,
    sourceQuality: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  }));

  const seedEvents: RelationalEventRecord[] = (events || []).map((e) => {
    const placeSlug = `${(e.city || "unknown").toLowerCase().replace(/\s+/g, "-")}-${(e.venueName || "general").toLowerCase().replace(/[^\w]/g, "-").slice(0, 20)}`;
    const canonicalType = mapToCanonicalEventType(e.categories, e.eventTypes);
    return {
      id: e.id,
      slug: e.slug,
      parentId: null,
      eventType: canonicalType,
      title: e.eventName,
      summary: e.summary,
      description: e.summary || null,
      startDate: e.startDate,
      endDate: e.endDate || null,
      temporalPrecision: "exact-day",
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
      placeId: `plc-${placeSlug}`,
      seriesId: null,
      venueId: null,
      subvenue: ("subvenue" in e && typeof e.subvenue === "string" ? e.subvenue : null),
      addressId: null,
      verificationStatus: e.verificationStatus,
      confidenceScore: e.verificationStatus === "verified" ? 1.0 : 0.8,
      publicationStatus: "published",
      publicationLane: "auto-publish",
      significanceScore: 80,
      embedding: null,
      participants: (e.participants || []).map((p) => ({
        personId: personIdToSlug.get(p.personId) || p.personId,
        name: p.name,
        role: p.role,
        presenceMode: p.attendanceMode || "physical",
      })),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  });

  const seedClaims: (typeof schema.claims.$inferSelect)[] = (events || []).flatMap((e) =>
    (e.participants || []).map((p, idx) => {
      const subjectPersonId = personIdToSlug.get(p.personId) || p.personId;
      return {
        id: `clm-${e.id}-${idx}`,
        eventId: e.id,
        subjectId: subjectPersonId,
        subjectEntityType: "person",
        subjectEntityId: subjectPersonId,
        claimType: "presence",
        statement: `${p.name} was present at ${e.eventName} in ${e.city}`,
        claimedTime: e.startDate,
        claimedVenue: e.venueName || e.city,
        sourceId: e.sourceIds[0] || null,
        confidence: p.presenceConfidence === "confirmed" ? "confirmed" : "limited",
        claimStatus: p.presenceConfidence === "confirmed" ? "ESTABLISHED" : "PROVISIONAL",
        epistemicClass: p.presenceConfidence === "confirmed" ? "documented fact" : "attributed assertion",
        supportingExcerpt: e.summary,
        contradictsClaimId: null,
        contestationNotes: null,
        legalStatus: null,
        isAttributedOnly: false,
        attributionSpeakerId: null,
        createdAt: new Date(),
      };
    })
  );

  const seedRoles: MemoryPersonRoleRecord[] = (officialRolesSeed || []).map((r) => ({
    id: r.id,
    personId: r.personId,
    title: r.title,
    organisationId: null,
    organisationName: r.organisationName || null,
    startDate: r.startDate,
    endDate: r.endDate,
    isCurrent: r.isCurrent,
  }));

  const seedMilestones: (typeof schema.personMilestones.$inferSelect)[] = (milestonesSeed || []).map((m, idx) => ({
    id: idx + 1,
    personId: m.personId,
    title: m.title,
    category: m.category,
    date: m.date,
    year: m.year,
    description: m.description,
    metricOrStat: m.metricOrStat,
    sourceId: m.sourceId || null,
    recordStatus: "active",
    supersededById: null,
    supersededAt: null,
    correctionReason: null,
    createdAt: new Date(),
  }));

  const seedTopics: (typeof schema.topics.$inferSelect)[] = (topicsSeed || []).map((t) => ({
    id: t.id,
    slug: t.slug,
    name: t.name,
    category: t.category,
    summary: t.summary,
    startedDate: t.startedDate,
    endedDate: t.endedDate,
    createdAt: new Date(),
  }));

  const topicRules = [
    { id: "topic-911", keywords: ["9/11", "september 11", "world trade center", "pentagon", "flight 93", "war on terror"] },
    { id: "topic-iraq-war", keywords: ["iraq", "baghdad", "saddam", "wmd", "weapons of mass destruction", "unsc 1441"] },
    { id: "topic-financial-crisis-2008", keywords: ["financial crisis", "lehman", "bailout", "subprime", "tarp", "g20 summit"] },
    { id: "topic-ukraine-war-2022", keywords: ["ukraine", "kyiv", "crimea", "donbas", "minsk", "zelensky"] },
    { id: "topic-oslo-accords", keywords: ["oslo", "declaration of principles", "peace process", "gaza-jericho", "rabin arafat"] },
    { id: "topic-abraham-accords", keywords: ["abraham accord", "normalization", "uae israel", "bahrain israel", "morocco israel"] },
    { id: "topic-epstein-inquiries", keywords: ["epstein", "maxwell", "little st james", "palm beach", "southern district of new york"] },
    { id: "topic-covid-response", keywords: ["covid", "coronavirus", "pandemic", "lockdown", "vaccine", "who emergency"] },
  ];

  let eventTopicCounter = 1;
  const seedEventTopics: (typeof schema.eventTopics.$inferSelect)[] = (events || []).flatMap((e) => {
    const orgs = (e as unknown as { organisations?: string[] }).organisations || [];
    const fullText = `${e.eventName} ${e.summary} ${(e.categories || []).join(" ")} ${(e.eventTypes || []).join(" ")} ${orgs.join(" ")}`.toLowerCase();
    const matchedTopics = new Set<string>();

    for (const rule of topicRules) {
      if (rule.keywords.some((kw) => fullText.includes(kw))) {
        matchedTopics.add(rule.id);
      }
    }

    return Array.from(matchedTopics).map((topicId) => ({
      id: eventTopicCounter++,
      eventId: e.id,
      topicId,
      relationshipType: "primary-topic",
      relevance: 1.0,
    }));
  });

  return {
    people: seedPeople,
    personAliases: seedAliases,
    personRoles: seedRoles,
    personMilestones: seedMilestones,
    topics: seedTopics,
    eventTopics: seedEventTopics,
    places: seedPlaces,
    events: seedEvents,
    sources: seedSources,
    sourceFetches: [],
    claims: seedClaims,
    candidateEvents: [],
    auditLog: [],
    quotes: [],
  };
}

// Global persistent instance in Node runtime
const globalStoreKey = Symbol.for("rewind.relational.store");
const globalObj = globalThis as unknown as { [key: symbol]: MemoryRelationalStore };

export function getRelationalStore(): MemoryRelationalStore {
  if (!globalObj[globalStoreKey]) {
    globalObj[globalStoreKey] = initializeSeedStore();
  }
  return globalObj[globalStoreKey];
}
