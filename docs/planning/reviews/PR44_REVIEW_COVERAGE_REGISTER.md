---
id: PLN-REV-001
title: PR #44 Option A Review Coverage Register
domain: planning
authority: reference
status: accepted
implementation_status: verified
scope: Dependency-aware subsystem audit coverage register (136 PR #44 files + sibling callers + forward migration 20260904200000), P0/P1 reconciliation matrix, non-production migration rehearsal results, and verification evidence
reviewed_at: 2026-12-29
governed_by:
  - GOV-CTX-001
depends_on: []
---

# REWiND PR #44 — Option A Review Coverage Register

> **Branch**: `feature/architecture-taxonomy-and-agent-decision-standards` (base: `origin/main` @ `1086f440`, original PR HEAD: `58b489f`)
> **Scope**: All **136** files changed in PR #44, plus **2** audited sibling callers ([TimelineComparison.tsx](../../../components/rewind/TimelineComparison.tsx), [roles.ts](../../../lib/rewind/roles.ts)) and **1** new forward migration ([20260904200000_reconcile_bio_tables_and_verification_cleanup.sql](../../../supabase/migrations/20260904200000_reconcile_bio_tables_and_verification_cleanup.sql)).
> **Strategy**: Option A — Retain PR #44 intact (no split). Audits were partitioned into 6 dependency-aware subsystems (`S1`–`S6`). PR #44 is not merged, and live Supabase was not modified.

> [!IMPORTANT]
> **Pending Forward Migration**: Prior PR #44 migrations (`20260904120000`–`20260904190000`) are already applied in live Supabase. The new forward migration [`20260904200000_reconcile_bio_tables_and_verification_cleanup.sql`](../../../supabase/migrations/20260904200000_reconcile_bio_tables_and_verification_cleanup.sql) is registered in [`scripts/apply-all-migrations.mjs`](../../../scripts/apply-all-migrations.mjs), rehearsed in ephemeral local PostgreSQL, and **ready for `npm run db:migrate`** — it has **not** been applied to live Supabase.

---

## 1. Systemic Recurring Defect Classes (`DC-1`–`DC-10`)

| ID | Defect Class | Representative Failure Pattern | Subsystems Affected | Resolution Pattern |
| :--- | :--- | :--- | :--- | :--- |
| **DC-1** | **Fail-Open Publication & Verification** | Missing `publication_status = 'published'` filters, `retracted` events leaking into reads, default confidence above `"limited"`, and unchecked `verification_eligible = true` links. | S1, S2, S3, S4 | Enforced fail-closed `publication_status = 'published'` + `verification_status != 'retracted'`, strict `"limited"` default confidence, and fetch-corroboration gating on promotion. |
| **DC-2** | **Incomplete Temporal / Spatial Corroboration** | Duplicate/merge/approve/slug-collision paths dropping `endDate`, `temporalPrecision`, clock times, `subvenue`, or room boundaries (`Room 1` vs `Room 10`, `Room 2-A` vs `Room 2-B`). | S2, S3 | Passed full 7-field temporal bounds + target venue/city/subvenue/participants + `requireExplicitTemporalSupport` across `pipeline.ts`, `evidence-service.ts`, and `source-verification.ts`; hardened alphanumeric room boundary regex. |
| **DC-3** | **Ambiguous Entity / Place Resolution** | Multiple exact person matches or multiple distinct DB place matches falling through to an arbitrary first hit. | S2 | Fail closed immediately (`personId: null` / `pl-ambiguous-*`, `confidence: 0`, `matchedExisting: false`) whenever >1 distinct match exists. |
| **DC-4** | **Non-Deletion Invariant Violations** | Blind `DELETE` statements in corpus sync or dropping non-seed `event_sources` links on `occurrenceChanged`. | S2 | Converted blind deletes to additive upserts/updates; preserved non-seed `event_sources` links with `verificationEligible: false` and `CORPUS_OCCURRENCE_INVALIDATED_REASON`. |
| **DC-5** | **SSRF, CSRF, Secret Leakage & Error Scrubbing** | Unvalidated outbound fetch URLs/redirects, raw DB errors rendered to users/APIs, API keys passed in query strings, missing secret redaction in CI logs, writable MCP config. | S2, S3, S6 | Added `assertSafePublicHttpUrl` + manual redirect loop (max 5 hops), scrubbed 500/UI error messages, `Cache-Control: no-store`, `x-goog-api-key` header + `redactSecrets`, and `read_only=true` in `.mcp.json`. |
| **DC-6** | **Identity, Name & Address Normalization Bugs** | Case-insensitive regnal stripping breaking `"Xi Jinping"` / `"Malcolm X"`, fabricated `"Prince"` fallback, `#FL` stripped as bare state, 4-digit US street number stripped as Euro postcode, Boston/LA & FL/CA matching, Peres honor dedup. | S1, S4 | Hardened `REGNAL_ORDINAL_REGEX`, `getMonogram`, `extractPersonNameParts`, `formatStandardPersonName`, `filterDistinctAwards`, `stripTrailingPostalSuffix`, and `matchesStreetAddressIdentity`. |
| **DC-7** | **Biographical Schema / Migration Drift** | Fresh DB migrations missing legacy->canonical backfill, `NOT NULL` / `DEFAULT` parity on 4 bio tables; missing FK/default on `event_topics.topic_id`; redundant `idx_person_roles_person_id`. | S1 | Reconciled `db/schema.ts`, `db/schema-v2.ts`, and forward migration `20260904200000` (with guarded legacy-column backfills and `event_topics_topic_id_fkey`). |
| **DC-8** | **WCAG 2.1 AA, ARIA & Contrast Regressions** | Duplicate `<h1>`, inline `outline: none`, missing roving tab/listbox ARIA, non-error empty states using `role="alert"`, banned `#64748b`, low-contrast `#d97706` on white, CSS duplicate block & missing `-webkit-appearance`. | S3, S4, S5 | Fixed heading hierarchy, restored focus rings, added WAI-ARIA Tabs & Combobox patterns, changed empty states to `role="status"`, replaced `#64748b` with `#475569` and `#d97706` hover with `#b45309`, removed duplicate CSS block. |
| **DC-9** | **Biographical Data & External ID Errors** | Fabricated sequential VIAF IDs, cross-person Wikidata/VIAF collisions, duplicate published royal seed rows, comma-chained royal titles, `musaad-al-aiban` year-precision `-01-01`, outdated Jimmy Carter living status. | S4 | Cleared 11 fabricated VIAF IDs to `null`, corrected verified Wikidata/VIAF mismatches, marked duplicate `king-charles-iii` & `prince-andrew` seeds as `"merged"` (matching live DB), fixed `musaad-al-aiban` to `"1957"`, fixed Jimmy Carter (`2024-12-29`, `isLiving: false`), enforced comma-free royal naming. |
| **DC-10** | **Doc-to-Code Drift & Fragile CI Parsers** | Stale references to nonexistent `data/rewind-seed.ts` & `lib/ingestion/autopublish.ts`; runtime enum drift; orphaned `OPS-IDE-001`; regex fence stripping broken by 4-backtick / tilde fences; fail-open git diff errors. | S6 | Replaced stale paths, aligned enums & Royal Naming Standard across docs, linked `OPS-IDE-001`, registered PR #44 modules/migration in `DOCUMENT_REGISTER.json`, implemented CommonMark stateful fence scanner & fail-closed CI checks. |

---

## 2. P0/P1 Reconciliation Matrix Across Subsystems S1–S6

| Subsystem | Findings Reconciled | Status & Verification Notes |
| :--- | :--- | :--- |
| **S1** | P0 #1 (bio schema + `event_topics` FK/default), P1 #2 (`FL`/`NO`/`RM`/`Ste-`), P1 #3 (same-country city & US state conflict), P1 #4 (`Xi Jinping`/`Malcolm X`), P1 #5 (non-Latin address + `DC`/`USA` dedup), P1 #6 (`verification_eligible` repair across non-verified statuses & invalid fetches) | **All Resolved & Verified**: `db/schema.ts`, `db/schema-v2.ts`, `20260904200000` (guarded legacy backfill + `NOT NULL` + `event_topics_topic_id_fkey`), `lib/rewind/utils.ts`, and `Option A` behavioral tests. *(Minor non-blocking note: `db/schema.ts` index/constraint naming parity on pre-existing `person_milestones`/`event_sources`/`sources` left unchanged to avoid destructive Drizzle diffs.)* |
| **S2** | P0 #1 (`occurrence-changed` invalidation marker), P0 #2 (`pipeline.ts` duplicate + DB slug-collision corroboration against target + `existingLink` check), P0 #3 (`approveCandidate`/`mergeCandidate` 7 temporal bounds + target fields), P1 #4 (room prefix & hyphen regex), P1 #5 (`endDate: null` multi-day rejection), P1 #6 (clock contradiction detection), P1 #7 (default `"limited"` confidence), P1 #8 (ambiguity fail-closed), P1 #9 (non-deletion + hard rejection preservation), P1 #10 (SSRF guard), P1 #11 (`updated_at = NOW()`), P1 #12 (`verifyEvent` mem fallback + `FOR UPDATE`) | **All Resolved & Verified**: Fixed remaining DB slug-collision target-venue/city/participants + `existingLink` hard-rejection & `requireExplicitTemporalSupport` gap in `lib/ingestion/pipeline.ts`; added behavioral tests for `approveCandidate`, `mergeCandidate`, and `verifyEvent` in-memory clock/invalidation paths plus `admin/evidence` CSRF & `no-store`. |
| **S3** | P0 #1 (`merged-candidate-mismatch`), P0 #2 (`retracted` exclusion), P0 #3 (PDF `"limited"` default), P0 #4 (`personSlug` validation + `published`), P0 #5 (`placeSlug: "---"` fail-closed), P1 #6–#15 (ILIKE escaping, prod fallbacks, `supplementalLocationUnavailable`, `addressInheritedFromVenue`, `getPlacesStrict`, `getPlaceBySlug`, pagination bounds, `MapGraphic`, `PlacesExplorer`) | **All Resolved & Verified**: All 15 P0/P1 items implemented and covered by `events.ts`, `places.ts`, `event/[slug]/page.tsx`, `pdf/route.ts`, `MapGraphic.tsx`, `PlacesExplorer.tsx`, `EventExplorer.tsx`, and behavioral tests. |
| **S4** | P0 #1 (`milestones.ts` DB query + `active`/`published`), P0 #2 (`people.ts` fail-closed + `.eq("publication_status","published")` + slug regex), P0 #3 (`relationships.ts` self-pair guard), P0 #4 (`published` filter in `getRelationshipsWithStatus`), P0 #5 (11 fabricated VIAF IDs cleared), P1 #6 (duplicate royals + swapped IDs), P1 #7 (`outline: "none"`), P1 #8 (21 royal house labels), P1 #9 (`app/people/page.tsx` live `eventCounts`), P1 #10 (`topCoAttendees` verified physical), P1 #11 (`isCurrent` + dedup), P1 #12–#14 (see restraint note below) | **All Resolved (Verified Data Only)**: Marked duplicate `king-charles-iii` & `prince-andrew` seeds as `"merged"` (matching live Supabase production; non-deletion preserved) and widened `CanonicalPersonSeed.publicationStatus`. Changed `musaad-al-aiban` `birthDate` from `"1957-01-01"` to `"1957"`. **Evidentiary Restraint**: Unverified 2025/2026 historical claims cited in the S4 report (Ali Khamenei `2026-02-28`, Ali Shamkhani `2026-02-28`, Charlie Kirk `2025-09-10`, Israel PM transition to Gadi Eisenkot `2026-12-10`) were intentionally **not** edited without authoritative primary-source corroboration in this workspace, strictly obeying `AGENTS.md` zero-fabrication rules. |
| **S5** | P0 #1 (`/compare` input & heading contrast + `<option>` styling), P1 #2 (`@layer base` + `@custom-variant dark`), P1 #3 (`/sources` Dossier pill + `.source-meta-subrow`), P1 #4 (`.eyebrow` `#38bdf8`), P1 #5 (118-line duplicate CSS block removed), P1 #6 (`.quote-event-list` scoped), P1 #7 (`/topics` padding), P1 #8 (z-index hierarchy + `env(safe-area-inset-bottom)`) | **All Resolved & Verified**: Zero `#64748b` tokens remain in `app/globals.css`; AST-based contrast & pairing checks pass in `tests/ui-components.test.mjs`. |
| **S6** | P1-1 (`x-goog-api-key` + `redactSecrets`), P1-2 (CommonMark 4-backtick/tilde fence scanner), P1-3 (fail-closed `git diff` & CI `PR_NUMBER`), P1-4 (stale doc paths removed + `AGENTS.md` Section 7 `fs.existsSync()` test), P1-5 (enum & Royal Naming Standard alignment), P2-1..P2-4 (timeouts, pagination, 65k cap, `.mcp.json` `read_only=true`, `DOCUMENT_REGISTER.json`, `OPS-IDE-001` backlink, `hmr: false` & `fetchProvenance:`) | **All Resolved & Verified**: Verified by `npm run docs:validate` (0 errors) and `Option A` behavioral regression tests. |

### Test Assertion Integrity Check
Updated test assertions were reviewed against `git diff`: **zero assertions were weakened**.
- `tests/pr44-stabilization-and-concurrency.test.mjs`: Updated `reconciledLinks.length` from `1` to `2` to assert **preservation** of non-seed links with `verificationEligible: false` and `verificationRejectionReason === "occurrence-changed"` (stronger non-deletion assertion).
- `tests/temporal-evidence-standards.test.mjs`: Updated 3 source-string checks to verify stricter `liveNewEventVerified` fetch-corroboration gating and `isConfidence(explicitConfidence) ? explicitConfidence : "limited"` default (stronger than prior lane-only / verified-default checks).
- `tests/ui-maps-and-sources.test.mjs`: Updated `event_people!inner(person_id)` -> `event_people!inner(person_id, notes)` (matches added `merged-candidate-mismatch` exclusion).
- `tests/supabase-data-layer.test.mjs` & `tests/roles-and-offices.test.mjs`: Added `publication_status: "published"` / `.eq()` chain support and fixed `method:` -> `fetchProvenance:` to match production contracts.
- `tests/ui-components.test.mjs`: Hardened `@supports` scrollbar guard, added `appearance` pairing check, fixed AST tuple unpacking, and added 3 real Obsidian/Sources contrast assertions; `backdrop-filter` count updated `24 -> 23` after removing the duplicate 118-line CSS block.

---

## 3. Non-Production Rehearsal of Migration `20260904200000`

Rehearsed locally using ephemeral **PostgreSQL 14.20 (Homebrew)** on an isolated Unix socket (`-h ''`, zero network access, zero connection to live Supabase, temp directory deleted immediately on exit):

- **Rehearsal A — Production-Shaped Schema Clone**: **PASSED (2 consecutive runs, idempotent)**
  - Seeded `event_sources.verification_eligible = true` across `provisional`, `unverified`, `disputed`, `retracted`, and `verified` with valid `200` non-empty `verified-http-fetch`, `404`, `204`, empty SHA-256 (`e3b0c44...`), and `legacy-unverified`.
  - Verified all 4 invalid non-verified links reset to `false`; valid `200` non-empty `provisional` link and `verified` link preserved `true`.
  - Verified active Shimon Peres 2012/2014 milestones cleared `correction_reason` to `NULL`; `superseded` row preserved untouched.
  - Verified `idx_person_roles_person_id` dropped, `idx_person_roles_identity` intact, and `event_topics_topic_id_fkey` added referencing `public.topics(id)`.
- **Rehearsal B — Full Fresh-DB 22-Migration Replay**: **PASSED for all 9 PR #44 migrations (`20260904120000`–`20260904200000`), idempotency pass 2, canonical `INSERT`s, and `NOT NULL`/FK/default checks**
  - Two **pre-existing baseline migration notes** (outside PR #44, left untouched per immutable applied-migration policy):
    1. `20240904000000_supabase_architecture_cutover.sql:723`: `CREATE POLICY "Allow public read on claims"` references `subject_entity_type`, which is introduced in `20260904010000`.
    2. `20260904065000_remote_attendance_and_places_fix.sql:204`: uses `WITH (security_invoker = true)` (PostgreSQL 15+ feature; Supabase production is PG 15+, local Homebrew binary was PG 14.20).
  - Canonical Drizzle-shaped `INSERT`s into `person_education`, `person_career`, `person_awards`, `person_works`, and `event_topics` all succeeded; `event_topics.relationship_type` defaulted to `'primary-topic'`; `event_topics_topic_id_fkey` and all canonical `NOT NULL` constraints verified.

---

## 4. Complete File-by-File Review Coverage Matrix (136 PR #44 Files + 3 Additional Files)

### S1 — DB Schema, Migrations, Core Types & Shared Utilities

| File | Status | Invariants Checked / Notes |
| :--- | :--- | :--- |
| [db/schema.ts](../../../db/schema.ts) | Audited & Remediated | Added `.notNull()` on 4 bio columns; converted `createdAt` to `timestamptz NOT NULL`. |
| [db/schema-v2.ts](../../../db/schema-v2.ts) | Audited & Remediated | Added FK `.references(() => topics.id, { onDelete: "cascade" })` and default `"primary-topic"` on `eventTopics`. |
| [lib/db/client.ts](../../../lib/db/client.ts) | Audited — Verified Clean | In-memory relational store & Drizzle client boundary checked. |
| [lib/rewind/types.ts](../../../lib/rewind/types.ts) | Audited & Remediated | Added `addressInheritedFromVenue?` on `EventRecord` and `isCurrent?` on `PersonCareer`. |
| [lib/rewind/utils.ts](../../../lib/rewind/utils.ts) | Audited & Remediated | Fixed regnal/monogram/name extraction, royal fallback, diacritics/postal (incl. preserving 4-digit US street numbers via `\b` guard)/sub-unit/city-identity/US-state conflict rejection (`FL` vs `CA`), award dedup (incl. Peres 3 awards), `isPhysicalConfirmedParticipant`. |
| [scripts/apply-all-migrations.mjs](../../../scripts/apply-all-migrations.mjs) | Audited & Remediated | Registered `20260904200000`; added env CA fallback `DATABASE_SSL_CA`/`SUPABASE_SSL_CA`. |
| [supabase/migrations/20260904120000_archive_delegation_placeholder_rpc.sql](../../../supabase/migrations/20260904120000_archive_delegation_placeholder_rpc.sql) | Audited — Verified Clean | Already applied in live DB; non-deletion archival RPC preserved untouched. |
| [supabase/migrations/20260904130000_source_fetch_provenance.sql](../../../supabase/migrations/20260904130000_source_fetch_provenance.sql) | Audited — Verified Clean | Already applied in live DB; fetch provenance column preserved untouched. |
| [supabase/migrations/20260904140000_source_fetch_requested_url.sql](../../../supabase/migrations/20260904140000_source_fetch_requested_url.sql) | Audited — Verified Clean | Already applied in live DB; requested URL column preserved untouched. |
| [supabase/migrations/20260904150000_event_sources_verification_eligible.sql](../../../supabase/migrations/20260904150000_event_sources_verification_eligible.sql) | Audited — Verified Clean | Already applied in live DB; defaults `verification_eligible = false`. |
| [supabase/migrations/20260904160000_supersede_peres_2014_milestone.sql](../../../supabase/migrations/20260904160000_supersede_peres_2014_milestone.sql) | Audited — Verified Clean | Already applied in live DB; non-destructive supersession preserved untouched. |
| [supabase/migrations/20260904170000_person_roles_natural_identity.sql](../../../supabase/migrations/20260904170000_person_roles_natural_identity.sql) | Audited — Verified Clean | Already applied in live DB; natural identity dedup preserved untouched. |
| [supabase/migrations/20260904180000_reconcile_live_schema_rls_and_indexes.sql](../../../supabase/migrations/20260904180000_reconcile_live_schema_rls_and_indexes.sql) | Audited — Verified Clean | Already applied in live DB; RLS and index reconciliation preserved untouched. |
| [supabase/migrations/20260904190000_stabilize_rpc_whitespace_and_event_source_conflict.sql](../../../supabase/migrations/20260904190000_stabilize_rpc_whitespace_and_event_source_conflict.sql) | Audited — Verified Clean | Already applied in live DB; RPC whitespace & conflict guard preserved untouched. |
| [supabase/migrations/20260904200000_reconcile_bio_tables_and_verification_cleanup.sql](../../../supabase/migrations/20260904200000_reconcile_bio_tables_and_verification_cleanup.sql) | **New Forward Migration (Rehearsed, Not Applied)** | Guarded legacy->canonical backfill & `NOT NULL`/`DEFAULT` on 4 bio tables, `event_topics_topic_id_fkey`, resets unchecked `verification_eligible`, cleans stale Peres `correction_reason`, drops redundant `idx_person_roles_person_id`. |

### S2 — Ingestion, Evidence Service, Admin Auth & Scripts

| File | Status | Invariants Checked / Notes |
| :--- | :--- | :--- |
| [app/admin/evidence/page.tsx](../../../app/admin/evidence/page.tsx) | Audited & Remediated | Provisional tab pill now uses `provisionalPagination.totalCount \|\| provisionalEvents.length`. |
| [app/api/admin/evidence/route.ts](../../../app/api/admin/evidence/route.ts) | Audited & Remediated | Cookie fallback parity with `middleware.ts`, same-origin CSRF on `dev-bypass` POST, JSON content-type/400 validation, scrubbed 500s, `Cache-Control: no-store`. |
| [middleware.ts](../../../middleware.ts) | Audited — Verified Clean | Session cookie & auth boundary verified against admin route. |
| [lib/evidence-service.ts](../../../lib/evidence-service.ts) | Audited & Remediated | 7 temporal bounds carried in `approveCandidate`/`mergeCandidate`; target venue/subvenue/participants & `existingLink` checked; `.for("update")` + `updatedAt` guard; `verifyEvent` invalidation check; `5081929307` fixed (`verificationRejectionReason == null` guard + `!isHardVerificationRejectionReason` on promotion). |
| [lib/ingestion/adapters/cspan-archival.ts](../../../lib/ingestion/adapters/cspan-archival.ts) | Audited — Verified Clean | Adapter contract and default confidence checked. |
| [lib/ingestion/adapters/hansard.ts](../../../lib/ingestion/adapters/hansard.ts) | Audited — Verified Clean | Adapter contract and default confidence checked. |
| [lib/ingestion/adapters/official-gazette.ts](../../../lib/ingestion/adapters/official-gazette.ts) | Audited — Verified Clean | Adapter contract and default confidence checked. |
| [lib/ingestion/adapters/uk-court-circular.ts](../../../lib/ingestion/adapters/uk-court-circular.ts) | Audited — Verified Clean | Adapter contract and default confidence checked. |
| [lib/ingestion/adapters/un-digital-library.ts](../../../lib/ingestion/adapters/un-digital-library.ts) | Audited — Verified Clean | Adapter contract and default confidence checked. |
| [lib/ingestion/adapters/wire-service-feed.ts](../../../lib/ingestion/adapters/wire-service-feed.ts) | Audited — Verified Clean | Adapter contract and default confidence checked. |
| [lib/ingestion/deduplicate.ts](../../../lib/ingestion/deduplicate.ts) | Audited & Remediated | Duplicate detection invariants checked; `tokenSimilarity` updated to Unicode NFKC `/[^\p{L}\p{N}]+/u` tokenization (`5081929316`). |
| [lib/ingestion/pipeline.ts](../../../lib/ingestion/pipeline.ts) | Audited & Remediated | Full corroboration & `requireExplicitTemporalSupport` across all 3 merge/collision paths (incl. DB slug-collision `lockedPlaceVenue`/`lockedPlaceCity`/`lockedTargetParticipants` & `existingLink` hard-rejection guard); `.for("update")` + `updatedAt`; strict `liveNewEventVerified`/`liveMergeVerified` gating; `5081929307` fixed (`verificationRejectionReason == null` guard + `!isHardVerificationRejectionReason` on promotion). |
| [lib/ingestion/resolve.ts](../../../lib/ingestion/resolve.ts) | Audited & Remediated | Fail closed on ambiguous multi-match results in `resolveEntityAsync`, `resolveEntity`, and `resolvePlaceAsync`. |
| [lib/ingestion/source-verification.ts](../../../lib/ingestion/source-verification.ts) | Audited & Remediated | SSRF guard + manual redirect loop; single-day `endDate == null` guard; alphanumeric hyphen-safe room conflict regex; clock contradiction bounds; `reconcileCorpusEventSyncState` invalidation & non-deletion (`5082744582` unchecked non-seed exclusion from `allSourcesRejected`); Unicode NFKC tokenization in short-title corroboration & contradiction (`5081929316`). |
| [lib/ingestion/types.ts](../../../lib/ingestion/types.ts) | Audited — Verified Clean | Shared ingestion DTO types checked. |
| [scripts/audit-database-gaps.ts](../../../scripts/audit-database-gaps.ts) | Audited — Verified Clean | Read-only gap audit script checked. |
| [scripts/enrich-database-records.ts](../../../scripts/enrich-database-records.ts) | Audited — Verified Clean | Additive enrichment invariants checked. |
| [scripts/generate-enrichment-sql.ts](../../../scripts/generate-enrichment-sql.ts) | Audited & Remediated | `Number.isFinite`, `updated_at = NOW()`, deterministic lookup, guarded `archived`/`withdrawn` overwrites. |
| [scripts/purge-delegation-placeholders.mjs](../../../scripts/purge-delegation-placeholders.mjs) | Audited — Verified Clean | Non-deletion archival RPC verified; zero `.delete()` calls. |
| [scripts/run-forensic-ingestion.ts](../../../scripts/run-forensic-ingestion.ts) | Audited & Remediated | Stopped incrementing failure counter on 2xx responses; preserved full `startDate`, `endDate`, `subvenue`. |
| [scripts/sync-corpus-to-supabase.ts](../../../scripts/sync-corpus-to-supabase.ts) | Audited & Remediated | Local host guard `isLocalDatabaseHost`; removed blind `DELETE`s (additive upserts); `awardingBody` null-safe fallback. |

### S3 — Places, Map, Events & Event Dossiers

| File | Status | Invariants Checked / Notes |
| :--- | :--- | :--- |
| [app/api/export/event/[slug]/pdf/route.ts](../../../app/api/export/event/[slug]/pdf/route.ts) | Audited & Remediated | Surfaced `supplementalLocationUnavailable`, filtered `!fromMismatchedMerge`, defaulted missing confidence to `"limited"`. |
| [app/event/[slug]/page.tsx](../../../app/event/[slug]/page.tsx) | Audited & Remediated | Scrubbed raw `{error}`, filtered `!fromMismatchedMerge`, surfaced `supplementalLocationUnavailable`, `/^https?:\/\//i` href gate, removed unused `error` var. |
| [app/events/loading.tsx](../../../app/events/loading.tsx) | Audited — Verified Clean | Loading state semantics checked. |
| [app/events/page.tsx](../../../app/events/page.tsx) | Audited & Remediated | Bounded `page` parameter to safe integer `1..10000`. |
| [app/places/loading.tsx](../../../app/places/loading.tsx) | Audited — Verified Clean | Loading state semantics checked. |
| [app/places/page.tsx](../../../app/places/page.tsx) | Audited & Remediated | Scrubbed raw `{error}` in unavailable banner. |
| [components/rewind/EventExplorer.tsx](../../../components/rewind/EventExplorer.tsx) | Audited & Remediated | Unknown active `type` option, `isPageOutOfRange` recovery `<nav>`, `committedQuery` pagination. |
| [components/rewind/MapGraphic.tsx](../../../components/rewind/MapGraphic.tsx) | Audited & Remediated | Removed `onSelect` deps, `p.id \|\| p.slug` match, WCAG 2.5.3 toggle label, strict `0/0` reset north (removed unused `isAir`/`cam`), `fallbackAttemptedRef`. |
| [components/rewind/PlacesExplorer.tsx](../../../components/rewind/PlacesExplorer.tsx) | Audited & Remediated | Accessible disabled button label, pruned empty tree nodes, WAI-ARIA tabs pattern, cleared selection on filter change, scrubbed raw error. |
| [lib/rewind/events.ts](../../../lib/rewind/events.ts) | Audited & Remediated | 19 fixes: `retracted` exclusion across 9 paths, `merged-candidate-mismatch` exclusion, `"limited"`/`"provisional"` fallback defaults, `addressInheritedFromVenue`, `personSlug`/`publication_status`, `placeSlug: "---"` fail-closed, `escapeIlikePattern`, prod guards. |
| [lib/rewind/places.ts](../../../lib/rewind/places.ts) | Audited & Remediated | 13 fixes: prod fail-closed & retracted exclusion, no fake city-as-venue mutation, `::mobile`/`::stationary` dedup, mobile metadata preservation, `!supabase` pagination past 100 events. |

### S4 — People, Milestones, Relationships, Roles & Seeds

| File | Status | Invariants Checked / Notes |
| :--- | :--- | :--- |
| [app/people/loading.tsx](../../../app/people/loading.tsx) | Audited — Verified Clean | Loading state semantics checked. |
| [app/people/page.tsx](../../../app/people/page.tsx) | Audited & Remediated | Live `eventCounts` via `getAllEventsWithStatus()`, skipping `retracted` & `fromMismatchedMerge`. |
| [app/person/[slug]/page.tsx](../../../app/person/[slug]/page.tsx) | Audited & Remediated | `topCoAttendees` restricted to `verified` events and `isPhysicalConfirmedParticipant`. |
| [app/roles/loading.tsx](../../../app/roles/loading.tsx) | Audited & Remediated | Added `role="status" aria-busy="true"` and `aria-hidden="true"` skeletons. |
| [app/roles/page.tsx](../../../app/roles/page.tsx) | Audited — Verified Clean | Roles page contract checked. |
| [components/rewind/BiographicalSection.tsx](../../../components/rewind/BiographicalSection.tsx) | Audited & Remediated | Renders `"Present"` when `c.isCurrent`, else `c.endDate \|\| "End date unrecorded"`. |
| [components/rewind/InclusionBadge.tsx](../../../components/rewind/InclusionBadge.tsx) | Audited — Verified Clean | Inclusion badge contrast & semantics checked. |
| [components/rewind/MilestonesTimeline.tsx](../../../components/rewind/MilestonesTimeline.tsx) | Audited — Verified Clean | Timeline rendering checked. |
| [components/rewind/PeopleDirectory.tsx](../../../components/rewind/PeopleDirectory.tsx) | Audited & Remediated | Allowlist query params (fixed `"historical"` type), 21 royal house labels, removed 5 inline `outline: "none"`, fixed `h2`/`h3` JSX closing tags. |
| [components/rewind/PersonWorkspaceTabs.tsx](../../../components/rewind/PersonWorkspaceTabs.tsx) | Audited & Remediated | Added `type="button"` on tab buttons and empty state when `decadeEras.length === 0`. |
| [components/rewind/RolesExplorer.tsx](../../../components/rewind/RolesExplorer.tsx) | Audited & Remediated | Fixed duplicate `<h1>` -> `<h2>`/`<h3>` and switched initials to `getMonogram`. |
| [components/rewind/RolesTimeline.tsx](../../../components/rewind/RolesTimeline.tsx) | Audited — Verified Clean | Succession timeline semantics checked. |
| [lib/rewind/milestones.ts](../../../lib/rewind/milestones.ts) | Audited & Remediated | Rewrote to validate slug regex, filter `published` + `active` on Drizzle/Supabase, fail closed in prod. |
| [lib/rewind/offices.ts](../../../lib/rewind/offices.ts) | Audited — Verified Clean | Offices loader checked. |
| [lib/rewind/people.ts](../../../lib/rewind/people.ts) | Audited & Remediated | Slug regex, `.eq("publication_status", "published")` + fail-closed check, mapped `isCurrent`, deduplicated fallback career list. |
| [lib/rewind/relationships.ts](../../../lib/rewind/relationships.ts) | Audited & Remediated | Physical confirmed participants, `published` filter, `formatStandardPersonName`, slug regex + self-pair guard (`safeA === safeB`, `personA.id === personB.id`). |
| [lib/rewind/roles.ts](../../../lib/rewind/roles.ts) | **Sibling Caller — Remediated** | Validated `personSlugOrId` regex and added `publication_status = 'published'` on Drizzle & Supabase lookups. |
| [data/seeds/epstein-network-people.ts](../../../data/seeds/epstein-network-people.ts) | Audited & Remediated | Cleared Prince Andrew's colliding `viafId` (`107032638` = Princess Diana) to `null`; set `publicationStatus: "merged"` matching live DB. |
| [data/seeds/extended-historic-houses-seed.ts](../../../data/seeds/extended-historic-houses-seed.ts) | Audited — Verified Clean | Naming & schema integrity checked. |
| [data/seeds/extended-royalty-and-succession-seed.ts](../../../data/seeds/extended-royalty-and-succession-seed.ts) | Audited & Remediated | Fixed Prince Andrew `wikidataId` `Q151754` (Princess Anne) -> `Q153406`. |
| [data/seeds/global-figures-people.ts](../../../data/seeds/global-figures-people.ts) | Audited & Remediated | Set duplicate `king-charles-iii` `publicationStatus: "merged"` matching live DB (canonical record is `charles-iii`). |
| [data/seeds/group1-people.ts](../../../data/seeds/group1-people.ts) | Audited — Verified Clean | Naming & schema integrity checked; unverified 2025/2026 edit withheld. |
| [data/seeds/heads-of-state-people.ts](../../../data/seeds/heads-of-state-people.ts) | Audited & Remediated | Jimmy Carter (`deathDate: "2024-12-29"`, `isLiving: false`) and King Abdullah II (`displayName: "King Abdullah II"`) updated; unverified 2026 edit withheld. |
| [data/seeds/historic-royal-houses-people.ts](../../../data/seeds/historic-royal-houses-people.ts) | Audited — Verified Clean | Naming & schema integrity checked. |
| [data/seeds/index.ts](../../../data/seeds/index.ts) | Audited — Verified Clean | Seed aggregation & export integrity checked. |
| [data/seeds/media-people.ts](../../../data/seeds/media-people.ts) | Audited — Verified Clean | Naming & schema integrity checked. |
| [data/seeds/milestones-seed.ts](../../../data/seeds/milestones-seed.ts) | Audited — Verified Clean | Peres milestone coverage verified via `filterDistinctAwards`. |
| [data/seeds/prominent-offices.ts](../../../data/seeds/prominent-offices.ts) | Audited & Remediated | Fixed King Charles III `personSlug` `"king-charles-iii"` -> `"charles-iii"`. Unverified late-2026 PM change withheld. |
| [data/seeds/reigning-royalty-people.ts](../../../data/seeds/reigning-royalty-people.ts) | Audited & Remediated | Cleared Princess Elisabeth of Belgium's colliding `wikidataId` (`Q312480` = George Galloway) to `null`. |
| [data/seeds/statesmen-and-diplomats-seed.ts](../../../data/seeds/statesmen-and-diplomats-seed.ts) | Audited & Remediated | Cleared 11 fabricated sequential VIAF IDs; fixed 4 naming violations; fixed `musaad-al-aiban` `birthDate: "1957"`; fixed `salvo-commentator` unverified demographics. Unverified 2026 death withheld. |
| [data/seeds/tech-people.ts](../../../data/seeds/tech-people.ts) | Audited — Verified Clean | Naming & schema integrity checked. |
| [data/seeds/us-uk-politics-people.ts](../../../data/seeds/us-uk-politics-people.ts) | Audited — Verified Clean | Naming & schema integrity checked. |

### S5 — Design System, Obsidian CSS, Shared Pages & Chrome

| File | Status | Invariants Checked / Notes |
| :--- | :--- | :--- |
| [app/compare/page.tsx](../../../app/compare/page.tsx) | Audited & Remediated | Removed redundant `compare-page` outer padding class. |
| [app/globals.css](../../../app/globals.css) | Audited & Remediated | `@custom-variant dark`, `@layer base`, safe-area padding, z-index hierarchy, contrast (`#38bdf8`, `#b45309`, `#475569`, zero `#64748b`), `-webkit-appearance` pairing, removed 118-line duplicate block, added `.source-meta-subrow`/`.meta-dot`/`.source-author`/`.view-record`. |
| [app/layout.tsx](../../../app/layout.tsx) | Audited — Verified Clean | Fonts, theme attributes, shell wrapping checked. |
| [app/methodology/page.tsx](../../../app/methodology/page.tsx) | Audited & Remediated | Added `metadata` export. |
| [app/page.tsx](../../../app/page.tsx) | Audited & Remediated | DB error uses `role="alert"`; non-error empty state uses `role="status"`. |
| [app/quotes/page.tsx](../../../app/quotes/page.tsx) | Audited & Remediated | Handled partial loader failure; omitted dangling ` · ` when `q.language` empty. |
| [app/relationships/page.tsx](../../../app/relationships/page.tsx) | Audited & Remediated | DB error uses `role="alert"`; non-error empty state uses `role="status"`. |
| [app/sources/page.tsx](../../../app/sources/page.tsx) | Audited — Verified Clean | Sources page loader & metadata checked. |
| [app/topics/page.tsx](../../../app/topics/page.tsx) | Audited & Remediated | Added `px-[clamp(24px,8vw,128px)]` to card grid. |
| [components/rewind/CommandPalette.tsx](../../../components/rewind/CommandPalette.tsx) | Audited & Remediated | Fixed negative `activeIndex` trap, 150ms empty-state flash, full `combobox`/`listbox` ARIA attributes. |
| [components/rewind/Shell.tsx](../../../components/rewind/Shell.tsx) | Audited & Remediated | Added `aria-current="page"` on active desktop nav links. |
| [components/rewind/SourcesCatalog.tsx](../../../components/rewind/SourcesCatalog.tsx) | Audited & Remediated | Gated `"Clear all filters"` on `isFiltered`. |
| [components/rewind/TimelineComparison.tsx](../../../components/rewind/TimelineComparison.tsx) | **Sibling Caller — Remediated** | Darkened `.query-box` inline style to `rgba(15, 23, 42, 0.9)` / `#f8fafc`. |

### S6 — CI Tooling, Workspace Config, Docs & Tests

| File | Status | Invariants Checked / Notes |
| :--- | :--- | :--- |
| [.agents/skills/rewind-continuous-enrichment/SKILL.md](../../../.agents/skills/rewind-continuous-enrichment/SKILL.md) | Audited — Verified Clean | Registered in `DOCUMENT_REGISTER.json` under `OPS-IDE-001`. |
| [.editorconfig](../../../.editorconfig) | Audited — Verified Clean | Formatting config checked. |
| [.github/workflows/gemini-pr-review.yml](../../../.github/workflows/gemini-pr-review.yml) | Audited & Remediated | Added `timeout-minutes: 15`; registered in `DOCUMENT_REGISTER.json`. |
| [.gitignore](../../../.gitignore) | Audited — Verified Clean | Ignore rules checked. |
| [.markdownlint-cli2.jsonc](../../../.markdownlint-cli2.jsonc) | Audited — Verified Clean | Markdownlint config checked. |
| [.markdownlint.json](../../../.markdownlint.json) | Audited — Verified Clean | Markdownlint config checked. |
| [.mcp.json](../../../.mcp.json) | Audited & Remediated | Changed Supabase MCP URL from `read_only=false` to `read_only=true`. |
| [.vscode/extensions.json](../../../.vscode/extensions.json) | Audited — Verified Clean | Workspace extension recommendations checked. |
| [.vscode/settings.json](../../../.vscode/settings.json) | Audited — Verified Clean | Workspace editor settings checked. |
| [AGENTS.md](../../../AGENTS.md) | Audited & Remediated | Replaced stale `data/rewind-seed.ts` -> `data/seeds/events-corpus.ts` and `lib/ingestion/autopublish.ts` -> `lib/ingestion/policy-evaluator.ts`. |
| [README.md](../../../README.md) | Audited & Remediated | Linked `OPS-IDE-001` (`docs/guides/ide-extensions-and-mcp-setup.md`). |
| [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) | Audited & Remediated | Replaced stale `data/rewind-seed.ts` -> `data/seeds/events-corpus.ts`. |
| [docs/CONTRIBUTING.md](../../../docs/CONTRIBUTING.md) | Audited & Remediated | Replaced stale `data/rewind-seed.ts` -> `data/seeds/events-corpus.ts`. |
| [docs/architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md](../../../docs/architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md) | Audited — Verified Clean | Validated by `docs:validate`. |
| [docs/architecture/EVENT_MODEL_V2.md](../../../docs/architecture/EVENT_MODEL_V2.md) | Audited & Remediated | Replaced stale `data/rewind-seed.ts` -> `data/seeds/events-corpus.ts`. |
| [docs/architecture/GEOSPATIAL_AND_MAP_MODES.md](../../../docs/architecture/GEOSPATIAL_AND_MAP_MODES.md) | Audited — Verified Clean | Validated by `docs:validate`. |
| [docs/architecture/REPO_GROWTH_AND_ROADMAP.md](../../../docs/architecture/REPO_GROWTH_AND_ROADMAP.md) | Audited — Verified Clean | Validated by `docs:validate`. |
| [docs/architecture/system-overview.md](../../../docs/architecture/system-overview.md) | Audited — Verified Clean | Validated by `docs:validate`. |
| [docs/guides/ide-extensions-and-mcp-setup.md](../../../docs/guides/ide-extensions-and-mcp-setup.md) | Audited — Verified Clean | De-orphaned via `README.md` link. |
| [docs/navigation/API_ENDPOINT_INDEX.md](../../../docs/navigation/API_ENDPOINT_INDEX.md) | Audited — Verified Clean | Regenerated & validated by `docs:generate` / `docs:validate`. |
| [docs/navigation/BACKLINKS_INDEX.md](../../../docs/navigation/BACKLINKS_INDEX.md) | Audited — Verified Clean | Regenerated & validated by `docs:generate` / `docs:validate`. |
| [docs/navigation/DATABASE_TABLE_INDEX.md](../../../docs/navigation/DATABASE_TABLE_INDEX.md) | Audited — Verified Clean | Regenerated & validated by `docs:generate` / `docs:validate`. |
| [docs/navigation/DEPENDENCY_MAP.md](../../../docs/navigation/DEPENDENCY_MAP.md) | Audited — Verified Clean | Regenerated & validated by `docs:generate` / `docs:validate`. |
| [docs/navigation/DOCUMENT_REGISTER.json](../../../docs/navigation/DOCUMENT_REGISTER.json) | Audited & Remediated | Registered `source-verification.ts`, `gemini-pr-review.mjs`, `gemini-pr-review.yml`, `SKILL.md`, `20260904200000`, `pr44-stabilization-and-concurrency.test.mjs`, and `PLN-REV-001`. |
| [docs/navigation/GLOSSARY.md](../../../docs/navigation/GLOSSARY.md) | Audited — Verified Clean | Validated by `docs:validate`. |
| [docs/navigation/REQUIREMENTS_INDEX.md](../../../docs/navigation/REQUIREMENTS_INDEX.md) | Audited — Verified Clean | Regenerated & validated by `docs:generate` / `docs:validate`. |
| [docs/navigation/SOURCE_CODE_INDEX.md](../../../docs/navigation/SOURCE_CODE_INDEX.md) | Audited — Verified Clean | Regenerated & validated by `docs:generate` / `docs:validate`. |
| [docs/navigation/TASK_ROUTER.md](../../../docs/navigation/TASK_ROUTER.md) | Audited — Verified Clean | Regenerated & validated by `docs:generate` / `docs:validate`. |
| [docs/navigation/TEST_COVERAGE_INDEX.md](../../../docs/navigation/TEST_COVERAGE_INDEX.md) | Audited — Verified Clean | Regenerated & validated by `docs:generate` / `docs:validate`. |
| [docs/policy/AUTOPUBLISH_POLICY.md](../../../docs/policy/AUTOPUBLISH_POLICY.md) | Audited & Remediated | Aligned `Confidence` enum with `lib/rewind/types.ts` and distinguished `ClaimStatus`. |
| [docs/policy/PERSON_ELIGIBILITY_POLICY.md](../../../docs/policy/PERSON_ELIGIBILITY_POLICY.md) | Audited — Verified Clean | Validated by `docs:validate`. |
| [docs/standards/BIOGRAPHICAL_STANDARD.md](../../../docs/standards/BIOGRAPHICAL_STANDARD.md) | Audited — Verified Clean | Validated by `docs:validate`. |
| [docs/standards/EVIDENCE_STANDARD.md](../../../docs/standards/EVIDENCE_STANDARD.md) | Audited & Remediated | Aligned `Confidence` enum with `lib/rewind/types.ts` and distinguished `ClaimStatus`. |
| [docs/standards/PEOPLE_AND_INCLUSION_STANDARD.md](../../../docs/standards/PEOPLE_AND_INCLUSION_STANDARD.md) | Audited — Verified Clean | Validated by `docs:validate`. |
| [docs/standards/TAXONOMY_AND_SYSTEM_FUNCTIONS.md](../../../docs/standards/TAXONOMY_AND_SYSTEM_FUNCTIONS.md) | Audited & Remediated | Aligned `FigureClassification`, `Confidence`, `Precision`, `LocationPrecision`/`V2`, Universal Royal Naming Standard, and `policy-evaluator.ts`. |
| [package.json](../../../package.json) | Audited — Verified Clean | Scripts and dependency declarations checked. |
| [scripts/gemini-pr-review.mjs](../../../scripts/gemini-pr-review.mjs) | Audited & Remediated | `x-goog-api-key` header, `redactSecrets`, CommonMark fence scanner, fail-closed `git diff` & CI `PR_NUMBER`, fetch timeouts, `Link` pagination, 65k comment cap. |
| [tests/database-schema-and-seeds.test.mjs](../../../tests/database-schema-and-seeds.test.mjs) | Audited — Verified Clean | Passing. |
| [tests/docs-integrity.test.mjs](../../../tests/docs-integrity.test.mjs) | Audited — Verified Clean | Passing. |
| [tests/evidence-engine.test.mjs](../../../tests/evidence-engine.test.mjs) | Audited — Verified Clean | Passing. |
| [tests/git-workflow-rules.test.mjs](../../../tests/git-workflow-rules.test.mjs) | Audited — Verified Clean | Passing. |
| [tests/people-directory.test.mjs](../../../tests/people-directory.test.mjs) | Audited — Verified Clean | Passing. |
| [tests/places-hierarchy.test.mjs](../../../tests/places-hierarchy.test.mjs) | Audited — Verified Clean | Passing. |
| [tests/pr44-stabilization-and-concurrency.test.mjs](../../../tests/pr44-stabilization-and-concurrency.test.mjs) | Audited & Remediated | Updated non-deletion assertion; added Option A 9-area, finalisation 5-area, and `5081929307`/`5082744582`/`5081929316` consecutive-sync & Unicode behavioral regression suites. |
| [tests/roles-and-offices.test.mjs](../../../tests/roles-and-offices.test.mjs) | Audited & Remediated | Added `hmr: false`, fixed `fetchProvenance:`, added `.eq()` on `mockSupabase` stubs. |
| [tests/temporal-evidence-standards.test.mjs](../../../tests/temporal-evidence-standards.test.mjs) | Audited & Remediated | Aligned 3 stale source-string checks with strictly stronger `liveNewEventVerified` / `isConfidence` gates. |
| [tests/ui-components.test.mjs](../../../tests/ui-components.test.mjs) | Audited & Remediated | Updated backdrop/appearance/supports/contrast assertions and fixed AST tuple unpacking in `extractProp`. |

---

### CodeRabbit Resolution & Remaining Out-of-Scope Findings

**Resolved in this targeted follow-up pass:**
- **`5081929307` (Major)** — Preserved `"occurrence-changed"` (and any existing rejection reason) across mismatched merges in [`lib/evidence-service.ts`](../../../lib/evidence-service.ts) and [`lib/ingestion/pipeline.ts`](../../../lib/ingestion/pipeline.ts) (`existingLink.verificationRejectionReason == null` guard + `!isHardVerificationRejectionReason(existingLink?.verificationRejectionReason)` on promotion).
- **`5082744582` (Major)** — Excluded unchecked non-seed citations (`verificationEligible: false, verificationRejectionReason: null`) from `allSourcesRejected` in [`lib/ingestion/source-verification.ts`](../../../lib/ingestion/source-verification.ts) so preserved citations cannot lift rejected verification evidence across repeated syncs.
- **`5081929316` (Minor)** — Switched corroboration/contradiction and `tokenSimilarity` tokenization to Unicode NFKC (`/[^\p{L}\p{N}]+/u`) in [`lib/ingestion/source-verification.ts`](../../../lib/ingestion/source-verification.ts) and [`lib/ingestion/deduplicate.ts`](../../../lib/ingestion/deduplicate.ts), verified across Cyrillic, Hebrew, Arabic, Greek, conflicting evidence, and `rawText` alignment.

**Remaining out-of-scope Major CodeRabbit comments raised on `df4b62a` (tracked transparently; not modified in this scoped pass):**
- **`5082744544`** — `data/seeds/epstein-network-people.ts:28` (and `data/seeds/global-figures-people.ts:328`): `people.publication_status` `CHECK` constraint in baseline `20240904000000:45` omits `'merged'` (note: live Supabase production already stores `'merged'` on those rows, so a fresh-DB CHECK migration is needed if running `sync-corpus-to-supabase.ts` against a baseline-constrained DB).
- **`5082744671`** — `supabase/migrations/20260904200000_reconcile_bio_tables_and_verification_cleanup.sql:188`: `correction_reason` cleanup predicate filters by `title` rather than scoping explicitly to Shimon Peres's `person_id` and the 2012/2014 milestone identities.
- **`5082744552`** — `lib/evidence-service.ts:619`: `approveCandidate` validates candidate local/UTC clocks and offset but omits persisting them on the created DB/memory event row.
- **`5082744634`** — `scripts/gemini-pr-review.mjs:150`: `stripFencedCodeBlocks` misses an opening fence placed immediately after a list marker (`- \`\`\`md`), allowing a closing fence to hide a trailing blocking verdict.
- **`5082744578`** — `lib/ingestion/source-verification.ts:1467`: Clock comparison treats historical/incidental clock references in a matching transcript as contradictory without occurrence attribution.
- **`5082744570`** — `lib/ingestion/source-verification.ts:1381`: Incidental `allDates` occurrence can cancel an explicit `rangesFromStart` conflict or satisfy `requireExplicitTemporalSupport`.

---

## 5. Final Verification Pipeline Summary

All 6 verification gates passed with **exit code `0`** on the exact commit state:

| Gate | Command | Exit Code | Result Summary |
| :--- | :--- | :---: | :--- |
| **Docs Generation & Validation** | `npm run docs:generate && npm run docs:validate` | `0` | 0 derived index changes needed; **45 documents, 39 schema tables, 17 requirements, 0 errors** (9 non-blocking size advisories) |
| **Typecheck** | `npx tsc --noEmit` | `0` | 0 errors |
| **Lint** | `npm run lint` | `0` | 0 errors, 0 warnings |
| **Production Build** | `npm run build:vercel` | `0` | Compiled in `35.9s`, TypeScript in `25.1s`, **27 routes** generated |
| **Automated Test Suite** | `node --test tests/*.test.mjs` | `0` | **303 tests, 9 suites: 302 pass, 0 fail, 1 skipped, 0 cancelled** (`35.10s`) |
| **Git Workflow Invariants** | `node scripts/verify-git-workflow.mjs` | `0` | Rebased cleanly on `origin/main` (`1086f440`); all 4 PR branch isolation & anti-cascade rules verified |

### Completeness & Safety Checks
- **PR #44 file coverage**: `136 / 136` changed files present in Section 4 (`0` missing).
- **Zero weakened assertions**: Verified across `git diff -- tests/*.test.mjs`.
- **Banned token check**: `0` remaining occurrences of `#64748b` in `app/globals.css`.
- **Pending live DB action**: Forward migration [`20260904200000_reconcile_bio_tables_and_verification_cleanup.sql`](../../../supabase/migrations/20260904200000_reconcile_bio_tables_and_verification_cleanup.sql) was rehearsed locally in ephemeral PostgreSQL 14.20 and has **not** been applied to live Supabase. Run `npm run db:migrate` only with explicit approval.
- **PR #44 status**: Not merged (awaiting explicit user sign-off).
