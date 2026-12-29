<!-- GENERATED FILE: Do not edit manually. Run `npm run docs:generate` to regenerate. -->

# REWiND Agent Task Router

Use this router (or `npm run docs:find -- "<subject>"`) to jump directly to the authoritative document and section anchor for a task.

## 1. Domain & Subject Routes

### Architecture

| ID | Specification | Primary Sections | Keywords |
| --- | --- | --- | --- |
| `ARC-EV2-001` | [REWiND Event Model v2 Schema Specification](../architecture/EVENT_MODEL_V2.md) | [1. Architectural Vision & Core Principles](../architecture/EVENT_MODEL_V2.md#1-architectural-vision--core-principles)<br/>[2. Conceptual Entity-Relationship Architecture](../architecture/EVENT_MODEL_V2.md#2-conceptual-entity-relationship-architecture)<br/>[3. Field Mapping Matrix (v1 -> v2)](../architecture/EVENT_MODEL_V2.md#3-comprehensive-field-mapping-matrix-model-v1--model-v2) | `event model v2`, `knowledge graph`, `three-tier geospatial`, `sub-events`, `broadcasts` |
| `ARC-GEO-001` | [Geospatial & Map Modes Specification](../architecture/GEOSPATIAL_AND_MAP_MODES.md) | [1. Map View Definitions & Profiles](../architecture/GEOSPATIAL_AND_MAP_MODES.md#1-map-view-definitions--visual-performance-profiles)<br/>[2. Flight Corridor & Transit Routing Hierarchy](../architecture/GEOSPATIAL_AND_MAP_MODES.md#2-flight-corridor--transit-routing-hierarchy)<br/>[4. Error Resilience & Raster Fallbacks](../architecture/GEOSPATIAL_AND_MAP_MODES.md#4-error-resilience--independent-raster-fallbacks) | `map modes`, `contrails`, `flight arcs`, `routing`, `maplibre` |
| `ARC-OVW-001` | [System Overview](../architecture/system-overview.md) | [1. Architectural Philosophy](../architecture/system-overview.md#1-architectural-philosophy)<br/>[2. Directory Structure](../architecture/system-overview.md#2-directory-structure) | `system overview`, `philosophy`, `directory structure` |
| `ARC-SYS-001` | [REWiND System Architecture](../ARCHITECTURE.md) | [1. Chronology Engine](../ARCHITECTURE.md#1-chronology-engine-componentsrewindpersontimelinetsx)<br/>[2. Geospatial Visualization](../ARCHITECTURE.md#2-geospatial-visualization--forensic-transit-hud-componentsrewindmapgraphictsx)<br/>[3. Command Palette](../ARCHITECTURE.md#3-command-palette-componentsrewindcommandpalettetsx) | `architecture`, `subsystems`, `timeline`, `map`, `citations` |
| `ARC-TAX-001` | [REWiND Master Taxonomy, Content Logic & System Functions Specification](../standards/TAXONOMY_AND_SYSTEM_FUNCTIONS.md) | [1. Master Controlled Taxonomies](../standards/TAXONOMY_AND_SYSTEM_FUNCTIONS.md#1-master-controlled-taxonomies)<br/>[2. Complete Catalog of System Functions & Logic Contracts](../standards/TAXONOMY_AND_SYSTEM_FUNCTIONS.md#2-complete-catalog-of-system-functions--logic-contracts) | `taxonomy`, `system functions`, `event category`, `classification`, `gazetteer` |

### Chronology

| ID | Specification | Primary Sections | Keywords |
| --- | --- | --- | --- |
| `CHR-STD-001` | [REWiND Temporal Data Standard](../standards/TEMPORAL_STANDARD.md) | [2. Canonical ISO-8601 Machine Format](../standards/TEMPORAL_STANDARD.md#2-canonical-iso-8601-machine-format)<br/>[3. Temporal Precision Spectrum](../standards/TEMPORAL_STANDARD.md#3-temporal-precision-spectrum)<br/>[4. Local Civil Time & Time Zones](../standards/TEMPORAL_STANDARD.md#4-local-civil-time--time-zone-architecture) | `temporal`, `iso-8601`, `dates`, `precision`, `timezone` |

### Database

| ID | Specification | Primary Sections | Keywords |
| --- | --- | --- | --- |
| `DB-SCH-001` | [REWiND Data Schema Specification](../DATA_SCHEMA.md) | [1. Types & Enums](../DATA_SCHEMA.md#1-types--enums)<br/>[2. Entity Schemas](../DATA_SCHEMA.md#2-entity-schemas)<br/>[3. Event Model v2 Architecture](../DATA_SCHEMA.md#3-event-model-v2-knowledge-graph-architecture) | `schema`, `drizzle`, `postgresql`, `supabase`, `rls` |

### Design

| ID | Specification | Primary Sections | Keywords |
| --- | --- | --- | --- |
| `DES-A11Y-001` | [REWiND Accessibility & Interaction Contract](../ACCESSIBILITY.md) | [1. WAI-ARIA Slider Semantics](../ACCESSIBILITY.md#1-wai-aria-slider-semantics)<br/>[2. Live Regions & Announcements](../ACCESSIBILITY.md#2-live-regions--screen-reader-announcements)<br/>[3. Keyboard Navigation Contract](../ACCESSIBILITY.md#3-keyboard-navigation-contract) | `accessibility`, `wcag`, `aria`, `slider`, `keyboard` |
| `DES-KEY-001` | [Keyboard Navigation & Shortcuts Guide](../guides/keyboard-shortcuts.md) | [1. Global Timeline Hotkeys](../guides/keyboard-shortcuts.md#1-global-timeline-hotkeys)<br/>[2. Global Search & Command Palette](../guides/keyboard-shortcuts.md#2-global-search--command-palette) | `keyboard`, `shortcuts`, `hotkeys`, `playback`, `command palette` |
| `DES-SYS-001` | [REWiND Design System, Visual Consistency & Viewport Alignment Standard](../architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md) | [1. Visual Identity & Forensic Obsidian Aesthetic](../architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md#1-visual-identity--forensic-obsidian-aesthetic)<br/>[2. Viewport Alignment, Quadrant Allocation & Z-Index Registry](../architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md#2-viewport-alignment-quadrant-allocation--z-index-registry)<br/>[5. Page Feature Architecture & Anti-Gimmick Legibility Standard](../architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md#5-page-feature-architecture--anti-gimmick-legibility-standard) | `design system`, `forensic obsidian`, `wcag`, `contrast`, `z-index` |

### Events

| ID | Specification | Primary Sections | Keywords |
| --- | --- | --- | --- |
| `EVT-INC-001` | [REWiND Policy: Event Inclusion & Granularity Constitution](../policy/EVENT_INCLUSION_POLICY.md) | [1. Definition of a REWIND Event](../policy/EVENT_INCLUSION_POLICY.md#1-definition-of-a-rewind-event)<br/>[2. Event Granularity & Hierarchy](../policy/EVENT_INCLUSION_POLICY.md#2-event-granularity--parentchild-hierarchy)<br/>[3. Presence Modes](../policy/EVENT_INCLUSION_POLICY.md#3-presence-modes) | `event inclusion`, `granularity`, `sub-events`, `presence modes`, `event taxonomy` |
| `EVT-VEN-001` | [REWiND Event, Venue & Geospatial Routing Standard](../standards/EVENT_AND_VENUE_STANDARD.md) | [1. Event Entity Architecture](../standards/EVENT_AND_VENUE_STANDARD.md#1-event-entity-architecture)<br/>[2. Geospatial & Venue Hierarchy](../standards/EVENT_AND_VENUE_STANDARD.md#2-geospatial--venue-hierarchy)<br/>[3. Participants, Roles & Presence Confidence](../standards/EVENT_AND_VENUE_STANDARD.md#3-participants-roles--presence-confidence) | `event`, `venue`, `sub-venue`, `remote attendance`, `participant precedence` |

### Evidence

| ID | Specification | Primary Sections | Keywords |
| --- | --- | --- | --- |
| `EVD-CLM-001` | [REWiND Fact & Claim Standard](../standards/FACT_AND_CLAIM_STANDARD.md) | [1. Claim-Level Decomposition](../standards/FACT_AND_CLAIM_STANDARD.md#1-claim-level-decomposition)<br/>[2. Controlled Claim Statuses](../standards/FACT_AND_CLAIM_STANDARD.md#2-controlled-claim-statuses)<br/>[3. Epistemic Classification](../standards/FACT_AND_CLAIM_STANDARD.md#3-epistemic-classification-fact-assertion-opinion) | `claims`, `facts`, `allegations`, `assertions`, `epistemic` |
| `EVD-COR-001` | [REWiND Corrections & Disputes Standard](../standards/CORRECTIONS_AND_DISPUTES.md) | [2. Prohibition on Silent Rewriting](../standards/CORRECTIONS_AND_DISPUTES.md#2-prohibition-on-silent-rewriting)<br/>[4. Formal Dispute Workflow](../standards/CORRECTIONS_AND_DISPUTES.md#4-formal-dispute-workflow) | `corrections`, `disputes`, `contestation`, `audit log`, `discrepancy` |
| `EVD-MTH-001` | [REWiND Forensic Evidence Methodology](../METHODOLOGY.md) | [1. Source Classification Hierarchy](../METHODOLOGY.md#1-source-classification-hierarchy)<br/>[4. Permanent Addition & Non-Deletion Rule](../METHODOLOGY.md#4-permanent-addition--non-deletion-rule)<br/>[6. Participant Role & Capacity Separation](../METHODOLOGY.md#6-participant-role--capacity-separation-standard) | `methodology`, `forensic`, `tiers`, `non-deletion`, `vacuum scraper` |
| `EVD-POL-001` | [REWiND Policy: Source Tiers, Evidence Rigor & Archival Integrity](../policy/SOURCE_POLICY.md) | [1. Source Tiers](../policy/SOURCE_POLICY.md#1-source-tiers)<br/>[2. Source Hashing & Provenance](../policy/SOURCE_POLICY.md#2-source-hashing--cryptographic-provenance)<br/>[4. Source Independence Formula](../policy/SOURCE_POLICY.md#4-source-independence-formula) | `source policy`, `hashing`, `provenance`, `independence`, `timestamp discrepancy` |
| `EVD-SRC-001` | [REWiND Source Classification Standard](../standards/SOURCE_CLASSIFICATION.md) | [1. High-Level Taxonomy](../standards/SOURCE_CLASSIFICATION.md#1-high-level-taxonomy)<br/>[2. Source Level](../standards/SOURCE_CLASSIFICATION.md#2-source-level)<br/>[3. Independence & Provenance Graph](../standards/SOURCE_CLASSIFICATION.md#3-independence--provenance-graph) | `source classification`, `primary`, `official records`, `media`, `journalism` |
| `EVD-STD-001` | [REWiND Evidence Standard](../standards/EVIDENCE_STANDARD.md) | [1. Source vs. Evidence vs. Claim](../standards/EVIDENCE_STANDARD.md#1-core-distinction-source-vs-evidence-vs-claim)<br/>[3. Direct vs. Inferential Evidence](../standards/EVIDENCE_STANDARD.md#3-direct-vs-inferential-evidence)<br/>[5. Contradictory Evidence](../standards/EVIDENCE_STANDARD.md#5-preservation-of-contradictory-evidence) | `evidence`, `source vs evidence vs claim`, `direct evidence`, `inferential`, `contradiction` |
| `EVD-VER-001` | [REWiND Verification Standard](../standards/VERIFICATION_STANDARD.md) | [2. Rejection of Percentages](../standards/VERIFICATION_STANDARD.md#2-rejection-of-pseudo-mathematical-percentages)<br/>[3. Corroboration Matrix](../standards/VERIFICATION_STANDARD.md#3-corroboration-matrix)<br/>[4. Verification Workflow](../standards/VERIFICATION_STANDARD.md#4-verification-workflow) | `verification`, `corroboration`, `confidence`, `workflow`, `audit` |

### Geography

| ID | Specification | Primary Sections | Keywords |
| --- | --- | --- | --- |
| `GEO-LOC-001` | [REWiND Location Data Standard](../standards/LOCATION_STANDARD.md) | [1. Principles of Historical Geography](../standards/LOCATION_STANDARD.md#1-principles-of-historical-geography)<br/>[2. 14-Tier Location Precision Spectrum](../standards/LOCATION_STANDARD.md#2-14-tier-location-precision-spectrum)<br/>[3. Principal vs. Participant Coordinates](../standards/LOCATION_STANDARD.md#3-principal-event-coordinate--participant-coordinates) | `location`, `geography`, `places`, `coordinates`, `precision` |

### Governance

| ID | Specification | Primary Sections | Keywords |
| --- | --- | --- | --- |
| `GOV-AGT-001` | [AGENTS.md — Operational Protocol for AI Code Assistants](../../AGENTS.md) | [1. Repository Identity & Workspace Isolation](../../AGENTS.md#1-repository-identity-remote-binding--strict-workspace-isolation)<br/>[2. Mandatory Branch & PR Workflow](../../AGENTS.md#2-mandatory-branch--pull-request-workflow)<br/>[3. Architecture & Data Integrity Standards](../../AGENTS.md#3-architecture--data-integrity-standards) | `agents`, `branch isolation`, `pr`, `rebase`, `workspace isolation` |
| `GOV-AIR-001` | [REWiND AI & Automated Research Policy](../standards/AI_RESEARCH_POLICY.md) | [1. Principles of AI Use](../standards/AI_RESEARCH_POLICY.md#1-principles-of-ai-use-in-evidentiary-research)<br/>[2. Strict Workspace Isolation](../standards/AI_RESEARCH_POLICY.md#2-strict-workspace-isolation--boundary-policy) | `ai research`, `llm`, `extraction`, `workspace isolation`, `guardrails` |
| `GOV-AUTH-001` | [Document Authority](../governance/DOCUMENT_AUTHORITY.md) | [2. Authority Tiers](../governance/DOCUMENT_AUTHORITY.md#2-authority-tiers)<br/>[3. Lifecycle States](../governance/DOCUMENT_AUTHORITY.md#3-lifecycle-states)<br/>[4. Mandatory Requirements](../governance/DOCUMENT_AUTHORITY.md#4-mandatory-requirements) | `authority`, `precedence`, `ownership`, `lifecycle`, `canonical` |
| `GOV-CTX-001` | [Context Management](../governance/CONTEXT_MANAGEMENT.md) | [2. Progressive Disclosure Operating Cycle](../governance/CONTEXT_MANAGEMENT.md#2-progressive-disclosure-operating-cycle)<br/>[3. Task Resumption](../governance/CONTEXT_MANAGEMENT.md#3-task-resumption)<br/>[4. Mandatory Requirements](../governance/CONTEXT_MANAGEMENT.md#4-mandatory-requirements) | `context`, `progressive disclosure`, `task resumption`, `checkpoint`, `stop reading` |
| `GOV-DOC-001` | [Documentation Standard](../governance/DOCUMENTATION_STANDARD.md) | [2. Identifiers](../governance/DOCUMENTATION_STANDARD.md#2-identifiers)<br/>[3. Standardised Document Metadata](../governance/DOCUMENTATION_STANDARD.md#3-standardised-document-metadata)<br/>[4. Standard Document Anatomy](../governance/DOCUMENTATION_STANDARD.md#4-standard-document-anatomy) | `document id`, `requirement id`, `frontmatter`, `token budget`, `anatomy` |
| `GOV-IDX-001` | [Governance Documentation Index](../governance/README.md) | [2. Authoritative Specifications](../governance/README.md#2-authoritative-specifications) | `governance`, `index`, `authority`, `standards` |
| `GOV-RES-001` | [REWiND Research Integrity Standard](../standards/RESEARCH_INTEGRITY.md) | [1. Principles of Integrity](../standards/RESEARCH_INTEGRITY.md#1-principles-of-scientific--historiographical-integrity)<br/>[2. Research Standard for Ingestion](../standards/RESEARCH_INTEGRITY.md#2-research-standard-for-ingestion) | `research integrity`, `historiography`, `non-fabrication`, `neutrality` |
| `GOV-XREF-001` | [Cross-Reference Standard](../governance/CROSS_REFERENCE_STANDARD.md) | [2. Section-Level Linking & Anchor Rules](../governance/CROSS_REFERENCE_STANDARD.md#2-section-level-linking-and-anchor-rules)<br/>[3. Typed Relationships](../governance/CROSS_REFERENCE_STANDARD.md#3-typed-relationships)<br/>[4. Mandatory Dependency Rules](../governance/CROSS_REFERENCE_STANDARD.md#4-mandatory-dependency-rules) | `cross-reference`, `anchors`, `slugification`, `backlinks`, `dag` |

### Ingestion

| ID | Specification | Primary Sections | Keywords |
| --- | --- | --- | --- |
| `ING-DED-001` | [Deduplication, Stub Resolution & Participant Capacity Standard](../standards/DEDUPLICATION_AND_STUB_RESOLUTION.md) | [1. Core Evidentiary Problem](../standards/DEDUPLICATION_AND_STUB_RESOLUTION.md#1-core-evidentiary-problem-why-simple-deduplication-fails)<br/>[2. The 4-Tier Non-Assuming Verification Classification](../standards/DEDUPLICATION_AND_STUB_RESOLUTION.md#2-the-4-tier-non-assuming-verification-classification)<br/>[3. Stub Completeness Scoring Heuristic](../standards/DEDUPLICATION_AND_STUB_RESOLUTION.md#3-stub-completeness-scoring-heuristic) | `deduplication`, `stub resolution`, `participant capacity`, `same-day events`, `association` |
| `ING-PUB-001` | [REWiND Policy: Autonomous Publication & Review Lanes](../policy/AUTOPUBLISH_POLICY.md) | [1. Core Rule: Never Publish Directly](../policy/AUTOPUBLISH_POLICY.md#1-core-rule-the-crawler--llm-never-publish-directly)<br/>[2. The Three Publication Lanes](../policy/AUTOPUBLISH_POLICY.md#2-the-three-publication-lanes)<br/>[3. Real-Time Tracking Embargo](../policy/AUTOPUBLISH_POLICY.md#3-real-time-tracking-embargo-for-living-figures) | `autopublish`, `publication lanes`, `ingestion`, `review queue`, `embargo` |

### Navigation

| ID | Specification | Primary Sections | Keywords |
| --- | --- | --- | --- |
| `NAV-GLOS-001` | [REWiND Canonical Glossary](GLOSSARY.md) | [1. Historical & Evidentiary Terms](GLOSSARY.md#1-historical--evidentiary-terms)<br/>[2. Documentation System Terms](GLOSSARY.md#2-documentation-system-terms) | `glossary`, `definitions`, `terminology`, `vocabulary` |
| `NAV-IDX-001` | [Documentation Navigation Index](README.md) | [2. Canonical Sources vs. Generated Indexes](README.md#2-canonical-sources-vs-generated-indexes)<br/>[3. CLI Utilities](README.md#3-cli-utilities) | `navigation`, `task router`, `backlinks`, `cli`, `indexes` |
| `NAV-RDM-001` | [REWiND Repository README](../../README.md) | [REWIND — Evidence Atlas](../../README.md#rewind--evidence-atlas) | `readme`, `overview`, `quickstart`, `features` |
| `NAV-ROOT-001` | [REWiND Documentation Index](../INDEX.md) | [1. Quick Retrieval Commands](../INDEX.md#1-quick-retrieval-commands)<br/>[2. Documentation Architecture Layers](../INDEX.md#2-documentation-architecture-layers) | `index`, `entry point`, `docs`, `cli` |

### Operations

| ID | Specification | Primary Sections | Keywords |
| --- | --- | --- | --- |
| `OPS-CNT-001` | [Contributing to REWiND](../CONTRIBUTING.md) | [1. Development Setup](../CONTRIBUTING.md#1-development-setup)<br/>[2. QA & Verification Commands](../CONTRIBUTING.md#2-quality-assurance--verification-commands)<br/>[3. Pull Request & Branch Isolation Rules](../CONTRIBUTING.md#3-pull-request-guidelines--branch-isolation-rules) | `contributing`, `pull request`, `branch isolation`, `lint`, `build` |
| `OPS-DEV-001` | [Getting Started with REWiND](../guides/getting-started.md) | [2. Quickstart](../guides/getting-started.md#2-quickstart)<br/>[3. Environment Variables](../guides/getting-started.md#3-environment-variables)<br/>[5. Pull Requests & Branch Isolation](../guides/getting-started.md#5-pull-requests--branch-isolation) | `getting started`, `quickstart`, `env`, `setup`, `supabase` |
| `OPS-IDE-001` | [IDE Extensions & MCP Server Setup Guide](../guides/ide-extensions-and-mcp-setup.md) | [1. Workspace IDE Configuration](../guides/ide-extensions-and-mcp-setup.md#1-workspace-ide-configuration)<br/>[2. MCP Server Configuration](../guides/ide-extensions-and-mcp-setup.md#2-mcp-server-configuration-read--write-admin--crawling)<br/>[3. Continuous Database Gap Auditing & Enrichment](../guides/ide-extensions-and-mcp-setup.md#3-continuous-database-gap-auditing--enrichment) | `ide`, `vscode`, `mcp`, `extensions`, `enrichment` |

### People

| ID | Specification | Primary Sections | Keywords |
| --- | --- | --- | --- |
| `PER-BIO-001` | [REWiND Biographical & Editorial Profile Standard](../standards/BIOGRAPHICAL_STANDARD.md) | [1. Editorial Principles](../standards/BIOGRAPHICAL_STANDARD.md#1-editorial-principles-for-biographical-text)<br/>[2. Structured Identity Standards](../standards/BIOGRAPHICAL_STANDARD.md#2-structured-demographic--identity-standards)<br/>[3. Categorization Taxonomy](../standards/BIOGRAPHICAL_STANDARD.md#3-controlled-categorization-taxonomy) | `biography`, `naming`, `royal`, `titles`, `citizenship` |
| `PER-ELG-001` | [REWiND Policy: Person Eligibility & Coverage Programmes](../policy/PERSON_ELIGIBILITY_POLICY.md) | [1. Configured Coverage Programmes](../policy/PERSON_ELIGIBILITY_POLICY.md#1-core-principle-configured-coverage-programmes)<br/>[2. Standard Coverage Programmes](../policy/PERSON_ELIGIBILITY_POLICY.md#2-standard-coverage-programmes)<br/>[3. Indexed Participant vs. REWiND Subject](../policy/PERSON_ELIGIBILITY_POLICY.md#3-indexed-participant-vs-rewind-subject) | `person eligibility`, `coverage programmes`, `subject`, `participant`, `living persons` |
| `PER-INC-001` | [REWiND People & Inclusion Standard](../standards/PEOPLE_AND_INCLUSION_STANDARD.md) | [2. Controlled Inclusion Criteria](../standards/PEOPLE_AND_INCLUSION_STANDARD.md#2-controlled-inclusion-criteria-checklist)<br/>[3. Why This Person Is Indexed](../standards/PEOPLE_AND_INCLUSION_STANDARD.md#3-public-transparency-why-this-person-is-indexed)<br/>[5. Sensitive Characteristics](../standards/PEOPLE_AND_INCLUSION_STANDARD.md#5-prohibition-on-casual-inference-of-sensitive-characteristics) | `people`, `inclusion`, `sensitive characteristics`, `transparency`, `biographical` |

### Planning

| ID | Specification | Primary Sections | Keywords |
| --- | --- | --- | --- |
| `PLN-BKL-001` | [REWiND Technical Backlog & Forensic Audit Register](../TECHNICAL_BACKLOG.md) | [1. Code Review Findings & Backlog Tasks](../TECHNICAL_BACKLOG.md#1-code-review-findings--backlog-tasks) | `backlog`, `audit`, `tasks`, `technical debt` |
| `PLN-DOC-001` | [Work Package DOC-01 — Governance and Document Authority](../planning/packages/DOC-01.md) | [2. Deliverables](../planning/packages/DOC-01.md#2-deliverables) | `doc-01`, `governance`, `work package` |
| `PLN-DOC-002` | [Work Package DOC-02 — Navigation and Task Routing](../planning/packages/DOC-02.md) | [2. Deliverables](../planning/packages/DOC-02.md#2-deliverables) | `doc-02`, `navigation`, `register`, `cli`, `work package` |
| `PLN-IDX-001` | [Planning and Task Continuation Index](../planning/README.md) | [2. Work Packages (DOC-01 through DOC-08)](../planning/README.md#2-work-packages-doc-01-through-doc-08) | `planning`, `work packages`, `task register`, `checkpoints`, `templates` |
| `PLN-RDM-001` | [REWiND Repository Organization & Growth Architecture](../architecture/REPO_GROWTH_AND_ROADMAP.md) | [1. Target Repository Structure](../architecture/REPO_GROWTH_AND_ROADMAP.md#1-target-repository-structure)<br/>[2. Growth Roadmap (Upcoming Epics)](../architecture/REPO_GROWTH_AND_ROADMAP.md#2-growth-roadmap-upcoming-epics) | `roadmap`, `epics`, `growth`, `audio`, `spacetime` |
| `PLN-REV-001` | [PR #44 Option A Review Coverage Register](../planning/reviews/PR44_REVIEW_COVERAGE_REGISTER.md) | [1. Systemic Recurring Defect Classes (DC-1–DC-10)](../planning/reviews/PR44_REVIEW_COVERAGE_REGISTER.md#1-systemic-recurring-defect-classes-dc-1dc-10)<br/>[2. P0/P1 Reconciliation Matrix Across Subsystems S1–S6](../planning/reviews/PR44_REVIEW_COVERAGE_REGISTER.md#2-p0p1-reconciliation-matrix-across-subsystems-s1s6)<br/>[3. Non-Production Rehearsal of Migration 20260904200000](../planning/reviews/PR44_REVIEW_COVERAGE_REGISTER.md#3-non-production-rehearsal-of-migration-20260904200000) | `pr44`, `review coverage register`, `audit`, `reconciliation`, `migration rehearsal` |
