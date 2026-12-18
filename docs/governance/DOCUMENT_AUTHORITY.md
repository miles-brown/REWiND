---
id: GOV-AUTH-001
title: Document Authority
domain: governance
authority: canonical
status: accepted
implementation_status: verified
scope: Authority tiers, single subject ownership, canonical non-duplication, lifecycle states, and precedence rules
reviewed_at: 2026-12-17
governed_by:
  - GOV-AGT-001
depends_on: []
---

# Document Authority (`GOV-AUTH-001`)

## 1. Purpose and Scope

This specification defines how authoritative ownership is assigned, verified, and resolved across the REWiND documentation system. It ensures every subject has exactly one canonical owner and prevents contradictory rule duplication across documents.

## 2. Authority Tiers

Every registered document in [DOCUMENT_REGISTER.json](../navigation/DOCUMENT_REGISTER.json) carries an `authority` classification:

| Tier | Description | Maintenance Mode | Precedence |
| --- | --- | --- | --- |
| `canonical` | Authoritative rule, model, policy, or architectural contract | Hand-authored, PR-reviewed | Highest within its domain |
| `reference` | Explanatory guide, onboarding manual, or work-package tracking | Hand-authored, PR-reviewed | Subordinate to `canonical` |
| `generated` | Deterministic index or backlink matrix built from the register and codebase | Generated via `npm run docs:generate` | Derived; never hand-edited |
| `superseded` | Retired specification replaced by one or more newer documents | Frozen; must carry `supersedes` link in replacement | Non-authoritative |

### Precedence Order

When documents appear to conflict, resolve authority in strict descending order:

1. Root [AGENTS.md](../../AGENTS.md) (`GOV-AGT-001`) — mandatory repository invariants, git workflow, and workspace isolation.
2. `canonical` domain, architecture, database, or governance specifications owning the specific subject.
3. `reference` guides and work-package plans.
4. `generated` indexes (which mirror the register and repository code; if out of sync, regenerate and update the canonical register).

## 3. Lifecycle States

Specification approval and implementation readiness are tracked as separate fields so an approved specification is not confused with completed code:

- **`status` (specification approval)**:
  - `proposed` — Drafted for review; not yet ratified as governing policy.
  - `accepted` — Ratified specification governing the subject.
  - `superseded` — Replaced by a newer specification via `supersedes`.
- **`implementation_status` (code and test readiness)**:
  - `not_started` — No implementation exists yet.
  - `in_progress` — Partially implemented; work active.
  - `partial` — Core path exists, but documented edge cases or migrations remain open.
  - `verified` — Implementation exists and passes linked verification tests.
  - `not_applicable` — Purely procedural or conceptual governance rule with no runtime code.

## 4. Mandatory Requirements

### GOV-AUTH-001-R01 — Single Subject Ownership

Each canonical document MUST own one well-defined subject boundary. A document governing naming conventions MUST NOT also define constitutional succession, citizenship law, or UI rendering; it links to the owning specifications using [Cross-Reference Standard — Typed Relationships](CROSS_REFERENCE_STANDARD.md#3-typed-relationships).

### GOV-AUTH-001-R02 — Canonical Non-Duplication

Normative rules MUST be defined in exactly one canonical document. Downstream specifications, guides, and scoped instructions MUST reference the canonical requirement ID or section anchor rather than copying rule prose.

### GOV-AUTH-001-R03 — Mandatory Registration

Every authoritative Markdown document under `docs/` (excluding generated files under `docs/navigation/` and reusable templates under `docs/planning/templates/`) MUST be registered in [DOCUMENT_REGISTER.json](../navigation/DOCUMENT_REGISTER.json) with a unique Document ID, valid `authority`, `status`, `implementation_status`, and verified section anchors.

## 5. Verification

Enforced automatically by [validate-docs.mjs](../../scripts/docs/validate-docs.mjs) (`npm run docs:validate`) and [docs-navigation-system.test.mjs](../../tests/docs-navigation-system.test.mjs).

## 6. Related Specifications

- [Documentation Standard — Metadata and Structure](DOCUMENTATION_STANDARD.md#3-standardised-document-metadata)
- [Cross-Reference Standard — Mandatory Dependency Rules](CROSS_REFERENCE_STANDARD.md#4-mandatory-dependency-rules)
- [Context Management — Progressive Disclosure](CONTEXT_MANAGEMENT.md#2-progressive-disclosure-operating-cycle)
