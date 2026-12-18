---
id: GOV-CTX-001
title: Context Management
domain: governance
authority: canonical
status: accepted
implementation_status: verified
scope: Progressive disclosure workflow, selective section loading, stop-reading rules, and conversation-independent task resumption
reviewed_at: 2026-12-17
governed_by:
  - GOV-AUTH-001
depends_on:
  - GOV-DOC-001
  - GOV-XREF-001
---

# Context Management (`GOV-CTX-001`)

## 1. Purpose and Scope

This specification defines how AI coding agents discover, load, and navigate REWiND documentation selectively so individual coding tasks remain accurate without exhausting context windows.

## 2. Progressive Disclosure Operating Cycle

Agents MUST follow a progressive disclosure path rather than reading the entire `docs/` tree:

1. **Operational invariants**: Read root [AGENTS.md](../../AGENTS.md) for mandatory workspace, git, and evidentiary invariants.
2. **Task routing**: Query the router via `npm run docs:find -- "<subject>"` or inspect [TASK_ROUTER.md](../navigation/TASK_ROUTER.md).
3. **Targeted section reading**: Read only the relevant section using `npm run docs:read -- <DOC-ID>#<anchor>` (or inspect the section outline first with `npm run docs:read -- <DOC-ID>`).
4. **Dependency & code resolution**: Resolve owning tables (`npm run docs:table -- <table>`), source files (`npm run docs:code -- <path>`), and verification tests (`npm run docs:tests -- <DOC-ID|REQ-ID>`).
5. **Implementation & verification**: Modify only the affected code/docs, run `npm run docs:validate` (when docs changed) and the mandatory 4-stage verification pipeline, and update task state.

### Stop-Reading Criteria

An agent has sufficient specification context to begin implementation once it has read:

- The authoritative section(s) owning the target behaviour.
- Any direct `governed_by` or `depends_on` rules explicitly cited by those sections.
- The mapped implementation files and targeted verification tests.

Do not load unrelated domain specifications (for example, media playback or royal naming) when working on an isolated subject (such as geospatial lookup or database migrations).

## 3. Task Resumption

Multi-PR or interrupted work MUST remain resumable across separate conversations without relying on chat transcripts:

1. Check [TASK_REGISTER.json](../planning/TASK_REGISTER.json) to identify active, pending, or blocked work packages (`DOC-01` through `DOC-08`).
2. Read the active package specification in [docs/planning/](../planning/README.md) (for example [DOC-01](../planning/packages/DOC-01.md) or [DOC-02](../planning/packages/DOC-02.md)).
3. Resume from the recorded `next_step` and `verification` gates rather than re-auditing completed packages.
4. When pausing mid-package, record progress using [CHECKPOINT_TEMPLATE.md](../planning/templates/CHECKPOINT_TEMPLATE.md).

## 4. Mandatory Requirements

### GOV-CTX-001-R01 — Selective Section Loading

Documentation tooling MUST support extracting a single heading section by `#anchor` without requiring full-file reads, stopping before the next heading of equal or higher level.

### GOV-CTX-001-R02 — Conversation-Independent Task Continuity

Multi-step documentation and architecture initiatives MUST persist status, dependencies, deliverables, and next actions in [TASK_REGISTER.json](../planning/TASK_REGISTER.json) and package files under `docs/planning/packages/`.

## 5. Implementation and Verification

- Retrieval CLIs: [find.mjs](../../scripts/docs/find.mjs), [read-section.mjs](../../scripts/docs/read-section.mjs), [resolve-reference.mjs](../../scripts/docs/resolve-reference.mjs).
- Tests: [docs-navigation-system.test.mjs](../../tests/docs-navigation-system.test.mjs).
