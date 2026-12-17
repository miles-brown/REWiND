# AGENTS.md — Operational Protocol for AI Code Assistants

This document is the **highest-priority operational guideline** for AI coding assistants working in the **REWIND Evidence Atlas** codebase. Any AI agent operating in this repository MUST strictly follow these rules without exception.

---

## 1. Repository Identity, Remote Binding & Strict Workspace Isolation

- **Canonical Repository**: `https://github.com/miles-brown/REWiND.git`
- **Primary Git Remote**: `origin` (points strictly to `miles-brown/REWiND`)
- **NEVER** push, branch, or open PRs against any secondary or external repository.
- **STRICT REPOSITORY ISOLATION & ZERO EXTERNAL ACCESS (MANDATORY INVARIANT)**:
  - The **REWIND Evidence Atlas** is strictly isolated, independent, and self-contained.
  - Any AI assistant, agent, reviewer, or automated system operating in or on this repository is **STRICTLY PROHIBITED** from checking, opening, reading, executing, mentioning, involving, including, or referencing any other repository, project, or directory in the user's filesystem or GitHub folder (including, without limitation, `TS-Now` or any other sibling repository under `~/Github/`).
  - Operational scope is rigidly constrained to `/Users/milesbrown/Github/REWiND` (`~/Github/REWiND`).
  - Never inspect external files, never infer dependencies or features from other projects, and never cite or name any external repository in chat responses, code comments, commit messages, PR titles/descriptions, or documentation.

---

## 2. Mandatory Branch & Pull Request Workflow

**NEVER commit or push directly to `main`.** Every bugfix, feature, data update, or documentation addition must adhere to this exact lifecycle:

```mermaid
graph LR
    Main["origin/main"] --> Branch["git checkout -b feature/<name>"]
    Branch --> Code["Write Code & Docs"]
    Code --> Verify["Verification Pipeline"]
    Verify --> Push["git push origin feature/<name>"]
    Push --> PR["gh pr create --repo miles-brown/REWiND"]
    PR --> Review["User Review & Sign-Off"]
    Review --> Merge["gh pr merge --squash --delete-branch"]
```

### Step-by-Step Procedure

1. **Branch**:
   ```bash
   git checkout main
   git pull origin main
   git checkout -b feature/<descriptive-feature-name>
   # Or directly: git fetch origin && git checkout -b feature/<descriptive-feature-name> origin/main
   ```

2. **Implement & Test**:
   - Write clean, strongly typed TypeScript / React 19 components.
   - Maintain documentation integrity.

3. **Mandatory Pre-PR Verification Pipeline** (all must exit with code `0`):
   ```bash
   # 1. Typecheck
   npx tsc --noEmit

   # 2. Linting (0 errors, 0 warnings)
   npm run lint

   # 3. Production Build
   npm run build:vercel

   # 4. Automated Tests
   node --test tests/*.test.mjs
   ```

4. **Commit**:
   - Use conventional commit messages: `feat(timeline): ...`, `fix(slider): ...`, `docs(api): ...`.

5. **Push & Open Pull Request**:
   ```bash
   git push origin feature/<descriptive-feature-name>
   gh pr create --repo miles-brown/REWiND --base main --head feature/<descriptive-feature-name> --title "..." --body "..."
   ```

6. **Trigger Automated AI Code Reviews**:
   - **Gemini AI Review Agent**: Automatically runs in GitHub Actions on every PR push (`.github/workflows/gemini-pr-review.yml`) or locally via `npm run review:gemini`.
   - **Codex AI Review**:
     ```bash
     gh pr comment <PR_NUMBER> --repo miles-brown/REWiND --body "@codex review"
     ```
   - **CodeRabbit AI Review** (On-Demand to preserve free quotas):
     ```bash
     gh pr comment <PR_NUMBER> --repo miles-brown/REWiND --body "@coderabbitai review"
     ```
   - Inspect and address all forensic findings raised by Gemini, Codex, CodeRabbit, or GitHub Copilot.

7. **Wait for User Review & Merge Sign-Off**:
   - Provide the PR URL and a clear walkthrough summary to the user.
   - Do **NOT** merge the PR until the user has reviewed and approved it.
   - Once approved, merge safely using `npm run pr:safe-merge <PR_NUMBER>` (or `gh pr merge --squash --delete-branch` after verifying zero open child PRs target the branch).

### Mandatory PR Branch Isolation & Anti-Cascade Invariants

To prevent work duplication, PR closing cascades, and merge regressions, all AI coding assistants and contributors must strictly enforce these 4 invariants:

