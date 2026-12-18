---
id: GOV-IDX-001
title: Governance Documentation Index
domain: governance
authority: canonical
status: accepted
implementation_status: verified
scope: Index of REWiND documentation governance, authority, cross-referencing, and context-loading specifications
reviewed_at: 2026-12-17
governed_by:
  - GOV-AGT-001
depends_on: []
---

# REWiND Governance Documentation

## 1. Purpose and Scope

The `docs/governance/` suite establishes the authoritative rules that govern how REWiND documentation is structured, identified, cross-referenced, loaded by AI agents, and maintained over time. Keeping these rules in dedicated governance specifications prevents root [AGENTS.md](../../AGENTS.md) from expanding unboundedly while giving contributors and coding agents exact, section-addressable contracts.

## 2. Authoritative Specifications

| Document ID | Specification | Owns |
| --- | --- | --- |
| `GOV-AUTH-001` | [Document Authority](DOCUMENT_AUTHORITY.md) | Authority tiers, precedence rules, single subject ownership, dual lifecycle tracking |
| `GOV-DOC-001` | [Documentation Standard](DOCUMENTATION_STANDARD.md) | Frontmatter schema, Document/Requirement IDs, 9-section anatomy, context budgets |
| `GOV-XREF-001` | [Cross-Reference Standard](CROSS_REFERENCE_STANDARD.md) | Section-level link syntax, anchor slugification, typed relationships, automated backlinks |
| `GOV-CTX-001` | [Context Management](CONTEXT_MANAGEMENT.md) | Progressive disclosure cycle, stop-reading rules, task resumption and checkpoints |

## 3. Related Operational Governance

- [AGENTS.md](../../AGENTS.md) — Highest-priority repository invariants, branch isolation, and pre-PR gates.
- [Research Integrity Standard](../standards/RESEARCH_INTEGRITY.md) — Scientific and historiographical integrity rules.
- [AI Research Policy](../standards/AI_RESEARCH_POLICY.md) — Principles of AI use in evidentiary research and workspace isolation.
- [Documentation Navigation Index](../navigation/README.md) — Machine-readable register, generated indexes, and CLI retrieval tools.
- [Planning & Task Continuation](../planning/README.md) — Work packages (`DOC-01` through `DOC-08`), task register, and templates.
