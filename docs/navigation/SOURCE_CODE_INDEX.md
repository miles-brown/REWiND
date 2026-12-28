<!-- GENERATED FILE: Do not edit manually. Run `npm run docs:generate` to regenerate. -->

# Source Code Index

Maps repository source files, schemas, and scripts to their governing REWiND specifications and verification suites.

| Source Path | Governing Specifications | Verification Tests |
| --- | --- | --- |
| `.coderabbit.yaml` | [GOV-AGT-001](../../AGENTS.md) | `tests/git-workflow-rules.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `.github/workflows/ai-code-review.yml` | [GOV-AGT-001](../../AGENTS.md) | `tests/git-workflow-rules.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `app/admin/evidence/page.tsx` | [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) | `tests/evidence-engine.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `app/api/admin/evidence/route.ts` | [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) | `tests/evidence-engine.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `app/api/export/event/[slug]/pdf/route.ts` | [ARC-SYS-001](../ARCHITECTURE.md) | `tests/docs-integrity.test.mjs`, `tests/ui-components.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `app/api/export/person/[slug]/pdf/route.ts` | [ARC-SYS-001](../ARCHITECTURE.md) | `tests/docs-integrity.test.mjs`, `tests/ui-components.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `app/api/search/route.ts` | [ARC-SYS-001](../ARCHITECTURE.md) | `tests/docs-integrity.test.mjs`, `tests/ui-components.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `app/compare/page.tsx` | [ARC-SYS-001](../ARCHITECTURE.md) | `tests/docs-integrity.test.mjs`, `tests/ui-components.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `app/event/[slug]/page.tsx` | [ARC-EV2-001](../architecture/EVENT_MODEL_V2.md), [EVT-INC-001](../policy/EVENT_INCLUSION_POLICY.md), [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md) | `tests/data-integrity.test.mjs`, `tests/event-model-v2.test.mjs`, `tests/evidence-engine.test.mjs`, `tests/places-hierarchy.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs`, `tests/transit-routing-animations.test.mjs` |
| `app/events/page.tsx` | [ARC-EV2-001](../architecture/EVENT_MODEL_V2.md), [EVT-INC-001](../policy/EVENT_INCLUSION_POLICY.md) | `tests/data-integrity.test.mjs`, `tests/event-model-v2.test.mjs`, `tests/evidence-engine.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs` |
| `app/globals.css` | [DES-A11Y-001](../ACCESSIBILITY.md), [DES-SYS-001](../architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md) | `tests/pr45-workstation-review-fixes.test.mjs`, `tests/rendered-html.test.mjs`, `tests/ui-components.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `app/layout.tsx` | [DES-SYS-001](../architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md) | `tests/pr45-workstation-review-fixes.test.mjs` |
| `app/methodology/page.tsx` | [EVD-MTH-001](../METHODOLOGY.md) | `tests/docs-integrity.test.mjs`, `tests/evidence-engine.test.mjs` |
| `app/page.tsx` | [ARC-OVW-001](../architecture/system-overview.md), [ARC-SYS-001](../ARCHITECTURE.md), [NAV-RDM-001](../../README.md) | `tests/docs-integrity.test.mjs`, `tests/ui-components.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `app/people/page.tsx` | [PER-INC-001](../standards/PEOPLE_AND_INCLUSION_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `app/person/[slug]/page.tsx` | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md), [PER-INC-001](../standards/PEOPLE_AND_INCLUSION_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/person-bio-and-roles-coverage.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `app/place/[slug]/page.tsx` | [GEO-LOC-001](../standards/LOCATION_STANDARD.md) | `tests/places-hierarchy.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `app/places/page.tsx` | [GEO-LOC-001](../standards/LOCATION_STANDARD.md) | `tests/places-hierarchy.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `app/relationship/[a]/[b]/page.tsx` | [ARC-SYS-001](../ARCHITECTURE.md) | `tests/docs-integrity.test.mjs`, `tests/ui-components.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `app/source/[id]/page.tsx` | [EVD-POL-001](../policy/SOURCE_POLICY.md) | `tests/evidence-engine.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `app/sources/page.tsx` | [EVD-POL-001](../policy/SOURCE_POLICY.md) | `tests/evidence-engine.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `components/rewind/AddParticipantModal.tsx` | [ING-DED-001](../standards/DEDUPLICATION_AND_STUB_RESOLUTION.md) | `tests/pr45-workstation-review-fixes.test.mjs` |
| `components/rewind/BiographicalSection.tsx` | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/person-bio-and-roles-coverage.test.mjs` |
| `components/rewind/CitationModal.tsx` | [ARC-SYS-001](../ARCHITECTURE.md) | `tests/docs-integrity.test.mjs`, `tests/ui-components.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `components/rewind/ClaimInspector.tsx` | [EVD-CLM-001](../standards/FACT_AND_CLAIM_STANDARD.md), [EVD-STD-001](../standards/EVIDENCE_STANDARD.md) | `tests/evidence-engine.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `components/rewind/CollapsibleMapRail.tsx` | [DES-SYS-001](../architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md) | `tests/pr45-workstation-review-fixes.test.mjs` |
| `components/rewind/CommandPalette.tsx` | [ARC-SYS-001](../ARCHITECTURE.md), [DES-KEY-001](../guides/keyboard-shortcuts.md) | `tests/docs-integrity.test.mjs`, `tests/ui-components.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `components/rewind/DiscrepancyViewer.tsx` | [EVD-COR-001](../standards/CORRECTIONS_AND_DISPUTES.md), [EVD-STD-001](../standards/EVIDENCE_STANDARD.md) | `tests/evidence-engine.test.mjs`, `tests/temporal-evidence-standards.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `components/rewind/EmbeddedVideoPlayer.tsx` | [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md) | `tests/places-hierarchy.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs`, `tests/transit-routing-animations.test.mjs` |
| `components/rewind/EventActions.tsx` | [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md) | `tests/places-hierarchy.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs`, `tests/transit-routing-animations.test.mjs` |
| `components/rewind/EventCard.tsx` | [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md) | `tests/places-hierarchy.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs`, `tests/transit-routing-animations.test.mjs` |
| `components/rewind/EventExplorer.tsx` | [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md) | `tests/places-hierarchy.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs`, `tests/transit-routing-animations.test.mjs` |
| `components/rewind/InclusionBadge.tsx` | [PER-INC-001](../standards/PEOPLE_AND_INCLUSION_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `components/rewind/MapGraphic.tsx` | [ARC-GEO-001](../architecture/GEOSPATIAL_AND_MAP_MODES.md), [ARC-SYS-001](../ARCHITECTURE.md) | `tests/docs-integrity.test.mjs`, `tests/map-resilience.test.mjs`, `tests/transit-routing-animations.test.mjs`, `tests/travel-and-maps.test.mjs`, `tests/ui-components.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `components/rewind/MediaDrawer.tsx` | [PLN-RDM-001](../architecture/REPO_GROWTH_AND_ROADMAP.md) | `tests/strategic-roadmap-completion.test.mjs` |
| `components/rewind/MilestonesTimeline.tsx` | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/person-bio-and-roles-coverage.test.mjs` |
| `components/rewind/PeopleDirectory.tsx` | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/person-bio-and-roles-coverage.test.mjs` |
| `components/rewind/PersonCoverageNav.tsx` | [PER-ELG-001](../policy/PERSON_ELIGIBILITY_POLICY.md) | `tests/people-directory.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `components/rewind/PersonTimeline.tsx` | [ARC-SYS-001](../ARCHITECTURE.md), [DES-A11Y-001](../ACCESSIBILITY.md), [DES-KEY-001](../guides/keyboard-shortcuts.md), [DES-SYS-001](../architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md) | `tests/docs-integrity.test.mjs`, `tests/pr45-workstation-review-fixes.test.mjs`, `tests/rendered-html.test.mjs`, `tests/ui-components.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `components/rewind/PersonWorkspaceTabs.tsx` | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/person-bio-and-roles-coverage.test.mjs` |
| `components/rewind/PlacesExplorer.tsx` | [DES-SYS-001](../architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md), [GEO-LOC-001](../standards/LOCATION_STANDARD.md) | `tests/places-hierarchy.test.mjs`, `tests/pr45-workstation-review-fixes.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `components/rewind/RelationshipNetworkGraph.tsx` | [PLN-RDM-001](../architecture/REPO_GROWTH_AND_ROADMAP.md) | `tests/strategic-roadmap-completion.test.mjs` |
| `components/rewind/RewindExplorer.tsx` | [ARC-SYS-001](../ARCHITECTURE.md), [DES-A11Y-001](../ACCESSIBILITY.md), [DES-SYS-001](../architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md) | `tests/docs-integrity.test.mjs`, `tests/pr45-workstation-review-fixes.test.mjs`, `tests/rendered-html.test.mjs`, `tests/ui-components.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `components/rewind/RolesTimeline.tsx` | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/person-bio-and-roles-coverage.test.mjs` |
| `components/rewind/Shell.tsx` | [DES-A11Y-001](../ACCESSIBILITY.md) | `tests/rendered-html.test.mjs`, `tests/ui-components.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `components/rewind/SourcesCatalog.tsx` | [EVD-POL-001](../policy/SOURCE_POLICY.md) | `tests/evidence-engine.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `components/rewind/TemporalBadge.tsx` | [CHR-STD-001](../standards/TEMPORAL_STANDARD.md) | `tests/temporal-evidence-standards.test.mjs` |
| `components/rewind/TimelineComparison.tsx` | [PLN-RDM-001](../architecture/REPO_GROWTH_AND_ROADMAP.md) | `tests/strategic-roadmap-completion.test.mjs` |
| `data/seeds/figures-bio-details-seed.ts` | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/person-bio-and-roles-coverage.test.mjs` |
| `data/seeds/milestones-seed.ts` | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/person-bio-and-roles-coverage.test.mjs` |
| `data/seeds/roles-seed.ts` | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/person-bio-and-roles-coverage.test.mjs` |
| `data/seeds/royal-bio-details-seed.ts` | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/person-bio-and-roles-coverage.test.mjs` |
| `db/index.ts` | [DB-SCH-001](../DATA_SCHEMA.md) | `tests/data-integrity.test.mjs`, `tests/database-schema-and-seeds.test.mjs`, `tests/security-audit.test.mjs`, `tests/supabase-data-layer.test.mjs`, `tests/supabase-integration.test.mjs` |
| `db/schema-v2.ts` | [ARC-EV2-001](../architecture/EVENT_MODEL_V2.md), [DB-SCH-001](../DATA_SCHEMA.md) | `tests/data-integrity.test.mjs`, `tests/database-schema-and-seeds.test.mjs`, `tests/event-model-v2.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs`, `tests/security-audit.test.mjs`, `tests/supabase-data-layer.test.mjs`, `tests/supabase-integration.test.mjs` |
| `db/schema.ts` | [DB-SCH-001](../DATA_SCHEMA.md) | `tests/data-integrity.test.mjs`, `tests/database-schema-and-seeds.test.mjs`, `tests/security-audit.test.mjs`, `tests/supabase-data-layer.test.mjs`, `tests/supabase-integration.test.mjs` |
| `lib/adapters/event-v2-adapter.ts` | [ARC-EV2-001](../architecture/EVENT_MODEL_V2.md) | `tests/event-model-v2.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs` |
| `lib/citations.ts` | [ARC-SYS-001](../ARCHITECTURE.md) | `tests/docs-integrity.test.mjs`, `tests/ui-components.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `lib/db/client.ts` | [DB-SCH-001](../DATA_SCHEMA.md) | `tests/data-integrity.test.mjs`, `tests/database-schema-and-seeds.test.mjs`, `tests/security-audit.test.mjs`, `tests/supabase-data-layer.test.mjs`, `tests/supabase-integration.test.mjs` |
| `lib/evidence-service.ts` | [EVD-VER-001](../standards/VERIFICATION_STANDARD.md), [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) | `tests/evidence-engine.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `lib/ingestion/adapters/index.ts` | [EVD-SRC-001](../standards/SOURCE_CLASSIFICATION.md) | `tests/temporal-evidence-standards.test.mjs` |
| `lib/ingestion/audit.ts` | [EVD-COR-001](../standards/CORRECTIONS_AND_DISPUTES.md), [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md), [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) | `tests/evidence-engine.test.mjs`, `tests/temporal-evidence-standards.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `lib/ingestion/deduplicate.ts` | [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) | `tests/evidence-engine.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `lib/ingestion/pipeline.ts` | [GOV-AIR-001](../standards/AI_RESEARCH_POLICY.md), [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) | `tests/evidence-engine.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `lib/ingestion/policy-evaluator.ts` | [EVD-VER-001](../standards/VERIFICATION_STANDARD.md), [GOV-AIR-001](../standards/AI_RESEARCH_POLICY.md), [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) | `tests/evidence-engine.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `lib/ingestion/resolve.ts` | [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) | `tests/evidence-engine.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `lib/models/event-v2.ts` | [ARC-EV2-001](../architecture/EVENT_MODEL_V2.md) | `tests/event-model-v2.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs` |
| `lib/rewind/claims.ts` | [EVD-CLM-001](../standards/FACT_AND_CLAIM_STANDARD.md), [EVD-MTH-001](../METHODOLOGY.md), [EVD-STD-001](../standards/EVIDENCE_STANDARD.md) | `tests/docs-integrity.test.mjs`, `tests/evidence-engine.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `lib/rewind/dates.ts` | [CHR-STD-001](../standards/TEMPORAL_STANDARD.md) | `tests/temporal-evidence-standards.test.mjs` |
| `lib/rewind/deduplication.ts` | [ING-DED-001](../standards/DEDUPLICATION_AND_STUB_RESOLUTION.md) | `tests/pr45-workstation-review-fixes.test.mjs` |
| `lib/rewind/events.ts` | [EVT-INC-001](../policy/EVENT_INCLUSION_POLICY.md), [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md) | `tests/data-integrity.test.mjs`, `tests/evidence-engine.test.mjs`, `tests/places-hierarchy.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs`, `tests/transit-routing-animations.test.mjs` |
| `lib/rewind/milestones.ts` | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/person-bio-and-roles-coverage.test.mjs` |
| `lib/rewind/people.ts` | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md), [PER-ELG-001](../policy/PERSON_ELIGIBILITY_POLICY.md), [PER-INC-001](../standards/PEOPLE_AND_INCLUSION_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/person-bio-and-roles-coverage.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `lib/rewind/places.ts` | [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md), [GEO-LOC-001](../standards/LOCATION_STANDARD.md) | `tests/places-hierarchy.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs`, `tests/temporal-evidence-standards.test.mjs`, `tests/transit-routing-animations.test.mjs` |
| `lib/rewind/quotes.ts` | [EVD-STD-001](../standards/EVIDENCE_STANDARD.md) | `tests/evidence-engine.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `lib/rewind/relationships.ts` | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/person-bio-and-roles-coverage.test.mjs` |
| `lib/rewind/roles.ts` | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) | `tests/people-directory.test.mjs`, `tests/person-bio-and-roles-coverage.test.mjs` |
| `lib/rewind/routing.ts` | [ARC-GEO-001](../architecture/GEOSPATIAL_AND_MAP_MODES.md), [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md) | `tests/map-resilience.test.mjs`, `tests/places-hierarchy.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs`, `tests/transit-routing-animations.test.mjs`, `tests/travel-and-maps.test.mjs` |
| `lib/rewind/sources.ts` | [EVD-MTH-001](../METHODOLOGY.md), [EVD-POL-001](../policy/SOURCE_POLICY.md), [EVD-SRC-001](../standards/SOURCE_CLASSIFICATION.md) | `tests/docs-integrity.test.mjs`, `tests/evidence-engine.test.mjs`, `tests/temporal-evidence-standards.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `lib/rewind/temporal.ts` | [CHR-STD-001](../standards/TEMPORAL_STANDARD.md) | `tests/temporal-evidence-standards.test.mjs` |
| `lib/rewind/topics.ts` | [EVT-INC-001](../policy/EVENT_INCLUSION_POLICY.md) | `tests/data-integrity.test.mjs`, `tests/evidence-engine.test.mjs` |
| `lib/rewind/transport.ts` | [ARC-GEO-001](../architecture/GEOSPATIAL_AND_MAP_MODES.md) | `tests/map-resilience.test.mjs`, `tests/transit-routing-animations.test.mjs`, `tests/travel-and-maps.test.mjs` |
| `lib/rewind/travel.ts` | [ARC-GEO-001](../architecture/GEOSPATIAL_AND_MAP_MODES.md), [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md) | `tests/map-resilience.test.mjs`, `tests/places-hierarchy.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs`, `tests/transit-routing-animations.test.mjs`, `tests/travel-and-maps.test.mjs` |
| `lib/rewind/types.ts` | [DB-SCH-001](../DATA_SCHEMA.md) | `tests/data-integrity.test.mjs`, `tests/database-schema-and-seeds.test.mjs`, `tests/security-audit.test.mjs`, `tests/supabase-data-layer.test.mjs`, `tests/supabase-integration.test.mjs` |
| `lib/supabase/client.ts` | [DB-SCH-001](../DATA_SCHEMA.md) | `tests/data-integrity.test.mjs`, `tests/database-schema-and-seeds.test.mjs`, `tests/security-audit.test.mjs`, `tests/supabase-data-layer.test.mjs`, `tests/supabase-integration.test.mjs` |
| `lib/supabase/server.ts` | [DB-SCH-001](../DATA_SCHEMA.md) | `tests/data-integrity.test.mjs`, `tests/database-schema-and-seeds.test.mjs`, `tests/security-audit.test.mjs`, `tests/supabase-data-layer.test.mjs`, `tests/supabase-integration.test.mjs` |
| `scripts/apply-all-migrations.mjs` | [DB-SCH-001](../DATA_SCHEMA.md) | `tests/data-integrity.test.mjs`, `tests/database-schema-and-seeds.test.mjs`, `tests/security-audit.test.mjs`, `tests/supabase-data-layer.test.mjs`, `tests/supabase-integration.test.mjs` |
| `scripts/build-verified.sh` | [OPS-CNT-001](../CONTRIBUTING.md) | `tests/git-workflow-rules.test.mjs` |
| `scripts/calculate-source-trust.ts` | [EVD-POL-001](../policy/SOURCE_POLICY.md) | `tests/evidence-engine.test.mjs`, `tests/ui-maps-and-sources.test.mjs` |
| `scripts/docs/find.mjs` | [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md), [NAV-IDX-001](README.md), [NAV-ROOT-001](../INDEX.md), [PLN-DOC-002](../planning/packages/DOC-02.md) | `tests/docs-navigation-system.test.mjs` |
| `scripts/docs/generate-indexes.mjs` | [GOV-XREF-001](../governance/CROSS_REFERENCE_STANDARD.md), [NAV-IDX-001](README.md), [PLN-DOC-002](../planning/packages/DOC-02.md) | `tests/docs-navigation-system.test.mjs` |
| `scripts/docs/lib.mjs` | [GOV-DOC-001](../governance/DOCUMENTATION_STANDARD.md), [GOV-XREF-001](../governance/CROSS_REFERENCE_STANDARD.md) | `tests/docs-navigation-system.test.mjs` |
| `scripts/docs/read-section.mjs` | [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md), [NAV-IDX-001](README.md), [NAV-ROOT-001](../INDEX.md), [PLN-DOC-002](../planning/packages/DOC-02.md) | `tests/docs-navigation-system.test.mjs` |
| `scripts/docs/resolve-reference.mjs` | [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md), [NAV-IDX-001](README.md), [PLN-DOC-002](../planning/packages/DOC-02.md) | `tests/docs-navigation-system.test.mjs` |
| `scripts/docs/validate-docs.mjs` | [GOV-AUTH-001](../governance/DOCUMENT_AUTHORITY.md), [GOV-DOC-001](../governance/DOCUMENTATION_STANDARD.md), [GOV-XREF-001](../governance/CROSS_REFERENCE_STANDARD.md), [PLN-DOC-001](../planning/packages/DOC-01.md) | `tests/docs-navigation-system.test.mjs` |
| `scripts/install-ci.sh` | [OPS-DEV-001](../guides/getting-started.md) | `tests/git-workflow-rules.test.mjs` |
| `scripts/run-forensic-ingestion.ts` | [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) | `tests/evidence-engine.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `scripts/safe-branch-merge.mjs` | [GOV-AGT-001](../../AGENTS.md) | `tests/git-workflow-rules.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `scripts/sites-env.sh` | [OPS-DEV-001](../guides/getting-started.md) | `tests/git-workflow-rules.test.mjs` |
| `scripts/sync-corpus-to-supabase.ts` | [DB-SCH-001](../DATA_SCHEMA.md) | `tests/data-integrity.test.mjs`, `tests/database-schema-and-seeds.test.mjs`, `tests/security-audit.test.mjs`, `tests/supabase-data-layer.test.mjs`, `tests/supabase-integration.test.mjs` |
| `scripts/verify-git-workflow.mjs` | [GOV-AGT-001](../../AGENTS.md), [OPS-CNT-001](../CONTRIBUTING.md) | `tests/git-workflow-rules.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
| `scripts/verify-spatial-coordinates.ts` | [GEO-LOC-001](../standards/LOCATION_STANDARD.md) | `tests/places-hierarchy.test.mjs`, `tests/remote-attendance-and-places-fix.test.mjs`, `tests/temporal-evidence-standards.test.mjs` |
