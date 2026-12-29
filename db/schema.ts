import {
  type AnyPgColumn,
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";


// ==========================================
// 1. Coverage Programmes & Person Entities
// ==========================================

export const coverageProgrammes = pgTable("coverage_programmes", {
  id: text("id").primaryKey(), // e.g. "prog-heads-of-government"
  name: text("name").notNull(),
  description: text("description"),
  criteria: text("criteria"),
  autoQualify: boolean("auto_qualify").default(false).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const people = pgTable("people", {
  id: text("id").primaryKey(), // e.g. "netanyahu", "clinton", "rabin", "schneerson"
  slug: text("slug").unique().notNull(),
  canonicalName: text("canonical_name").notNull(),
  displayName: text("display_name").notNull(),
  nativeName: text("native_name"),
  fullBirthName: text("full_birth_name"),
  birthDate: text("birth_date"),
  deathDate: text("death_date"),
  datePrecision: text("date_precision").default("exact-day").notNull(),
  nationality: text("nationality"),
  citizenship: text("citizenship").array(),
  nationalIdentity: text("national_identity"),
  ethnicity: text("ethnicity"),
  ancestry: text("ancestry"),
  religion: text("religion"),
  religiousDenomination: text("religious_denomination"),
  religionStatus: text("religion_status").default("unspecified").notNull(),
  languages: text("languages").array(),
  primaryRole: text("primary_role"),
  classification: text("classification").notNull(), // politician, diplomat, religious-leader, etc.
  primaryFigureCategory: text("primary_figure_category").default("historical-figure"),
  notabilityBasis: text("notability_basis").notNull(),
  inclusionBasis: text("inclusion_basis").array(),
  inclusionRationale: text("inclusion_rationale"),
  culturalImpactSummary: text("cultural_impact_summary"),
  achievements: jsonb("achievements"),
  inclusionContested: boolean("inclusion_contested").default(false).notNull(),
  inclusionContestationNote: text("inclusion_contestation_note"),
  programmeId: text("programme_id").references(() => coverageProgrammes.id),
  isLiving: boolean("is_living").default(true).notNull(),
  monitoringPriority: text("monitoring_priority").default("normal").notNull(), // intensive, normal, historical-only
  publicationStatus: text("publication_status").default("draft").notNull(), // draft, published, staging, private
  wikidataId: text("wikidata_id"),
  viafId: text("viaf_id"),
  avatarUrl: text("avatar_url"),
  summary: text("summary"),
  embedding: text("embedding"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const personAliases = pgTable(
  "person_aliases",
  {
    id: serial("id").primaryKey(),
    personId: text("person_id")
      .references(() => people.id, { onDelete: "cascade" })
      .notNull(),
    alias: text("alias").notNull(),
    aliasType: text("alias_type").default("transliteration").notNull(), // transliteration, former-name, misspelling, title
  },
  (t) => [
    uniqueIndex("person_aliases_person_id_alias_key").on(t.personId, t.alias),
    uniqueIndex("idx_person_aliases_unique_lower").on(t.personId, sql`lower(${t.alias})`),
  ]
);

export const organisations = pgTable("organisations", {
  id: text("id").primaryKey(),
  slug: text("slug").unique().notNull(),
  name: text("name").notNull(),
  category: text("category").notNull(), // government, international-body, legislative, media
  country: text("country"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const personRoles = pgTable(
  "person_roles",
  {
    id: serial("id").primaryKey(),
    personId: text("person_id")
      .references(() => people.id, { onDelete: "cascade" })
      .notNull(),
    title: text("title").notNull(),
    organisationId: text("organisation_id").references(() => organisations.id),
    startDate: text("start_date"),
    endDate: text("end_date"),
    isCurrent: boolean("is_current").default(false).notNull(),
  },
  (t) => [
    uniqueIndex("idx_person_roles_identity").on(t.personId, t.title, sql`COALESCE(${t.startDate}, '')`),
  ]
);

// ==========================================
// 2. Gazetteer & Places
// ==========================================

export const places = pgTable("places", {
  id: text("id").primaryKey(), // e.g. "plc-jerusalem-knesset", "plc-dc-white-house"
  slug: text("slug").unique().notNull(),
  venue: text("venue").notNull(),
  city: text("city").notNull(),
  country: text("country").notNull(),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  placeType: text("place_type").default("venue").notNull(), // parliament, executive-residence, summit-center, airport
});

export const placeAliases = pgTable("place_aliases", {
  id: serial("id").primaryKey(),
  placeId: text("place_id")
    .references(() => places.id, { onDelete: "cascade" })
    .notNull(),
  alias: text("alias").notNull(),
});

export const addresses = pgTable("addresses", {
  id: text("id").primaryKey(),
  countryCode: text("country_code").notNull(),
  buildingName: text("building_name"),
  subBuilding: text("sub_building"),
  streetNumber: text("street_number"),
  streetName: text("street_name"),
  district: text("district"),
  neighbourhood: text("neighbourhood"),
  locality: text("locality"),
  dependentLocality: text("dependent_locality"),
  city: text("city"),
  administrativeArea: text("administrative_area"),
  postalCode: text("postal_code"),
  formattedLocal: text("formatted_local").notNull(),
  formattedEnglish: text("formatted_english"),
  descriptiveLocation: text("descriptive_location"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
});

export const venues = pgTable("venues", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  parentVenueId: text("parent_venue_id").references((): AnyPgColumn => venues.id),
  organisationId: text("organisation_id").references(() => organisations.id),
  addressId: text("address_id").references(() => addresses.id),
  isMobileVessel: boolean("is_mobile_vessel").default(false).notNull(),
  homeBasePlaceId: text("home_base_place_id").references(() => places.id),
  vesselType: text("vessel_type"), // aircraft, train, ship, motorcade, submarine
  callsignOrRegistration: text("callsign_or_registration"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
});

export const venueAreas = pgTable("venue_areas", {
  id: text("id").primaryKey(), // e.g. "area-white-house-oval-office", "area-un-ga-hall"
  venueId: text("venue_id")
    .references(() => venues.id, { onDelete: "cascade" })
    .notNull(),
  parentAreaId: text("parent_area_id").references((): AnyPgColumn => venueAreas.id),
  name: text("name").notNull(),
  areaType: text("area_type").default("room").notNull(), // hall, stage, podium, room, compound
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
});

export const eventSeries = pgTable("event_series", {
  id: text("id").primaryKey(),
  canonicalName: text("canonical_name").notNull(),
  officialName: text("official_name"),
  organiserOrganisationId: text("organiser_organisation_id").references(() => organisations.id),
  description: text("description"),
  startedDate: text("started_date"),
  endedDate: text("ended_date"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// ==========================================
// 3. Events Hierarchy (Parent & Child)
// ==========================================

export const events = pgTable("events", {
  id: text("id").primaryKey(), // e.g. "evt-1996-07-09-netanyahu-clinton-wh"
  slug: text("slug").unique().notNull(),
  parentId: text("parent_id").references((): AnyPgColumn => events.id), // Self-referencing parent summit or state visit

  eventType: text("event_type").notNull(), // bilateral-meeting, multilateral-summit, speech-plenary, etc.
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  description: text("description"),
  // Forensic Archival Date Representation:
  // Historical events span variable temporal resolutions (e.g. "1948", "1993-09", "1996-07-09", or "1996-07-09T14:30:00Z").
  // Postgres DATE/TIMESTAMP types coerce partial dates to artificial timestamps; hence validated ISO-8601 text
  // paired with temporalPrecision ('year' | 'month' | 'exact-day' | 'exact-minute') enforces archival fidelity.
  startDate: text("start_date").notNull(), // ISO-8601 calendar date or timestamp (validated by Zod & CI)
  endDate: text("end_date"), // Optional upper bound for multi-day summits / treaties
  temporalPrecision: text("temporal_precision").default("exact-day").notNull(), // exact-minute, exact-day, month, year, decade
  dayOfWeek: text("day_of_week"),
  localStartTime: text("local_start_time"),
  localEndTime: text("local_end_time"),
  utcStartTime: text("utc_start_time"),
  utcEndTime: text("utc_end_time"),
  timezoneId: text("timezone_id"),
  utcOffsetSeconds: integer("utc_offset_seconds"),
  timezoneAbbreviation: text("timezone_abbreviation"),
  dstObserved: boolean("dst_observed"),
  timezoneConfidence: text("timezone_confidence"),
  timeConversionMethod: text("time_conversion_method"),
  timeStandard: text("time_standard"),
  durationSeconds: integer("duration_seconds"),
  durationPrecision: text("duration_precision"),
  durationBasis: text("duration_basis"),
  holidayApplicable: boolean("holiday_applicable").default(false),
  holidayName: text("holiday_name"),
  holidayType: text("holiday_type"),
  holidayJurisdiction: text("holiday_jurisdiction"),

  // Travel, Flight & Transit Metadata
  isTravelEvent: boolean("is_travel_event").default(false).notNull(),
  transportMode: text("transport_mode"),
  flightIdentifier: text("flight_identifier"),
  isDocumentedFlight: boolean("is_documented_flight").default(false).notNull(),
  flightCorridor: text("flight_corridor"),
  departureAirportIata: text("departure_airport_iata"),
  arrivalAirportIata: text("arrival_airport_iata"),
  originWaypoint: jsonb("origin_waypoint"),
  destinationWaypoint: jsonb("destination_waypoint"),
  routeCoordinates: jsonb("route_coordinates"),
  travelInferences: jsonb("travel_inferences"),
  journeyLegs: jsonb("journey_legs"),

  placeId: text("place_id").references(() => places.id),
  seriesId: text("series_id").references(() => eventSeries.id),
  venueId: text("venue_id").references(() => venues.id),
  subvenue: text("subvenue"),
  addressId: text("address_id").references(() => addresses.id),
  verificationStatus: text("verification_status").default("provisional").notNull(), // verified, provisional, disputed

  confidenceScore: doublePrecision("confidence_score").default(0.5).notNull(),
  publicationStatus: text("publication_status").default("draft").notNull(), // draft, provisional, published, archived, withdrawn
  publicationLane: text("publication_lane").default("human-review").notNull(), // auto-publish, provisional, human-review, quarantine, withheld, editorial-override, rejected
  significanceScore: integer("significance_score").default(80).notNull(),
  embedding: text("embedding"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const eventParticipants = pgTable("event_participants", {
  id: serial("id").primaryKey(),
  eventId: text("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  personId: text("person_id")
    .references(() => people.id, { onDelete: "cascade" })
    .notNull(),
  role: text("role").default("principal").notNull(), // principal, co-principal, secondary, attendee
  presenceMode: text("presence_mode").default("physical").notNull(), // physical, remote-live, remote-recorded, telephone, written
});

export const eventPeople = pgTable("event_people", {
  id: text("id").primaryKey(),
  eventId: text("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  personId: text("person_id")
    .references(() => people.id, { onDelete: "cascade" })
    .notNull(),
  involvementType: text("involvement_type").notNull(),
  roleLabel: text("role_label").notNull(),
  capacityTitle: text("capacity_title"),
  attendanceMode: text("attendance_mode").default("physical").notNull(),
  presenceExtent: text("presence_extent").default("entire-event").notNull(),
  arrivalTime: text("arrival_time"),
  departureTime: text("departure_time"),
  presenceConfidence: text("presence_confidence").default("limited").notNull(),
  roleConfidence: text("role_confidence").default("limited").notNull(),
  notes: text("notes"),
  isCentralFigure: boolean("is_central_figure").default(false).notNull(),
  precedenceOrder: integer("precedence_order"),
  prominence: text("prominence").default("participant").notNull(),
  remoteLocation: jsonb("remote_location"),
});

export const eventOrganisations = pgTable("event_organisations", {
  id: serial("id").primaryKey(),
  eventId: text("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  organisationId: text("organisation_id")
    .references(() => organisations.id, { onDelete: "cascade" })
    .notNull(),
});

// ==========================================
// 4. Sources, Evidence & Claims Model
// ==========================================

export const sources = pgTable("sources", {
  id: text("id").primaryKey(), // e.g. "src-wh-transcript-19960709"
  title: text("title").notNull(),
  publisher: text("publisher").notNull(),
  sourceType: text("source_type").notNull(), // official-transcript, government-record, broadcast-video, wire-report
  tier: text("tier").notNull(), // tier-a, tier-b, tier-c, tier-d
  url: text("url"),
  archiveUrl: text("archive_url"),
  author: text("author"),
  publicationDate: text("publication_date"),
  trustScore: doublePrecision("trust_score").default(1.0).notNull(),
  sourceLevel: text("source_level"),
  independenceStatus: text("independence_status"),
  derivedFromSourceId: text("derived_from_source_id"),
  sourceQuality: text("source_quality"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const sourceFetches = pgTable("source_fetches", {
  id: serial("id").primaryKey(),
  sourceId: text("source_id")
    .references(() => sources.id, { onDelete: "cascade" })
    .notNull(),
  url: text("url").notNull(),
  requestedUrl: text("requested_url"),
  sha256: text("sha256").notNull(),
  httpStatus: integer("http_status"),
  rawContent: text("raw_content"),
  contentType: text("content_type"),
  fetchProvenance: text("fetch_provenance").default("legacy-unverified").notNull(),
  fetchedAt: timestamp("fetched_at").defaultNow().notNull(),
});

export const eventSources = pgTable("event_sources", {
  id: serial("id").primaryKey(),
  eventId: text("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  sourceId: text("source_id")
    .references(() => sources.id, { onDelete: "cascade" })
    .notNull(),
  isPrimary: boolean("is_primary").default(true).notNull(),
  verificationEligible: boolean("verification_eligible").default(false).notNull(),
  verificationRejectionReason: text("verification_rejection_reason"),
});

export const claims = pgTable("claims", {
  id: text("id").primaryKey(),
  eventId: text("event_id")
    .references(() => events.id, { onDelete: "cascade" }),
  subjectId: text("subject_id").references(() => people.id),
  subjectEntityType: text("subject_entity_type").default("event"),
  subjectEntityId: text("subject_entity_id"),
  claimType: text("claim_type").notNull(), // presence, start-time, statement-quote, agreement, action
  statement: text("statement").notNull(),
  claimedTime: text("claimed_time"),
  claimedVenue: text("claimed_venue"),
  sourceId: text("source_id").references(() => sources.id),
  confidence: text("confidence").default("limited").notNull(), // limited, confirmed, reported, disputed, contradicted
  claimStatus: text("claim_status").default("PROVISIONAL").notNull(),
  epistemicClass: text("epistemic_class").default("unknown").notNull(),
  legalStatus: text("legal_status"),
  isAttributedOnly: boolean("is_attributed_only").default(false),
  attributionSpeakerId: text("attribution_speaker_id").references(() => people.id),
  supportingExcerpt: text("supporting_excerpt"),
  contradictsClaimId: text("contradicts_claim_id"),
  contestationNotes: text("contestation_notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const claimEvidence = pgTable("claim_evidence", {
  id: text("id").primaryKey(),
  claimId: text("claim_id").notNull(),
  sourceId: text("source_id")
    .references(() => sources.id, { onDelete: "cascade" })
    .notNull(),
  evidenceForm: text("evidence_form").notNull(),
  evidenceStrength: text("evidence_strength"),
  directness: text("directness"),
  citationLocator: text("citation_locator"),
  supportingExcerpt: text("supporting_excerpt"),
  contradictsClaim: boolean("contradicts_claim").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const quotes = pgTable("quotes", {
  id: text("id").primaryKey(),
  eventId: text("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  speakerId: text("speaker_id")
    .references(() => people.id)
    .notNull(),
  quote: text("quote").notNull(),
  context: text("context"),
  language: text("language").default("en").notNull(),
  sourceId: text("source_id").references(() => sources.id),
  timestampInMedia: text("timestamp_in_media"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const mediaAssets = pgTable("media_assets", {
  id: text("id").primaryKey(),
  eventId: text("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  mediaType: text("media_type").notNull(), // audio, video, image, document-scan
  url: text("url").notNull(),
  thumbnailUrl: text("thumbnail_url"),
  caption: text("caption"),
  sourceId: text("source_id").references(() => sources.id),
  durationSeconds: integer("duration_seconds"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// ==========================================
// 5. Ingestion Engine & Review Queues
// ==========================================

export const candidateEvents = pgTable("candidate_events", {
  id: text("id").primaryKey(), // e.g. "cand-un-20260903-001"
  fingerprint: text("fingerprint").notNull(),
  rawExtraction: text("raw_extraction").notNull(), // JSON payload
  suggestedTitle: text("suggested_title").notNull(),
  suggestedDate: text("suggested_date").notNull(),
  suggestedPlace: text("suggested_place"),
  suggestedParticipants: text("suggested_participants"), // JSON array
  primarySourceTier: text("primary_source_tier").notNull(),
  assignedLane: text("assigned_lane").notNull(), // auto-publish, provisional, human-review
  duplicateMatchId: text("duplicate_match_id").references(() => events.id),
  duplicateSimilarity: doublePrecision("duplicate_similarity"),
  status: text("status").default("pending").notNull(), // pending, approved, merged, rejected
  rejectionReason: text("rejection_reason"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const reviewDecisions = pgTable("review_decisions", {
  id: serial("id").primaryKey(),
  candidateId: text("candidate_id")
    .references(() => candidateEvents.id, { onDelete: "cascade" })
    .notNull(),
  decision: text("decision").notNull(), // approved, merged, rejected, edited
  decidedBy: text("decided_by").notNull(),
  notes: text("notes"),
  decidedAt: timestamp("decided_at").defaultNow().notNull(),
});

export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  eventId: text("event_id"),
  candidateId: text("candidate_id"),
  action: text("action").notNull(), // discovered, extracted, deduplicated, auto-published, reviewed, merged, updated, unpublished
  ruleId: text("rule_id"),
  details: text("details").notNull(), // JSON string
  recordedAt: timestamp("recorded_at").defaultNow().notNull(),
});

// ==========================================
// 6. Milestones, Achievements & Topics
// ==========================================

export const personMilestones = pgTable(
  "person_milestones",
  {
    id: serial("id").primaryKey(),
    personId: text("person_id")
      .references(() => people.id, { onDelete: "cascade" })
      .notNull(),
    title: text("title").notNull(),
    category: text("category").notNull(), // achievement, record, statistic, honor, landmark-fact
    date: text("date").notNull(),
    year: integer("year").notNull(),
    description: text("description"),
    metricOrStat: text("metric_or_stat"),
    sourceId: text("source_id").references(() => sources.id),
    recordStatus: text("record_status").default("active").notNull(),
    supersededById: integer("superseded_by_id").references((): AnyPgColumn => personMilestones.id),
    supersededAt: timestamp("superseded_at", { withTimezone: true }),
    correctionReason: text("correction_reason"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("person_milestones_person_title_year_idx").on(t.personId, t.title, t.year),
  ]
);

export const topics = pgTable("topics", {
  id: text("id").primaryKey(), // e.g. "topic-911", "topic-iraq-war"
  slug: text("slug").unique().notNull(),
  name: text("name").notNull(),
  category: text("category").notNull(), // geopolitics, conflict, economy, diplomacy, technology, investigation
  summary: text("summary"),
  startedDate: text("started_date"),
  endedDate: text("ended_date"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const eventTopics = pgTable("event_topics", {
  id: serial("id").primaryKey(),
  eventId: text("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  topicId: text("topic_id")
    .references(() => topics.id, { onDelete: "cascade" })
    .notNull(),
  relationshipType: text("relationship_type").default("primary-topic").notNull(),
  relevance: doublePrecision("relevance").default(1.0).notNull(),
});

// ==========================================
// 7. Structured Demographics & Person Stays
// ==========================================

export const personEducation = pgTable("person_education", {
  id: text("id").primaryKey(),
  personId: text("person_id")
    .references(() => people.id, { onDelete: "cascade" })
    .notNull(),
  institution: text("institution").notNull(),
  location: text("location"),
  startDate: text("start_date"),
  endDate: text("end_date"),
  qualification: text("qualification"),
  subject: text("subject"),
  degree: text("degree"),
  honours: text("honours"),
  completedStatus: text("completed_status").default("completed").notNull(),
  sourceId: text("source_id").references(() => sources.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const personCareer = pgTable("person_career", {
  id: text("id").primaryKey(),
  personId: text("person_id")
    .references(() => people.id, { onDelete: "cascade" })
    .notNull(),
  organisationName: text("organisation_name").notNull(),
  positionTitle: text("position_title").notNull(),
  occupationCategory: text("occupation_category"),
  startDate: text("start_date"),
  endDate: text("end_date"),
  location: text("location"),
  appointmentMethod: text("appointment_method"),
  predecessor: text("predecessor"),
  successor: text("successor"),
  notes: text("notes"),
  isCurrent: boolean("is_current").default(false),
  sourceId: text("source_id").references(() => sources.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const personAwards = pgTable("person_awards", {
  id: text("id").primaryKey(),
  personId: text("person_id")
    .references(() => people.id, { onDelete: "cascade" })
    .notNull(),
  awardName: text("award_name").notNull(),
  awardingBody: text("awarding_body").notNull(),
  category: text("category"),
  awardYear: integer("award_year"),
  result: text("result").default("winner").notNull(),
  citationReason: text("citation_reason"),
  sourceId: text("source_id").references(() => sources.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const personWorks = pgTable("person_works", {
  id: text("id").primaryKey(),
  personId: text("person_id")
    .references(() => people.id, { onDelete: "cascade" })
    .notNull(),
  workTitle: text("work_title").notNull(),
  workType: text("work_type").notNull(),
  releaseDate: text("release_date"),
  publisherOrVenue: text("publisher_or_venue"),
  significanceNote: text("significance_note"),
  sourceId: text("source_id").references(() => sources.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const personStays = pgTable("person_stays", {
  id: text("id").primaryKey(), // e.g. "stay-netanyahu-balfour-jerusalem"
  personId: text("person_id")
    .references(() => people.id, { onDelete: "cascade" })
    .notNull(),
  venueName: text("venue_name").notNull(),
  stayName: text("stay_name"),
  stayType: text("stay_type").default("official_residence").notNull(), // hotel, official_residence, private_home, embassy, military_base
  city: text("city").notNull(),
  country: text("country").notNull(),
  latitude: doublePrecision("latitude").notNull(),
  longitude: doublePrecision("longitude").notNull(),
  startDate: text("start_date").notNull(),
  endDate: text("end_date"),
  isBaseOfOperations: boolean("is_base_of_operations").default(false).notNull(),
  isPrimaryResidence: boolean("is_primary_residence").default(false).notNull(),
  securityLevel: text("security_level"),
  notes: text("notes"),
  sourceId: text("source_id").references(() => sources.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const eventPersonLocations = pgTable("event_person_locations", {
  id: serial("id").primaryKey(),
  eventPersonId: text("event_person_id")
    .references(() => eventPeople.id, { onDelete: "cascade" })
    .notNull(),
  placeId: text("place_id").references(() => places.id),
  venueId: text("venue_id").references(() => venues.id),
  latitude: doublePrecision("latitude").notNull(),
  longitude: doublePrecision("longitude").notNull(),
  coordinatePrecision: text("coordinate_precision").default("exact-position").notNull(),
  uncertaintyRadiusMetres: integer("uncertainty_radius_metres"),
  localStartTime: text("local_start_time"),
  localEndTime: text("local_end_time"),
  isPrincipalLocation: boolean("is_principal_location").default(true).notNull(),
  locationBasis: text("location_basis").default("archival-record").notNull(),
  confidence: text("confidence").default("limited").notNull(),
  publicVisibility: text("public_visibility").default("approximate").notNull(),
});

