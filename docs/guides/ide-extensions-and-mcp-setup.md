# IDE Extensions & MCP Server Setup Guide

This guide documents the recommended editor extensions, workspace configuration files, and Model Context Protocol (MCP) integrations for the **REWiND Evidence Atlas**.

---

## 1. Workspace IDE Configuration

The repository includes pre-configured workspace files under `.vscode/` and the repo root:

- `.vscode/settings.json` — Pins TypeScript to the workspace `node_modules/typescript/lib` (TypeScript 5.9.x), enables ESLint v9 flat config (`eslint.config.mjs`), configures Tailwind CSS v4 IntelliSense against `app/globals.css`, binds the CodeRabbit YAML schema to `.coderabbit.yaml`, and excludes `.next/`, `.vinext/`, `.wrangler/`, and `dist/` from file watchers.
- `.vscode/extensions.json` — Lists workspace `recommendations` and `unwantedRecommendations` for non-project runtimes (PHP, Java, Python, Go, Ruby, C/C++, Docker) and the obsolete `ms-vscode.vscode-typescript-next` extension.
- `.markdownlint.json` & `.markdownlint-cli2.jsonc` — Tunes `davidanson.vscode-markdownlint` for GitHub-Flavored Markdown documentation across [AGENTS.md](../../AGENTS.md) and `docs/`, while ignoring build/skill folders.
- `.editorconfig` — Enforces UTF-8, LF line endings, and 2-space indentation.

### Essential vs. Unwanted Extensions

- **Keep enabled in REWiND**:
  - `dbaeumer.vscode-eslint`
  - `bradlc.vscode-tailwindcss`
  - `davidanson.vscode-markdownlint`
  - `github.vscode-github-actions`
- **Uninstall globally**:
  - `ms-vscode.vscode-typescript-next` (2023 nightly TypeScript 5.3 extension that conflicts with TypeScript 5.9.3 / React 19 / Next.js 16)
- **Recommended additions**:
  - `redhat.vscode-yaml` (YAML schema validation for `.coderabbit.yaml` and `.github/workflows/*.yml`)
  - `usernamehw.errorlens` & `yoavbls.pretty-ts-errors` (inline TypeScript/ESLint diagnostics)
  - `mtxr.sqltools` + `mtxr.sqltools-driver-pg` (inspecting Drizzle/PostgreSQL queries)
  - `eamodio.gitlens` & `editorconfig.editorconfig`

---

## 2. MCP Server Configuration (Read + Write Admin & Crawling)

Workspace MCP definitions live in `.mcp.json` using Streamable HTTP endpoints and browser OAuth (zero hardcoded tokens or secrets):

| Server Key | Endpoint | Purpose |
| :--- | :--- | :--- |
| `supabase-rewind` | `https://mcp.supabase.com/mcp?project_ref=nadbmxfqknnnyuadhdtk&read_only=false` | Scoped read+write admin access to the REWiND Supabase PostgreSQL project (migrations, SQL queries, RLS verification, logs). |
| `vercel` | `https://mcp.vercel.com` | Read+write access to Vercel deployments, build/runtime logs, environment variables, and domains. |
| `mapbox` | `https://mcp.mapbox.com/mcp` | Geospatial geocoding, reverse geocoding, routing, and coordinate verification. |

### Activating OAuth & Linking Vercel

1. In Antigravity, open **Additional Options (...) > MCP Servers** and sign in via OAuth for `supabase-rewind`, `vercel`, `mapbox`, and any installed crawling MCP plugins (**Firecrawl**, **Tavily**).
2. Link the local repository to your Vercel project so CLI and agent workflows resolve the REWiND target automatically:

   ```bash
   npx vercel link
   ```

---

## 3. Continuous Database Gap Auditing & Enrichment

Use these npm scripts (defined in [package.json](../../package.json)) alongside the `rewind-continuous-enrichment` skill in `.agents/skills/rewind-continuous-enrichment/SKILL.md`:

| Command | Purpose |
| :--- | :--- |
| `npm run db:audit-gaps` | Read-only audit of missing `people`, `events`, `places`, `venues`, `addresses`, `sources`, and `candidate_events` fields (supports `--json` and `--limit=<1-100>`). |
| `npm run geo:verify` | Validates coordinate bounds and flags inverted lat/lng or `(0, 0)` anomalies. |
| `npm run sources:trust` | Recalculates source trust scores across the catalog. |
| `npm run db:enrich` | Applies deterministic enrichment SQL (`scripts/enrich-database-records.ts`). |
| `npm run ingest:run` | Runs the forensic ingestion pipeline (`scripts/run-forensic-ingestion.ts`) with live deduplication (`findDuplicateEventAsync`). |

All modifications must follow the Permanent Addition & Non-Deletion Rule and evidentiary standards in [METHODOLOGY.md](../METHODOLOGY.md) and [SOURCE_POLICY.md](../policy/SOURCE_POLICY.md).
