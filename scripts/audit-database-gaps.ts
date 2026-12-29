/**
 * REWIND EVIDENCE ATLAS — CONTINUOUS DATABASE GAP AUDIT SCRIPT
 *
 * Read-only diagnostic report identifying incomplete records across the live
 * Supabase PostgreSQL database so enrichment & crawling workflows can target
 * exact gaps without guessing or deleting sparse records.
 *
 * Usage:
 *   npx tsx scripts/audit-database-gaps.ts [--json] [--limit=15]
 */

import postgres from "postgres";
import { getPostgresSslConfig, isLocalDatabaseHost } from "../lib/db/client";

if (
  typeof (process as unknown as { loadEnvFile?: (path?: string) => void })
    .loadEnvFile === "function"
) {
  try {
    (
      process as unknown as { loadEnvFile: (path?: string) => void }
    ).loadEnvFile(".env.local");
  } catch {}
  try {
    (
      process as unknown as { loadEnvFile: (path?: string) => void }
    ).loadEnvFile();
  } catch {}
}

interface CliOptions {
  help: boolean;
  json: boolean;
  limit: number;
}

function parseCliArgs(argv: string[]): CliOptions {
  let help = false;
  let json = false;
  let limit = 15;

  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--json") {
      json = true;
    } else if (arg.startsWith("--limit=")) {
      const raw = arg.slice("--limit=".length).trim();
      if (!/^\d+$/.test(raw)) {
        throw new Error(`Invalid --limit value "${raw}": expected positive integer (1-100).`);
      }
      const parsed = Number.parseInt(raw, 10);
      if (parsed < 1 || parsed > 100) {
        throw new Error(`Invalid --limit value ${parsed}: must be between 1 and 100.`);
      }
      limit = parsed;
    } else {
      throw new Error(`Unknown argument "${arg}". Run with --help for usage.`);
    }
  }

  return { help, json, limit };
}

function printHelp() {
  console.log(`REWiND Evidence Atlas — Database Gap Audit

Usage:
  npx tsx scripts/audit-database-gaps.ts [options]

Options:
  --json         Emit structured JSON for automated ingestion / MCP agents
  --limit=<1-100> Maximum sample slugs/IDs per gap category (default: 15)
  --help, -h     Show this help message`);
}

