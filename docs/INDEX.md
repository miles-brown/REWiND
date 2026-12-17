---
id: NAV-ROOT-001
title: REWiND Documentation Index
domain: navigation
authority: canonical
status: accepted
implementation_status: verified
scope: Top-level entry point for REWiND governance, navigation indexes, domain standards, and CLI documentation tools
reviewed_at: 2026-12-17
governed_by:
  - GOV-AUTH-001
depends_on:
  - GOV-CTX-001
---

# REWiND Documentation Index

Welcome to the REWiND Evidence Atlas knowledge base. Start from [AGENTS.md](../AGENTS.md) for mandatory project invariants, then load only the specifications relevant to your task using [TASK_ROUTER.md](navigation/TASK_ROUTER.md) or the CLI commands below.

## 1. Quick Retrieval Commands

```bash
npm run docs:find -- "historical location"      # Search register by subject, table, route, or requirement
npm run docs:read -- GOV-CTX-001#task-resumption # Read a single section by Document ID and anchor
npm run docs:table -- event_person_locations      # Locate owning specifications and migrations for a table
npm run docs:code -- lib/rewind/places.ts        # Identify specs and tests governing a source path
npm run docs:tests -- GOV-AUTH-001-R01           # Find verification tests for a document or requirement
npm run docs:validate                            # Validate links, anchors, IDs, DAG, and table coverage
```

## 2. Documentation Architecture Layers

| Layer | Entry Point | Purpose |
| --- | --- | --- |
| Operational Protocol | [AGENTS.md](../AGENTS.md) | Mandatory git isolation, evidentiary rigor, and pre-PR gates |
| Governance | [docs/governance/README.md](governance/README.md) | Authority tiers, IDs, cross-referencing, and context loading |
| Navigation & Indexes | [docs/navigation/README.md](navigation/README.md) | Canonical register, task router, glossary, and generated maps |
| Planning & Continuation | [docs/planning/README.md](planning/README.md) | Persistent work packages (`DOC-01`–`DOC-08`) and checkpoints |
| System Architecture | [docs/ARCHITECTURE.md](ARCHITECTURE.md) | Subsystems, [Event Model v2](architecture/EVENT_MODEL_V2.md), and [Geospatial Modes](architecture/GEOSPATIAL_AND_MAP_MODES.md) |
| Data & Database | [docs/DATA_SCHEMA.md](DATA_SCHEMA.md) | Entity schemas and [Database Table Index](navigation/DATABASE_TABLE_INDEX.md) |
| Methodology & Policies | [docs/METHODOLOGY.md](METHODOLOGY.md) | Verification scoring, inclusion, eligibility, and autopublish rules |
| Domain Standards | `docs/standards/*` | Canonical temporal, location, evidence, biographical, and venue rules |
| Accessibility & Guides | [docs/ACCESSIBILITY.md](ACCESSIBILITY.md) | WCAG 2.1 AA contracts, [Getting Started](guides/getting-started.md), and [Shortcuts](guides/keyboard-shortcuts.md) |

## 3. Existing Authoritative Specifications

- **Architecture**: [System Architecture](ARCHITECTURE.md), [System Overview](architecture/system-overview.md), [Event Model v2](architecture/EVENT_MODEL_V2.md), [Geospatial & Map Modes](architecture/GEOSPATIAL_AND_MAP_MODES.md), [Repo Growth & Roadmap](architecture/REPO_GROWTH_AND_ROADMAP.md)
- **Policies**: [Autopublish Policy](policy/AUTOPUBLISH_POLICY.md), [Event Inclusion Policy](policy/EVENT_INCLUSION_POLICY.md), [Person Eligibility Policy](policy/PERSON_ELIGIBILITY_POLICY.md), [Source Policy](policy/SOURCE_POLICY.md)
- **Standards**: [Temporal](standards/TEMPORAL_STANDARD.md), [Location](standards/LOCATION_STANDARD.md), [Event & Venue](standards/EVENT_AND_VENUE_STANDARD.md), [Biographical](standards/BIOGRAPHICAL_STANDARD.md), [People & Inclusion](standards/PEOPLE_AND_INCLUSION_STANDARD.md), [Evidence](standards/EVIDENCE_STANDARD.md), [Fact & Claim](standards/FACT_AND_CLAIM_STANDARD.md), [Source Classification](standards/SOURCE_CLASSIFICATION.md), [Verification](standards/VERIFICATION_STANDARD.md), [Corrections & Disputes](standards/CORRECTIONS_AND_DISPUTES.md), [Research Integrity](standards/RESEARCH_INTEGRITY.md), [AI Research Policy](standards/AI_RESEARCH_POLICY.md)
- **Guides & Backlog**: [Contributing](CONTRIBUTING.md), [Getting Started](guides/getting-started.md), [Keyboard Shortcuts](guides/keyboard-shortcuts.md), [Technical Backlog](TECHNICAL_BACKLOG.md)