1. **Rule 1: Single Canonical Base (`--base main`)**:
   - Every pull request MUST have its own isolated feature branch cut freshly from `origin/main` and MUST target `--base main`.
   - **NEVER** open PRs targeting another unmerged or ephemeral feature branch.

2. **Rule 2: Foundation-First Modular Delivery (Trunk-Based Micro-PRs)**:
   - Land foundational layers (PostgreSQL schemas, DB clients, core utilities, shared types) in self-contained micro-PRs into `main` first.
   - Subsequent consumer features or UI components branch off the updated `main`.

3. **Rule 3: Rebase Instead of Stack for Concurrent Features**:
   - If feature branches are developed concurrently, synchronize with newly merged `main` via `git fetch origin && git rebase origin/main`.
   - Never stack unmerged PR branches onto one another.

4. **Rule 4: Safe Deletion & Cascade Prevention**:
   - `--delete-branch` is strictly permitted only for merged branches targeting `main`.
   - If stacked or child branches are ever encountered, rebase each child branch onto `origin/main` (`git fetch origin && git rebase origin/main`) and retarget child PRs to `main` via `gh pr edit <PR> --base main` *before* deleting any parent branch.

---

## 3. Architecture & Data Integrity Standards

1. **Forensic Evidence Rigor**:
   - Every historical event added to `data/rewind.ts` or the database MUST have valid `sourceIds` referencing primary government/parliamentary transcripts, unedited broadcast audio/video, or contemporary news reports.
   - Never fabricate or guess dates, coordinates, or participant lists.

2. **Accessibility Standards (WCAG 2.1 AA)**:
   - Radix Slider thumbs must receive `aria-label`, `aria-valuetext`, `aria-valuenow`, `aria-valuemin`, and `aria-valuemax`.
   - All interactive controls must support keyboard navigation (`Tab`, `Space`, `Enter`, Arrow keys) with visible `:focus-visible` styling.
   - Dynamic timeline updates must announce state via `aria-live="polite"`.

3. **Viewport & UI Responsiveness**:
   - The timeline console (`PersonTimeline.tsx` / `RewindExplorer.tsx`) must remain fixed to the viewport bottom with zero-gap clamping and proper padding so content never bleeds or overlaps.

4. **Biographical Naming & Role Separation Invariant**:
   - Personal names (`canonicalName`, `displayName`) must contain only the individual's actual name (e.g. `Tenzin Gyatso`, `David Armstrong-Jones`).
   - Never embed official roles, tenures, or specific ordinals (e.g. `14th Dalai Lama`) into personal name fields. Official numbered roles belong strictly in the structured `roles` array (`roles-seed.ts`).
   - In `primaryRole` and extended summaries, use natural current/former relational descriptors (e.g. `Current Dalai Lama & Spiritual Leader of Tibetan Buddhism`).

---

## 4. Repository Directory Structure

```
├── app/                      # Next.js 16 App Router (Routes & Server Pages)
├── components/
│   ├── rewind/               # Domain-specific historical atlas components
│   └── ui/                   # Reusable accessible UI primitives (Radix / Tailwind)
├── data/                     # Historical dataset models & seed registers
├── docs/                     # Comprehensive modular documentation suite
│   ├── INDEX.md              # Top-level documentation & CLI entry point
│   ├── governance/           # Document authority, cross-references & context rules
│   ├── navigation/           # Canonical DOCUMENT_REGISTER.json, glossary & generated indexes
│   ├── planning/             # Persistent work packages (DOC-01..DOC-08) & task register
│   ├── architecture/         # System architecture, Event Model v2 & geospatial modes
│   ├── guides/               # Getting started & keyboard shortcuts
│   ├── policy/               # Inclusion, eligibility, source & autopublish policies
│   ├── standards/            # Canonical temporal, location, evidence & bio standards
│   ├── ACCESSIBILITY.md      # WCAG AA & ARIA contracts
│   ├── CONTRIBUTING.md       # Contribution guidelines
│   ├── DATA_SCHEMA.md        # TypeScript entity contracts
│   └── METHODOLOGY.md        # Forensic evidence tiers & verification scoring
├── lib/                      # Pure helper utilities (citations, formatting)
├── scripts/                  # Build, environment, docs CLI (scripts/docs/) & verification scripts
└── tests/                    # Automated Node.js unit tests
```

---

## 5. PostgreSQL Architecture Invariants & Forensic Ingestion Systematics

All code interacting with the Supabase / PostgreSQL data layer, ingestion pipeline, or downstream event rendering MUST adhere to these 5 core invariants:

1. **Default Evidentiary Confidence**:
   - The default confidence level for claims, event presence, and uncorroborated records must strictly be `"limited"`. Never default unverified claims or fallback records to `"confirmed"` or `"strong"`.