async function main() {
  const options = parseCliArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connectionString) {
    console.error("ERROR: DATABASE_URL or POSTGRES_URL is not set.");
    process.exit(1);
  }

  const isLocal = isLocalDatabaseHost(connectionString);
  const sql = postgres(connectionString, {
    max: 3,
    idle_timeout: 20,
    connect_timeout: 15,
    ssl: getPostgresSslConfig(isLocal),
    prepare: false,
  });

  try {
    const [peopleSummary] = await sql`
      SELECT
        count(*)::int AS total,
        count(*) FILTER (WHERE birth_date IS NULL OR trim(birth_date) = '')::int AS missing_birth_date,
        count(*) FILTER (WHERE nationality IS NULL OR trim(nationality) = '' OR nationality = 'International')::int AS missing_nationality,
        count(*) FILTER (WHERE summary IS NULL OR trim(summary) = '')::int AS missing_summary,
        count(*) FILTER (WHERE inclusion_basis IS NULL OR cardinality(inclusion_basis) = 0)::int AS missing_inclusion_basis,
        count(*) FILTER (WHERE citizenship IS NULL OR cardinality(citizenship) = 0)::int AS missing_citizenship,
        count(*) FILTER (WHERE languages IS NULL OR cardinality(languages) = 0)::int AS missing_languages,
        count(*) FILTER (WHERE wikidata_id IS NULL OR trim(wikidata_id) = '')::int AS missing_wikidata_id,
        count(*) FILTER (
          WHERE NOT EXISTS (
            SELECT 1 FROM public.person_roles pr WHERE pr.person_id = p.id
          )
        )::int AS missing_roles
      FROM public.people p
    `;

    const peopleSamples = await sql`
      SELECT
        p.slug,
        p.display_name AS "displayName",
        ARRAY_REMOVE(ARRAY[
          CASE WHEN p.birth_date IS NULL OR trim(p.birth_date) = '' THEN 'birth_date' END,
          CASE WHEN p.nationality IS NULL OR trim(p.nationality) = '' OR p.nationality = 'International' THEN 'nationality' END,
          CASE WHEN p.summary IS NULL OR trim(p.summary) = '' THEN 'summary' END,
          CASE WHEN p.inclusion_basis IS NULL OR cardinality(p.inclusion_basis) = 0 THEN 'inclusion_basis' END,
          CASE WHEN p.citizenship IS NULL OR cardinality(p.citizenship) = 0 THEN 'citizenship' END,
          CASE WHEN p.languages IS NULL OR cardinality(p.languages) = 0 THEN 'languages' END,
          CASE WHEN p.wikidata_id IS NULL OR trim(p.wikidata_id) = '' THEN 'wikidata_id' END,
          CASE WHEN NOT EXISTS (SELECT 1 FROM public.person_roles pr WHERE pr.person_id = p.id) THEN 'roles' END
        ], NULL) AS "missingFields"
      FROM public.people p
      WHERE
        p.birth_date IS NULL OR trim(p.birth_date) = ''
        OR p.nationality IS NULL OR trim(p.nationality) = '' OR p.nationality = 'International'
        OR p.summary IS NULL OR trim(p.summary) = ''
        OR p.inclusion_basis IS NULL OR cardinality(p.inclusion_basis) = 0
        OR p.citizenship IS NULL OR cardinality(p.citizenship) = 0
        OR p.languages IS NULL OR cardinality(p.languages) = 0
        OR p.wikidata_id IS NULL OR trim(p.wikidata_id) = ''
        OR NOT EXISTS (SELECT 1 FROM public.person_roles pr WHERE pr.person_id = p.id)
      ORDER BY p.updated_at ASC, p.slug ASC
      LIMIT ${options.limit}
    `;

    const [{ hasLegacyEventParticipants }] = await sql`
      SELECT to_regclass('public.event_participants') IS NOT NULL AS "hasLegacyEventParticipants"
    `;

    const [eventsSummary] = hasLegacyEventParticipants
      ? await sql`
          SELECT
            count(*)::int AS total,
            count(*) FILTER (WHERE description IS NULL OR trim(description) = '')::int AS missing_description,
            count(*) FILTER (WHERE venue_id IS NULL)::int AS missing_venue_id,
            count(*) FILTER (WHERE address_id IS NULL)::int AS missing_address_id,
            count(*) FILTER (WHERE place_id IS NULL)::int AS missing_place_id,
            count(*) FILTER (WHERE local_start_time IS NULL OR trim(local_start_time) = '')::int AS missing_local_start_time,
            count(*) FILTER (
              WHERE NOT EXISTS (
                SELECT 1 FROM public.event_sources es WHERE es.event_id = e.id
              )
            )::int AS missing_sources,
            count(*) FILTER (
              WHERE NOT EXISTS (
                SELECT 1 FROM public.event_participants ep WHERE ep.event_id = e.id
              )
              AND NOT EXISTS (
                SELECT 1 FROM public.event_people epl WHERE epl.event_id = e.id
              )
            )::int AS missing_participants,
            count(*) FILTER (WHERE verification_status <> 'verified' OR confidence_score < 0.7)::int AS unverified_or_low_confidence
          FROM public.events e
        `
      : await sql`
          SELECT
            count(*)::int AS total,
            count(*) FILTER (WHERE description IS NULL OR trim(description) = '')::int AS missing_description,
            count(*) FILTER (WHERE venue_id IS NULL)::int AS missing_venue_id,
            count(*) FILTER (WHERE address_id IS NULL)::int AS missing_address_id,
            count(*) FILTER (WHERE place_id IS NULL)::int AS missing_place_id,
            count(*) FILTER (WHERE local_start_time IS NULL OR trim(local_start_time) = '')::int AS missing_local_start_time,
            count(*) FILTER (
              WHERE NOT EXISTS (
                SELECT 1 FROM public.event_sources es WHERE es.event_id = e.id
              )
            )::int AS missing_sources,
            count(*) FILTER (
              WHERE NOT EXISTS (
                SELECT 1 FROM public.event_people epl WHERE epl.event_id = e.id
              )
            )::int AS missing_participants,
            count(*) FILTER (WHERE verification_status <> 'verified' OR confidence_score < 0.7)::int AS unverified_or_low_confidence
          FROM public.events e
        `;

    const eventSamples = hasLegacyEventParticipants
      ? await sql`
          SELECT
            e.slug,
            e.title,
            e.start_date AS "startDate",
            ARRAY_REMOVE(ARRAY[
              CASE WHEN e.description IS NULL OR trim(e.description) = '' THEN 'description' END,
              CASE WHEN e.venue_id IS NULL THEN 'venue_id' END,
              CASE WHEN e.address_id IS NULL THEN 'address_id' END,
              CASE WHEN e.place_id IS NULL THEN 'place_id' END,
              CASE WHEN e.local_start_time IS NULL OR trim(e.local_start_time) = '' THEN 'local_start_time' END,
              CASE WHEN NOT EXISTS (SELECT 1 FROM public.event_sources es WHERE es.event_id = e.id) THEN 'sources' END,
              CASE WHEN NOT EXISTS (SELECT 1 FROM public.event_participants ep WHERE ep.event_id = e.id)
                    AND NOT EXISTS (SELECT 1 FROM public.event_people epl WHERE epl.event_id = e.id) THEN 'participants' END,
              CASE WHEN e.verification_status <> 'verified' OR e.confidence_score < 0.7 THEN 'verification_or_confidence' END
            ], NULL) AS "missingFields"
          FROM public.events e
          WHERE
            e.description IS NULL OR trim(e.description) = ''
            OR e.venue_id IS NULL
            OR e.address_id IS NULL
            OR e.place_id IS NULL
            OR e.local_start_time IS NULL OR trim(e.local_start_time) = ''
            OR NOT EXISTS (SELECT 1 FROM public.event_sources es WHERE es.event_id = e.id)
            OR (
              NOT EXISTS (SELECT 1 FROM public.event_participants ep WHERE ep.event_id = e.id)
              AND NOT EXISTS (SELECT 1 FROM public.event_people epl WHERE epl.event_id = e.id)
            )
            OR e.verification_status <> 'verified'
            OR e.confidence_score < 0.7
          ORDER BY e.start_date DESC, e.slug ASC
          LIMIT ${options.limit}
        `
      : await sql`
          SELECT
            e.slug,
            e.title,
            e.start_date AS "startDate",
            ARRAY_REMOVE(ARRAY[
              CASE WHEN e.description IS NULL OR trim(e.description) = '' THEN 'description' END,
              CASE WHEN e.venue_id IS NULL THEN 'venue_id' END,
              CASE WHEN e.address_id IS NULL THEN 'address_id' END,
              CASE WHEN e.place_id IS NULL THEN 'place_id' END,
              CASE WHEN e.local_start_time IS NULL OR trim(e.local_start_time) = '' THEN 'local_start_time' END,
              CASE WHEN NOT EXISTS (SELECT 1 FROM public.event_sources es WHERE es.event_id = e.id) THEN 'sources' END,
              CASE WHEN NOT EXISTS (SELECT 1 FROM public.event_people epl WHERE epl.event_id = e.id) THEN 'participants' END,
              CASE WHEN e.verification_status <> 'verified' OR e.confidence_score < 0.7 THEN 'verification_or_confidence' END
            ], NULL) AS "missingFields"
          FROM public.events e
          WHERE
            e.description IS NULL OR trim(e.description) = ''
            OR e.venue_id IS NULL
            OR e.address_id IS NULL
            OR e.place_id IS NULL
            OR e.local_start_time IS NULL OR trim(e.local_start_time) = ''
            OR NOT EXISTS (SELECT 1 FROM public.event_sources es WHERE es.event_id = e.id)
            OR NOT EXISTS (SELECT 1 FROM public.event_people epl WHERE epl.event_id = e.id)
            OR e.verification_status <> 'verified'
            OR e.confidence_score < 0.7
          ORDER BY e.start_date DESC, e.slug ASC
          LIMIT ${options.limit}
        `;

    const [geoSummary] = await sql`
      SELECT
        (SELECT count(*)::int FROM public.places) AS places_total,
        (SELECT count(*)::int FROM public.places WHERE latitude IS NULL OR longitude IS NULL OR (latitude = 0 AND longitude = 0)) AS places_missing_coords,
        (SELECT count(*)::int FROM public.venues) AS venues_total,
        (SELECT count(*)::int FROM public.venues WHERE is_mobile_vessel = false AND (latitude IS NULL OR longitude IS NULL OR (latitude = 0 AND longitude = 0))) AS venues_missing_coords,
        (SELECT count(*)::int FROM public.addresses) AS addresses_total,
        (SELECT count(*)::int FROM public.addresses WHERE latitude IS NULL OR longitude IS NULL OR (latitude = 0 AND longitude = 0)) AS addresses_missing_coords
    `;

    const placeCoordSamples = await sql`
      SELECT id, slug, venue, city, country
      FROM public.places
      WHERE latitude IS NULL OR longitude IS NULL OR (latitude = 0 AND longitude = 0)
      ORDER BY id ASC
      LIMIT ${options.limit}
    `;

    const venueCoordSamples = await sql`
      SELECT id, name, address_id AS "addressId"
      FROM public.venues
      WHERE is_mobile_vessel = false
        AND (latitude IS NULL OR longitude IS NULL OR (latitude = 0 AND longitude = 0))
      ORDER BY id ASC
      LIMIT ${options.limit}
    `;

    const [queueSummary] = await sql`
      SELECT
        (SELECT count(*)::int FROM public.candidate_events WHERE status = 'pending') AS pending_candidates,
        (SELECT count(*)::int FROM public.candidate_events WHERE status = 'pending' AND assigned_lane = 'human-review') AS human_review_candidates,
        (SELECT count(*)::int FROM public.sources) AS sources_total,
        (SELECT count(*)::int FROM public.sources WHERE (url IS NULL OR trim(url) = '') AND (archive_url IS NULL OR trim(archive_url) = '')) AS sources_missing_urls,
        (SELECT count(*)::int FROM public.sources WHERE publication_date IS NULL OR trim(publication_date) = '') AS sources_missing_pub_date
    `;

    const report = {
      generatedAt: new Date().toISOString(),
      limitPerCategory: options.limit,
      people: {
        summary: peopleSummary,
        sampleGaps: peopleSamples,
      },
      events: {
        summary: eventsSummary,
        sampleGaps: eventSamples,
      },
      geospatial: {
        summary: geoSummary,
        placesMissingCoords: placeCoordSamples,
        venuesMissingCoords: venueCoordSamples,
      },
      ingestionAndSources: {
        summary: queueSummary,
      },
    };

    if (options.json) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    console.log("================================================================================");
    console.log("REWiND Evidence Atlas — Continuous Database Gap Audit");
    console.log(`Generated: ${report.generatedAt}`);
    console.log("================================================================================");

    console.log("\n[1] PEOPLE GAPS (public.people)");
    console.log(`  Total:                     ${peopleSummary.total}`);
    console.log(`  Missing birth_date:        ${peopleSummary.missing_birth_date}`);
    console.log(`  Missing/Intl nationality:  ${peopleSummary.missing_nationality}`);
    console.log(`  Missing summary:           ${peopleSummary.missing_summary}`);
    console.log(`  Missing inclusion_basis:   ${peopleSummary.missing_inclusion_basis}`);
    console.log(`  Missing citizenship:       ${peopleSummary.missing_citizenship}`);
    console.log(`  Missing languages:         ${peopleSummary.missing_languages}`);
    console.log(`  Missing wikidata_id:       ${peopleSummary.missing_wikidata_id}`);
    console.log(`  Missing person_roles:      ${peopleSummary.missing_roles}`);
    if (peopleSamples.length > 0) {
      console.log(`  Top ${peopleSamples.length} People Gaps:`);
      for (const p of peopleSamples) {
        console.log(`    - ${p.slug} (${p.displayName}): [${(p.missingFields as string[]).join(", ")}]`);
      }
    }

    console.log("\n[2] EVENT GAPS (public.events)");
    console.log(`  Total:                     ${eventsSummary.total}`);
    console.log(`  Missing description:       ${eventsSummary.missing_description}`);
    console.log(`  Missing venue_id:          ${eventsSummary.missing_venue_id}`);
    console.log(`  Missing address_id:        ${eventsSummary.missing_address_id}`);
    console.log(`  Missing place_id:          ${eventsSummary.missing_place_id}`);
    console.log(`  Missing local_start_time:  ${eventsSummary.missing_local_start_time}`);
    console.log(`  Missing event_sources:     ${eventsSummary.missing_sources}`);
    console.log(`  Missing participants:      ${eventsSummary.missing_participants}`);
    console.log(`  Unverified / <0.7 conf:    ${eventsSummary.unverified_or_low_confidence}`);
    if (eventSamples.length > 0) {
      console.log(`  Top ${eventSamples.length} Event Gaps:`);
      for (const e of eventSamples) {
        console.log(`    - ${e.slug} (${e.startDate}): [${(e.missingFields as string[]).join(", ")}]`);
      }
    }

    console.log("\n[3] GEOSPATIAL GAPS (places / venues / addresses)");
    console.log(`  Places missing coords:     ${geoSummary.places_missing_coords} / ${geoSummary.places_total}`);
    console.log(`  Venues missing coords:     ${geoSummary.venues_missing_coords} / ${geoSummary.venues_total}`);
    console.log(`  Addresses missing coords:  ${geoSummary.addresses_missing_coords} / ${geoSummary.addresses_total}`);

    console.log("\n[4] INGESTION QUEUE & SOURCE PROVENANCE");
    console.log(`  Pending candidates:        ${queueSummary.pending_candidates} (human-review: ${queueSummary.human_review_candidates})`);
    console.log(`  Sources missing URLs:      ${queueSummary.sources_missing_urls} / ${queueSummary.sources_total}`);
    console.log(`  Sources missing pub date:  ${queueSummary.sources_missing_pub_date} / ${queueSummary.sources_total}`);
    console.log("================================================================================");
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error("ERROR:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
