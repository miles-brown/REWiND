<!-- GENERATED FILE: Do not edit manually. Run `npm run docs:generate` to regenerate. -->

# API Endpoint & Application Route Index

## 1. API Route Handlers (`app/api/`)

| HTTP Path | Methods | Route File | Governing Specifications |
| --- | --- | --- | --- |
| `/api/admin/evidence` | `GET`, `POST` | `app/api/admin/evidence/route.ts` | [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) |
| `/api/export/event/[slug]/pdf` | `GET` | `app/api/export/event/[slug]/pdf/route.ts` | [ARC-SYS-001](../ARCHITECTURE.md) |
| `/api/export/person/[slug]/pdf` | `GET` | `app/api/export/person/[slug]/pdf/route.ts` | [ARC-SYS-001](../ARCHITECTURE.md) |
| `/api/search` | `GET` | `app/api/search/route.ts` | [ARC-SYS-001](../ARCHITECTURE.md) |

## 2. Application Pages (`app/**/page.tsx`)

| Route | Page Component | Governing Specifications |
| --- | --- | --- |
| `/` | `app/page.tsx` | [ARC-SYS-001](../ARCHITECTURE.md), [NAV-RDM-001](../../README.md) |
| `/admin/evidence` | `app/admin/evidence/page.tsx` | [EVD-VER-001](../standards/VERIFICATION_STANDARD.md), [GOV-AIR-001](../standards/AI_RESEARCH_POLICY.md), [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) |
| `/compare` | `app/compare/page.tsx` | [ARC-SYS-001](../ARCHITECTURE.md), [ARC-TAX-001](../standards/TAXONOMY_AND_SYSTEM_FUNCTIONS.md) |
| `/event/[slug]` | `app/event/[slug]/page.tsx` | [ARC-EV2-001](../architecture/EVENT_MODEL_V2.md), [DES-SYS-001](../architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md), [EVT-INC-001](../policy/EVENT_INCLUSION_POLICY.md), [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md) |
| `/events` | `app/events/page.tsx` | [ARC-EV2-001](../architecture/EVENT_MODEL_V2.md), [EVT-INC-001](../policy/EVENT_INCLUSION_POLICY.md) |
| `/methodology` | `app/methodology/page.tsx` | [EVD-MTH-001](../METHODOLOGY.md) |
| `/people` | `app/people/page.tsx` | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md), [PER-ELG-001](../policy/PERSON_ELIGIBILITY_POLICY.md), [PER-INC-001](../standards/PEOPLE_AND_INCLUSION_STANDARD.md) |
| `/person/[slug]` | `app/person/[slug]/page.tsx` | [ARC-GEO-001](../architecture/GEOSPATIAL_AND_MAP_MODES.md), [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md), [PER-INC-001](../standards/PEOPLE_AND_INCLUSION_STANDARD.md) |
| `/person/[slug]/[year]` | `app/person/[slug]/[year]/page.tsx` | [ARC-GEO-001](../architecture/GEOSPATIAL_AND_MAP_MODES.md), [CHR-STD-001](../standards/TEMPORAL_STANDARD.md) |
| `/place/[slug]` | `app/place/[slug]/page.tsx` | [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md), [GEO-LOC-001](../standards/LOCATION_STANDARD.md) |
| `/places` | `app/places/page.tsx` | [DES-SYS-001](../architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md), [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md), [GEO-LOC-001](../standards/LOCATION_STANDARD.md) |
| `/quotes` | `app/quotes/page.tsx` | [DB-SCH-001](../DATA_SCHEMA.md), [EVD-STD-001](../standards/EVIDENCE_STANDARD.md) |
| `/relationship/[a]/[b]` | `app/relationship/[a]/[b]/page.tsx` | [ARC-SYS-001](../ARCHITECTURE.md) |
| `/relationship/meeting/[...slugs]` | `app/relationship/meeting/[...slugs]/page.tsx` | — |
| `/relationships` | `app/relationships/page.tsx` | [PLN-RDM-001](../architecture/REPO_GROWTH_AND_ROADMAP.md) |
| `/roles` | `app/roles/page.tsx` | [ARC-TAX-001](../standards/TAXONOMY_AND_SYSTEM_FUNCTIONS.md), [DES-SYS-001](../architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md) |
| `/source/[id]` | `app/source/[id]/page.tsx` | [EVD-POL-001](../policy/SOURCE_POLICY.md), [EVD-SRC-001](../standards/SOURCE_CLASSIFICATION.md) |
| `/sources` | `app/sources/page.tsx` | [EVD-POL-001](../policy/SOURCE_POLICY.md), [EVD-SRC-001](../standards/SOURCE_CLASSIFICATION.md) |
| `/topic/[slug]` | `app/topic/[slug]/page.tsx` | [DB-SCH-001](../DATA_SCHEMA.md) |
| `/topics` | `app/topics/page.tsx` | [DB-SCH-001](../DATA_SCHEMA.md) |
