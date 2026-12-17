---
id: PLN-DOC-002
title: Work Package DOC-02 — Navigation and Task Routing
domain: planning
authority: reference
status: accepted
implementation_status: verified
scope: Execution record for DOC-02 canonical register, generated navigation indexes, glossary, and docs CLI utilities
reviewed_at: 2026-12-17
governed_by:
  - GOV-CTX-001
depends_on:
  - GOV-DOC-001
  - GOV-XREF-001
---

# Work Package `DOC-02`: Navigation and Task Routing

## 1. Objective

Provide a machine-readable canonical registry ([DOCUMENT_REGISTER.json](../../navigation/DOCUMENT_REGISTER.json)), deterministic index generators, a glossary, and CLI utilities (`npm run docs:find`, `docs:read`, `docs:table`, `docs:code`, `docs:tests`, `docs:generate`, `docs:validate`, `docs:sizes`) reconciled strictly against existing repository paths, tables, API routes, and tests.

## 2. Deliverables

- [Top-Level Documentation Index](../../INDEX.md) (`NAV-ROOT-001`)
- [Navigation Index](../../navigation/README.md) (`NAV-IDX-001`)
- [Glossary](../../navigation/GLOSSARY.md) (`NAV-GLOS-001`)
- [Document Register](../../navigation/DOCUMENT_REGISTER.json)
- Generated indexes under `docs/navigation/`: `TASK_ROUTER.md`, `BACKLINKS_INDEX.md`, `SOURCE_CODE_INDEX.md`, `DATABASE_TABLE_INDEX.md`, `API_ENDPOINT_INDEX.md`, `TEST_COVERAGE_INDEX.md`, `REQUIREMENTS_INDEX.md`, `DEPENDENCY_MAP.md`
- CLI & validator modules under `scripts/docs/`

## 3. Verification

- Verified via `npm run docs:generate`, `npm run docs:validate`, `npm run test:docs`, and [docs-navigation-system.test.mjs](../../../tests/docs-navigation-system.test.mjs).

## 4. Next Step

All future documentation packages (`DOC-03`–`DOC-07`) register new or migrated documents in [DOCUMENT_REGISTER.json](../../navigation/DOCUMENT_REGISTER.json) and regenerate indexes with `npm run docs:generate`.
