---
id: NAV-IDX-001
title: Documentation Navigation Index
domain: navigation
authority: canonical
status: accepted
implementation_status: verified
scope: Navigation system overview, canonical document register, generated indexes, and retrieval CLI usage
reviewed_at: 2026-12-17
governed_by:
  - GOV-AUTH-001
depends_on:
  - GOV-XREF-001
  - GOV-CTX-001
---

# Documentation Navigation (`docs/navigation/`)

## 1. Purpose and Scope

The `docs/navigation/` subsystem allows AI agents and human contributors to locate the exact governing document, section anchor, database table, code module, API route, or verification test for any task without scanning the entire repository.

## 2. Canonical Sources vs. Generated Indexes

- **[DOCUMENT_REGISTER.json](DOCUMENT_REGISTER.json)** — Canonical machine-readable registry of every authoritative document, Document ID, section anchor, requirement ID, typed relationship, database table, API route, code path, and test suite.
- **[GLOSSARY.md](GLOSSARY.md)** — Hand-authored canonical definitions of REWiND domain and documentation terms (`NAV-GLOS-001`).

All other indexes in `docs/navigation/` are **generated deterministically** from `DOCUMENT_REGISTER.json` and live repository inspection via `npm run docs:generate` ([generate-indexes.mjs](../../scripts/docs/generate-indexes.mjs)):

| Generated Index | Responsibility |
| --- | --- |
| [TASK_ROUTER.md](TASK_ROUTER.md) | Task-oriented lookup by domain, subject, section anchor, and keywords |
| [BACKLINKS_INDEX.md](BACKLINKS_INDEX.md) | Automated incoming references (`referenced_by`) for every registered doc |
| [SOURCE_CODE_INDEX.md](SOURCE_CODE_INDEX.md) | Repository source paths mapped to owning specs and tests |
| [DATABASE_TABLE_INDEX.md](DATABASE_TABLE_INDEX.md) | All 39 Postgres tables across `db/schema.ts` & `db/schema-v2.ts`, migrations, and specs |
| [API_ENDPOINT_INDEX.md](API_ENDPOINT_INDEX.md) | API route handlers, HTTP methods, App Router pages, and specs |
| [TEST_COVERAGE_INDEX.md](TEST_COVERAGE_INDEX.md) | Automated test suites mapped to specifications and requirement IDs |
| [REQUIREMENTS_INDEX.md](REQUIREMENTS_INDEX.md) | Formal Requirement IDs (`*-R##`), parent anchors, and verification tests |
| [DEPENDENCY_MAP.md](DEPENDENCY_MAP.md) | Domain dependency matrix and Mermaid DAG of `governed_by` / `depends_on` edges |

## 3. CLI Utilities

| Command | Script | Purpose |
| --- | --- | --- |
| `npm run docs:find -- "<query>"` | [find.mjs](../../scripts/docs/find.mjs) | Ranked lookup across titles, scopes, keywords, tables, routes, and sections |
| `npm run docs:read -- <ID>#<anchor>` | [read-section.mjs](../../scripts/docs/read-section.mjs) | Extract a single heading section (or list outline if `#anchor` omitted) |
| `npm run docs:table -- <table>` | [resolve-reference.mjs](../../scripts/docs/resolve-reference.mjs) | Resolve table schema, migrations, governing specs, and tests |
| `npm run docs:code -- <path>` | [resolve-reference.mjs](../../scripts/docs/resolve-reference.mjs) | Resolve specs and tests governing a source file or directory |
| `npm run docs:tests -- <ID>` | [resolve-reference.mjs](../../scripts/docs/resolve-reference.mjs) | Resolve verification tests for a Document ID or Requirement ID |
| `npm run docs:generate` | [generate-indexes.mjs](../../scripts/docs/generate-indexes.mjs) | Regenerate all 8 derived navigation indexes |
| `npm run docs:validate` | [validate-docs.mjs](../../scripts/docs/validate-docs.mjs) | Enforce links, anchors, IDs, DAG acyclicity, table coverage, and index freshness |
| `npm run docs:sizes` | [validate-docs.mjs](../../scripts/docs/validate-docs.mjs) | Print per-document estimated token budgets |
