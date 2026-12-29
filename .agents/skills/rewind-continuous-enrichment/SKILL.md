---
name: rewind-continuous-enrichment
description: >-
  Continuous forensic crawling, gap-auditing, geocoding, deduplication, and
  database enrichment workflow for the REWiND Evidence Atlas. Use when finding
  missing fields in Supabase, crawling primary sources with Firecrawl/Tavily,
  geocoding venues with Mapbox, or organizing and populating historical records.
---

# REWiND Continuous Crawling & Database Enrichment

Use this repeatable 6-stage workflow to discover gaps in the live Supabase PostgreSQL database, crawl authoritative primary/secondary sources, geocode missing venues, and safely populate or enrich REWiND records without violating forensic data invariants.

---

## Stage 1: Audit Database & Geospatial Gaps

Run the read-only diagnostic commands from the workspace root before crawling:

```bash
npm run db:audit-gaps -- --json
npm run geo:verify
npm run sources:trust
```

Or inspect live counts directly via the `supabase-rewind` MCP server (`public.people`, `public.events`, `public.places`, `public.venues`, `public.addresses`, `public.candidate_events`, `public.sources`).

Target priority queues:
- **People**: missing `birth_date`, `nationality` (or `'International'`), `summary`, `inclusion_basis`, `citizenship`, `languages`, `wikidata_id`, or `public.person_roles`.
- **Events**: missing `description`, `venue_id`, `address_id`, `place_id`, `local_start_time`, `public.event_sources`, or `public.event_participants` / `public.event_people`.
- **Geospatial**: `places`, `venues` (`is_mobile_vessel = false`), or `addresses` with `NULL` or `(0, 0)` coordinates.
- **Review & Provenance**: `candidate_events` with `status = 'pending'` and `sources` missing `url` / `archive_url` or `publication_date`.

---

## Stage 2: Discover Primary & Secondary Sources

Follow the evidentiary tiers in [SOURCE_POLICY.md](../../../docs/policy/SOURCE_POLICY.md) and [METHODOLOGY.md](../../../docs/METHODOLOGY.md):

1. Use **Tavily MCP** (or web search) to locate official transcripts, parliamentary records (Hansard, Congressional Record, Knesset), official gazettes, UK Court Circular, UN Digital Library, C-SPAN archives, and contemporary wire reports.
2. Never use unverified blogs, partisan commentary, or fabricated citations as primary support.

---

## Stage 3: Crawl & Extract Structured Evidence

1. Use **Firecrawl MCP** to scrape/crawl authoritative source URLs into clean Markdown or structured JSON matching `RawEvidenceItem` in `lib/ingestion/types.ts`.
2. Capture:
   - Exact source URL, publisher, publication date, and source tier (`tier-a` through `tier-d`).
   - Exact ISO-8601 date and `temporalPrecision` (`exact-minute`, `exact-day`, `month`, `year`, `decade`).
   - Complete participant list distinguishing **official title/office** (`role`) from **event capacity** (`association` / `involvementType`).
   - Verbatim supporting excerpts for claims and quotes.

---

## Stage 4: Geocode & Verify Coordinates

1. Use **Mapbox MCP** to geocode missing venue, building, or city coordinates and resolve structured address components (`public.addresses`).
2. Cross-check coordinates against country bounding boxes via `npm run geo:verify` (`scripts/verify-spatial-coordinates.ts`) to prevent inverted lat/lng or Null Island `(0, 0)` errors.
3. Ensure `event_person_locations` respects `public_visibility = 'public-exact'` RLS invariants.

---

## Stage 5: Deduplicate & Ingest Safely

Strictly enforce all invariants from [AGENTS.md](../../../AGENTS.md):

1. **Permanent Addition & Non-Deletion**: NEVER delete an existing person, event, place, venue, source, milestone, or role—even if sparse. Enrich in place or mark disputed records `"disputed"` / `"limited"`.
2. **Default Evidentiary Confidence**: Default uncorroborated claims, presence records, and fallback records to `"limited"` (never `"confirmed"` or `"strong"`).
3. **Database-First Deduplication**: Route new events through `processCandidateEvent` / `findDuplicateEventAsync` (`lib/ingestion/pipeline.ts`). Generate deterministic collision suffixes (`evt-...-2`, `evt-...-3`) for distinct events sharing a date and base slug.
4. **Royal & Biographical Naming Standard**: Keep personal names comma-free (`[Single Primary Title] [Given Name (+ Regnal Numeral)]`); store subsidiary styles and birth names in `person_aliases`, `full_birth_name`, and `person_roles`.
5. **Claim Sync & Self-Pair Guards**: Track `persistedClaimIds` to avoid duplicate claims and guard relationship pairs (`slugA !== slugB`).

---

## Stage 6: Persist, Re-Audit & Schedule

1. Apply verified updates via `supabase-rewind` MCP, `npm run db:enrich`, or `npm run ingest:run`.
2. Re-run `npm run db:audit-gaps` and `npm run geo:verify` to confirm gaps decreased and zero anomalies were introduced.
3. For recurring autonomous sweeps, recommend `/schedule` to run periodic gap audits and candidate source discovery against the live database.
