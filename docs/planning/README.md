---
id: PLN-IDX-001
title: Planning and Task Continuation Index
domain: planning
authority: reference
status: accepted
implementation_status: in_progress
scope: Persistent multi-PR work package register, templates, and task continuation workflow
reviewed_at: 2026-12-17
governed_by:
  - GOV-CTX-001
depends_on: []
---

# Planning and Task Continuation

## 1. Purpose and Scope

This directory maintains persistent, conversation-independent planning records for REWiND's documentation and architectural work packages so any agent can resume work across sessions without re-discovering project state.

## 2. Work Packages (`DOC-01` through `DOC-08`)

The canonical machine-readable status and dependency graph for all packages lives in [TASK_REGISTER.json](TASK_REGISTER.json).

| Package | Title | Status | Package File |
| --- | --- | --- | --- |
| `DOC-01` | Governance and document authority | `verified` | [DOC-01](packages/DOC-01.md) |
| `DOC-02` | Navigation and task routing | `verified` | [DOC-02](packages/DOC-02.md) |
| `DOC-03` | Historical domain documentation | `planned` | Pending incremental creation |
| `DOC-04` | Database documentation | `planned` | Pending incremental creation |
| `DOC-05` | Application and design documentation | `planned` | Pending incremental creation |
| `DOC-06` | Security and operations | `planned` | Pending incremental creation |
| `DOC-07` | Agent and context optimisation | `planned` | Pending incremental creation |
| `DOC-08` | Documentation verification | `in_progress` | Core CLI & CI gates shipped in `DOC-01`/`DOC-02` |

## 3. Reusable Templates

Templates under `docs/planning/templates/` are excluded from authoritative document registration (`excluded_templates` in [DOCUMENT_REGISTER.json](../navigation/DOCUMENT_REGISTER.json)):

- [Specification Template](templates/SPECIFICATION_TEMPLATE.md) — 9-section starter template for new canonical specifications.
- [Checkpoint Template](templates/CHECKPOINT_TEMPLATE.md) — Standardized handoff format for interrupted tasks.

## 4. Related Specifications & Review Records

- [PR #44 Option A Review Coverage Register](reviews/PR44_REVIEW_COVERAGE_REGISTER.md) — Complete 136-file subsystem audit matrix, P0/P1 reconciliation, non-production migration rehearsal, and verification evidence (`PLN-REV-001`).
- [Context Management — Task Resumption](../governance/CONTEXT_MANAGEMENT.md#3-task-resumption)
- [Documentation Standard — Incremental Non-Placeholder Policy](../governance/DOCUMENTATION_STANDARD.md#gov-doc-001-r02--incremental-non-placeholder-policy)
