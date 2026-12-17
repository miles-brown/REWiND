---
id: GOV-DOC-001
title: Documentation Standard
domain: governance
authority: canonical
status: accepted
implementation_status: verified
scope: Document identifiers, requirement identifiers, YAML frontmatter schema, standard section anatomy, and context size budgets
reviewed_at: 2026-12-17
governed_by:
  - GOV-AUTH-001
depends_on: []
---

# Documentation Standard (`GOV-DOC-001`)

## 1. Purpose and Scope

This specification defines the structural format, metadata header, identifier grammar, and target token budgets for all modular REWiND specifications. It enables automated indexing, section-level extraction, and consistent agent navigation.

## 2. Identifiers

### Document IDs

Every authoritative document receives a permanent, location-independent Document ID matching `^[A-Z]{2,5}-[A-Z0-9]{2,6}-\d{3}$` (for example `GOV-AUTH-001`, `CHR-STD-001`, `ARC-EV2-001`). A Document ID MUST remain stable even if its file is moved or renamed during progressive domain migration (`DOC-03` through `DOC-06`).

Recommended domain prefixes:

| Prefix | Domain / Category |
| --- | --- |
| `GOV` | Governance and operational protocol |
| `NAV` | Navigation, register, and glossary |
| `PLN` | Planning, roadmap, and work packages |
| `ARC` | System and data architecture |
| `PER` | People and biographies |
| `EVT` | Events and participation |
| `CHR` | Chronology and temporal precision |
| `GEO` | Geography and historical places |
| `EVD` | Evidence, claims, verification, and sources |
| `ING` | Research and automated ingestion |
| `DB` | PostgreSQL / Drizzle database schema and RLS |
| `DES` | Frontend design and accessibility |
| `OPS` | Operations, contributing, and deployment |

### Requirement IDs

Individual normative requirements inside a specification receive stable identifiers formatted as `<DOC-ID>-R<NN>` (e.g. `GOV-DOC-001-R01`), matching `^[A-Z]{2,5}-[A-Z0-9]{2,6}-\d{3}-R\d{2}$`.

## 3. Standardised Document Metadata

New and migrated specifications MUST begin with a compact YAML frontmatter block:

```yaml
---
id: GOV-DOC-001
title: Documentation Standard
domain: governance
authority: canonical
status: accepted
implementation_status: verified
scope: Short one-line summary of owned subject
reviewed_at: 2026-12-17
governed_by:
  - GOV-AUTH-001
depends_on: []
---
```

When present, `id`, `domain`, `authority`, `status`, and `implementation_status` MUST match the document's entry in [DOCUMENT_REGISTER.json](../navigation/DOCUMENT_REGISTER.json).

## 4. Standard Document Anatomy

Authoritative specifications follow a predictable 9-section structure, omitting sections that do not apply to the subject:

| Section | Purpose |
| --- | --- |
| `§1 Purpose and Scope` | What the document governs and explicit boundaries |
| `§2 Definitions` | Subject-specific terminology not already in [GLOSSARY.md](../navigation/GLOSSARY.md) |
| `§3 Model` | Entities, attributes, and state transitions |
| `§4 Mandatory Requirements` | Normative rules with `<DOC-ID>-R<NN>` identifiers |
| `§5 Resolution Logic` | Deterministic decision or precedence procedures |
| `§6 Edge Cases` | Ambiguous, historical, or failure scenarios |
| `§7 Implementation` | Owning modules, database tables, and API endpoints |
| `§8 Verification` | Test suites and automated validation checks |
| `§9 Related Specifications` | Typed section-level cross-references |

A reusable starter layout is maintained in [SPECIFICATION_TEMPLATE.md](../planning/templates/SPECIFICATION_TEMPLATE.md).

## 5. Context Budgets

Target token budgets guide decomposition without sacrificing completeness:

| Document Class | Target Budget (Tokens) | Action When Exceeded |
| --- | --- | --- |
| Root `AGENTS.md` | ~1,800 | Move domain details to `docs/governance/` or scoped docs |
| Domain / Category `README.md` | ~400 | Keep as compact routing table |
| Standard Specification | ~1,200 | Check whether document owns multiple subjects |
| Complex Specification | ~2,500 | Consider splitting sub-topics into focused specs |
| Database Table Reference | ~800 | Link domain rules instead of duplicating prose |
| Active Task Package | ~600 | Summarize completed checkpoints cleanly |

Safety-critical, forensic, or security rules MUST NEVER be truncated solely to satisfy a target budget.

## 6. Mandatory Requirements

### GOV-DOC-001-R01 — Unique Stable IDs

Every Document ID and every Requirement ID MUST be globally unique across [DOCUMENT_REGISTER.json](../navigation/DOCUMENT_REGISTER.json) and MUST NOT be reused after retirement.

### GOV-DOC-001-R02 — Incremental Non-Placeholder Policy

New domain, database, design, and application documents MUST only be created when there is substantive, verified content to own. Empty placeholder files are prohibited.

### GOV-DOC-001-R03 — Standardised Metadata

All newly authored specifications MUST include valid YAML frontmatter matching their canonical entry in [DOCUMENT_REGISTER.json](../navigation/DOCUMENT_REGISTER.json).

## 7. Implementation and Verification

- Validation & token-budget reporting: [validate-docs.mjs](../../scripts/docs/validate-docs.mjs) (`npm run docs:validate`, `npm run docs:sizes`).
- Automated test coverage: [docs-navigation-system.test.mjs](../../tests/docs-navigation-system.test.mjs).

## 8. Related Specifications

- [Document Authority — Mandatory Registration](DOCUMENT_AUTHORITY.md#gov-auth-001-r03--mandatory-registration)
- [Cross-Reference Standard — Section-Level Precision](CROSS_REFERENCE_STANDARD.md#gov-xref-001-r01--section-level-precision)