2. **Database-First Live Entity/Place Resolution & Ingestion Deduplication**:
   - The ingestion pipeline (`lib/ingestion/pipeline.ts`) must perform asynchronous duplicate detection (`findDuplicateEventAsync`) against live Supabase PostgreSQL tables before insertion.
   - For distinct historical events occurring on the same date with matching base slugs, generate deterministic collision suffixes (`evt-...-2`, `evt-...-3`) rather than overwriting or throwing errors.

3. **Row-Level Security (RLS) & Coordinate Visibility**:
   - Location coordinate records in `event_person_locations` must enforce `public_visibility = 'public-exact'` in RLS policies to prevent unintentional leakage of sensitive coordinates or timestamps.

4. **Fail-Closed Year & Query Validation**:
   - All query parameters (such as `year` in `lib/rewind/events.ts`) must be strictly validated with regex (e.g. `/^\d{4}$/`) with immediate fail-closed return (empty array or 400 error) before passing into PostgREST `.like` or `.eq` filters to prevent malformed queries or unbounded scans.

5. **Transactional Claim Synchronization & Relationship Integrity**:
   - Synchronize claims using `persistedClaimIds` to prevent duplicate claim creation across adapters and services.
   - Route figures in comparison views (`/relationship/[a]/[b]`) must guard against self-pairs (`slugA !== slugB`) and preserve authoritative references across navigation.

6. **Permanent Addition & Non-Deletion Rule (Strict Invariant)**:
   - Once an entity (Person, Event, Place/Venue, Source, Timeline Milestone, Career Role, or Bio Record) has been added to the REWiND Evidence Atlas, it must **NEVER be deleted**.
   - Data is strictly additive and progressive. Records must only be improved, extended, enriched, modified, or merged under strict audited conditions:
     - **True Duplication**: When two records represent the exact same historical event or entity, perform live database deduplication (`findDuplicateEventAsync`), merging all attached claims, quotes, and co-attendees without losing context.
     - **Sparse / Incomplete Records**: Records with minimal info must NEVER be deleted for lack of information; they must be queued for automated enrichment and populated with verified primary sources, coordinates, dates, and biographical roles.
     - **Erroneous / Disputed Data**: Correct factual details in place or mark status as `"disputed"` / `"limited"`, maintaining archival provenance audit logs rather than removing records.

7. **Multi-Source Vacuum Crawlers & Participant Completeness**:
   - Ingestion crawlers and vacuum scrapers continuously index primary/secondary sources across official transcripts, parliamentary records, unedited broadcast audio/video, gazettes, and press archives.
   - Every ingested event must be verified for participant completeness: no confirmed attendees or participants may be omitted.
   - Every participant attached to an event must distinguish their **official title/office** (`role`, e.g. *"President of the United States"*, *"London Borough of Lambeth Presiding Officer"*) from their **event capacity** (`association`, e.g. *"interviewee"*, *"host"*, *"moderator"*, *"participant"*, *"contestant"*, *"expert-contributor"*, *"attendee"*).

---

## 6. Modular Documentation Navigation & Context Loading

Before reading large specification trees, locate only the governing section, tables, source modules, and verification tests required for the active task:

- **Entry Point & Task Router**: [docs/INDEX.md](docs/INDEX.md) and [docs/navigation/TASK_ROUTER.md](docs/navigation/TASK_ROUTER.md)
- **Canonical Document Registry**: [docs/navigation/DOCUMENT_REGISTER.json](docs/navigation/DOCUMENT_REGISTER.json)
- **Authority & Context Rules**: [docs/governance/DOCUMENT_AUTHORITY.md](docs/governance/DOCUMENT_AUTHORITY.md) (`GOV-AUTH-001`) and [docs/governance/CONTEXT_MANAGEMENT.md](docs/governance/CONTEXT_MANAGEMENT.md) (`GOV-CTX-001`)
- **Selective Retrieval & Validation CLI**:
  - `npm run docs:find -- "<subject>"` — Search registered specs, tables, routes, and sections
  - `npm run docs:read -- <DOC-ID>#<anchor>` — Read a single section (omit `#anchor` for outline)
  - `npm run docs:table -- <table>` — Resolve schema, migrations, governing specs, and tests
  - `npm run docs:code -- <path>` — Identify specifications and tests governing a file
  - `npm run docs:tests -- <DOC-ID|REQ-ID>` — Locate verification suites for a spec or requirement
  - `npm run docs:generate && npm run docs:validate` — Regenerate derived indexes and validate links, anchors, DAG acyclicity, and table coverage


