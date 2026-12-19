---
id: NAV-GLOS-001
title: REWiND Canonical Glossary
domain: navigation
authority: canonical
status: accepted
implementation_status: not_applicable
scope: Canonical definitions of core REWiND historical, evidentiary, geospatial, and documentation terminology
reviewed_at: 2026-12-17
governed_by:
  - GOV-AUTH-001
depends_on:
  - GOV-DOC-001
---

# REWiND Canonical Glossary (`NAV-GLOS-001`)

## 1. Historical & Evidentiary Terms

| Term | Canonical Definition | Authoritative Specification |
| --- | --- | --- |
| **Event** | A discrete, verifiable historical occurrence anchored in time and space (or remote participation) with documented participants and primary/secondary sources. | [Event Inclusion Policy — Definition](../policy/EVENT_INCLUSION_POLICY.md#1-definition-of-a-rewind-event) |
| **Sub-Event** | A granular child occurrence nested beneath a parent summit, trip, hearing, or conference via `parent_event_id` or `event_series_id`. | [Event Inclusion Policy — Granularity](../policy/EVENT_INCLUSION_POLICY.md#2-event-granularity--parentchild-hierarchy) |
| **Source** | A documentary, broadcast, archival, or scholarly record cited as provenance (`sources` table) and classified by independence and reliability tier. | [Source Classification — High-Level Taxonomy](../standards/SOURCE_CLASSIFICATION.md#1-high-level-taxonomy) |
| **Evidence** | A specific passage, transcript excerpt, video segment, or artifact extracted from a Source that supports or contradicts a Claim. | [Evidence Standard — Core Distinction](../standards/EVIDENCE_STANDARD.md#1-core-distinction-source-vs-evidence-vs-claim) |
| **Claim** | An atomic factual assertion derived from Evidence with an explicit epistemic classification, status, and evidentiary confidence (defaulting to `"limited"`). | [Fact & Claim Standard — Claim-Level Decomposition](../standards/FACT_AND_CLAIM_STANDARD.md#1-claim-level-decomposition) |
| **Official Office / Role** | A formal constitutional, diplomatic, royal, legislative, judicial, or institutional office held by a person (`person_roles`), kept separate from personal names. | [Biographical Standard — Identity Hierarchy](../standards/BIOGRAPHICAL_STANDARD.md#21-identity-hierarchy--universal-royal-naming-rule) |
| **Participation Capacity** | The specific role a person played at a particular Event (e.g., `interviewee`, `host`, `moderator`, `attendee`), distinct from their Official Office. | [Methodology — Role & Capacity Separation](../METHODOLOGY.md#6-participant-role--capacity-separation-standard) |
| **Venue / Sub-Venue** | A physical building, complex, or room (`venues`, `venue_areas`) anchored within a hierarchical place gazetteer (`places`, `addresses`). | [Event & Venue Standard — Geospatial Hierarchy](../standards/EVENT_AND_VENUE_STANDARD.md#2-geospatial--venue-hierarchy) |
| **Mobile Venue** | A moving vessel, aircraft, or vehicle (`is_mobile` / vessel metadata) whose location resolves to documented route coordinates or departure/arrival corridors. | [Location Standard — Mobile Vessels](../standards/LOCATION_STANDARD.md#5-mobile-vessels--dynamic-geocoding-architecture) |
| **Remote Attendance** | Participation via broadcast, telephone, or video link where the participant's documented physical location differs from the primary Event venue. | [Event & Venue Standard — Presence Mode](../standards/EVENT_AND_VENUE_STANDARD.md#32-presence-mode--confidence) |
| **Publication Lane** | The ingestion review routing outcome (`Lane 1: Auto-Publish`, `Lane 2: Provisional`, `Lane 3: Human Review`) gating candidate records before public visibility. | [Autopublish Policy — Publication Lanes](../policy/AUTOPUBLISH_POLICY.md#2-the-three-publication-lanes) |

## 2. Documentation System Terms

| Term | Canonical Definition | Authoritative Specification |
| --- | --- | --- |
| **Document Authority** | Classification (`canonical`, `reference`, `generated`, `superseded`) determining precedence and editability. | [Document Authority — Authority Tiers](../governance/DOCUMENT_AUTHORITY.md#2-authority-tiers) |
| **Document ID** | Permanent, path-independent specification identifier matching `^[A-Z]{2,5}-[A-Z0-9]{2,6}-\d{3}$`. | [Documentation Standard — Document IDs](../governance/DOCUMENTATION_STANDARD.md#document-ids) |
| **Requirement ID** | Normative rule identifier scoped under a Document ID (`<DOC-ID>-R<NN>`). | [Documentation Standard — Requirement IDs](../governance/DOCUMENTATION_STANDARD.md#requirement-ids) |
| **Backlinks Index** | Auto-generated reverse-reference map (`referenced_by`) compiled from register dependencies and Markdown links. | [Cross-Reference Standard — Automated Backlinks](../governance/CROSS_REFERENCE_STANDARD.md#gov-xref-001-r03--automated-backlinks) |
