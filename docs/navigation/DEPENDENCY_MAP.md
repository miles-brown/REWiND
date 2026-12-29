<!-- GENERATED FILE: Do not edit manually. Run `npm run docs:generate` to regenerate. -->

# Domain & Document Dependency Map

Visualizes mandatory `governed_by` and `depends_on` edges (enforced acyclic by `npm run docs:validate`).

## 1. Mandatory Dependency Graph

```mermaid
flowchart TD
    ARC_EV2_001["ARC-EV2-001"]
    ARC_GEO_001["ARC-GEO-001"]
    ARC_OVW_001["ARC-OVW-001"]
    ARC_SYS_001["ARC-SYS-001"]
    ARC_TAX_001["ARC-TAX-001"]
    CHR_STD_001["CHR-STD-001"]
    DB_SCH_001["DB-SCH-001"]
    DES_A11Y_001["DES-A11Y-001"]
    DES_KEY_001["DES-KEY-001"]
    DES_SYS_001["DES-SYS-001"]
    EVD_CLM_001["EVD-CLM-001"]
    EVD_COR_001["EVD-COR-001"]
    EVD_MTH_001["EVD-MTH-001"]
    EVD_POL_001["EVD-POL-001"]
    EVD_SRC_001["EVD-SRC-001"]
    EVD_STD_001["EVD-STD-001"]
    EVD_VER_001["EVD-VER-001"]
    EVT_INC_001["EVT-INC-001"]
    EVT_VEN_001["EVT-VEN-001"]
    GEO_LOC_001["GEO-LOC-001"]
    GOV_AGT_001["GOV-AGT-001"]
    GOV_AIR_001["GOV-AIR-001"]
    GOV_AUTH_001["GOV-AUTH-001"]
    GOV_CTX_001["GOV-CTX-001"]
    GOV_DOC_001["GOV-DOC-001"]
    GOV_IDX_001["GOV-IDX-001"]
    GOV_RES_001["GOV-RES-001"]
    GOV_XREF_001["GOV-XREF-001"]
    ING_DED_001["ING-DED-001"]
    ING_PUB_001["ING-PUB-001"]
    NAV_GLOS_001["NAV-GLOS-001"]
    NAV_IDX_001["NAV-IDX-001"]
    NAV_RDM_001["NAV-RDM-001"]
    NAV_ROOT_001["NAV-ROOT-001"]
    OPS_CNT_001["OPS-CNT-001"]
    OPS_DEV_001["OPS-DEV-001"]
    OPS_IDE_001["OPS-IDE-001"]
    PER_BIO_001["PER-BIO-001"]
    PER_ELG_001["PER-ELG-001"]
    PER_INC_001["PER-INC-001"]
    PLN_BKL_001["PLN-BKL-001"]
    PLN_DOC_001["PLN-DOC-001"]
    PLN_DOC_002["PLN-DOC-002"]
    PLN_IDX_001["PLN-IDX-001"]
    PLN_RDM_001["PLN-RDM-001"]
    PLN_REV_001["PLN-REV-001"]
    ARC_EV2_001 -->|governed_by| GOV_AGT_001
    ARC_EV2_001 -->|depends_on| DB_SCH_001
    ARC_GEO_001 -->|governed_by| GOV_AGT_001
    ARC_GEO_001 -->|depends_on| GEO_LOC_001
    ARC_OVW_001 -->|governed_by| GOV_AGT_001
    ARC_OVW_001 -->|depends_on| ARC_SYS_001
    ARC_SYS_001 -->|governed_by| GOV_AGT_001
    ARC_TAX_001 -->|governed_by| GOV_AGT_001
    CHR_STD_001 -->|governed_by| GOV_RES_001
    DB_SCH_001 -->|governed_by| GOV_AGT_001
    DES_A11Y_001 -->|governed_by| GOV_AGT_001
    DES_KEY_001 -->|governed_by| DES_A11Y_001
    DES_SYS_001 -->|governed_by| GOV_AGT_001
    EVD_CLM_001 -->|governed_by| GOV_RES_001
    EVD_CLM_001 -->|depends_on| EVD_STD_001
    EVD_COR_001 -->|governed_by| GOV_RES_001
    EVD_COR_001 -->|depends_on| EVD_STD_001
    EVD_COR_001 -->|depends_on| EVD_CLM_001
    EVD_MTH_001 -->|governed_by| GOV_RES_001
    EVD_MTH_001 -->|depends_on| EVD_STD_001
    EVD_MTH_001 -->|depends_on| EVD_SRC_001
    EVD_POL_001 -->|governed_by| GOV_RES_001
    EVD_POL_001 -->|depends_on| EVD_SRC_001
    EVD_SRC_001 -->|governed_by| GOV_RES_001
    EVD_STD_001 -->|governed_by| GOV_RES_001
    EVD_STD_001 -->|depends_on| EVD_SRC_001
    EVD_VER_001 -->|governed_by| GOV_RES_001
    EVD_VER_001 -->|depends_on| EVD_STD_001
    EVD_VER_001 -->|depends_on| EVD_CLM_001
    EVT_INC_001 -->|governed_by| GOV_RES_001
    EVT_INC_001 -->|depends_on| CHR_STD_001
    EVT_VEN_001 -->|governed_by| GOV_RES_001
    EVT_VEN_001 -->|depends_on| CHR_STD_001
    EVT_VEN_001 -->|depends_on| GEO_LOC_001
    GEO_LOC_001 -->|governed_by| GOV_RES_001
    GEO_LOC_001 -->|depends_on| CHR_STD_001
    GOV_AIR_001 -->|governed_by| GOV_AGT_001
    GOV_AIR_001 -->|governed_by| GOV_RES_001
    GOV_AIR_001 -->|depends_on| ING_PUB_001
    GOV_AUTH_001 -->|governed_by| GOV_AGT_001
    GOV_CTX_001 -->|governed_by| GOV_AUTH_001
    GOV_CTX_001 -->|depends_on| GOV_DOC_001
    GOV_CTX_001 -->|depends_on| GOV_XREF_001
    GOV_DOC_001 -->|governed_by| GOV_AUTH_001
    GOV_IDX_001 -->|governed_by| GOV_AGT_001
    GOV_RES_001 -->|governed_by| GOV_AGT_001
    GOV_XREF_001 -->|governed_by| GOV_AUTH_001
    GOV_XREF_001 -->|depends_on| GOV_DOC_001
    ING_DED_001 -->|governed_by| GOV_AGT_001
    ING_DED_001 -->|governed_by| ING_PUB_001
    ING_DED_001 -->|depends_on| EVT_VEN_001
    ING_DED_001 -->|depends_on| EVD_STD_001
    ING_PUB_001 -->|governed_by| GOV_RES_001
    ING_PUB_001 -->|depends_on| EVD_POL_001
    ING_PUB_001 -->|depends_on| EVD_VER_001
    NAV_GLOS_001 -->|governed_by| GOV_AUTH_001
    NAV_GLOS_001 -->|depends_on| GOV_DOC_001
    NAV_IDX_001 -->|governed_by| GOV_AUTH_001
    NAV_IDX_001 -->|depends_on| GOV_XREF_001
    NAV_IDX_001 -->|depends_on| GOV_CTX_001
    NAV_RDM_001 -->|governed_by| GOV_AGT_001
    NAV_ROOT_001 -->|governed_by| GOV_AUTH_001
    NAV_ROOT_001 -->|depends_on| GOV_CTX_001
    OPS_CNT_001 -->|governed_by| GOV_AGT_001
    OPS_DEV_001 -->|governed_by| GOV_AGT_001
    OPS_IDE_001 -->|governed_by| GOV_AGT_001
    PER_BIO_001 -->|governed_by| GOV_AGT_001
    PER_BIO_001 -->|governed_by| GOV_RES_001
    PER_BIO_001 -->|depends_on| PER_INC_001
    PER_ELG_001 -->|governed_by| GOV_RES_001
    PER_ELG_001 -->|depends_on| PER_INC_001
    PER_INC_001 -->|governed_by| GOV_RES_001
    PER_INC_001 -->|depends_on| EVD_STD_001
    PLN_BKL_001 -->|governed_by| GOV_CTX_001
    PLN_DOC_001 -->|governed_by| GOV_CTX_001
    PLN_DOC_001 -->|depends_on| GOV_AUTH_001
    PLN_DOC_001 -->|depends_on| GOV_DOC_001
    PLN_DOC_001 -->|depends_on| GOV_XREF_001
    PLN_DOC_002 -->|governed_by| GOV_CTX_001
    PLN_DOC_002 -->|depends_on| GOV_DOC_001
    PLN_DOC_002 -->|depends_on| GOV_XREF_001
    PLN_IDX_001 -->|governed_by| GOV_CTX_001
    PLN_RDM_001 -->|governed_by| GOV_AGT_001
    PLN_RDM_001 -->|depends_on| ARC_SYS_001
    PLN_REV_001 -->|governed_by| GOV_CTX_001
```

## 2. Document Dependency Table

| ID | Domain | Governed By | Depends On | Related To |
| --- | --- | --- | --- | --- |
| [ARC-EV2-001](../architecture/EVENT_MODEL_V2.md) | `architecture` | [GOV-AGT-001](../../AGENTS.md) | [DB-SCH-001](../DATA_SCHEMA.md) | [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md), [GEO-LOC-001](../standards/LOCATION_STANDARD.md) |
| [ARC-GEO-001](../architecture/GEOSPATIAL_AND_MAP_MODES.md) | `architecture` | [GOV-AGT-001](../../AGENTS.md) | [GEO-LOC-001](../standards/LOCATION_STANDARD.md) | [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md), [DES-A11Y-001](../ACCESSIBILITY.md) |
| [ARC-OVW-001](../architecture/system-overview.md) | `architecture` | [GOV-AGT-001](../../AGENTS.md) | [ARC-SYS-001](../ARCHITECTURE.md) | [PLN-RDM-001](../architecture/REPO_GROWTH_AND_ROADMAP.md) |
| [ARC-SYS-001](../ARCHITECTURE.md) | `architecture` | [GOV-AGT-001](../../AGENTS.md) | — | [ARC-OVW-001](../architecture/system-overview.md), [ARC-EV2-001](../architecture/EVENT_MODEL_V2.md), [ARC-GEO-001](../architecture/GEOSPATIAL_AND_MAP_MODES.md), [DB-SCH-001](../DATA_SCHEMA.md) |
| [ARC-TAX-001](../standards/TAXONOMY_AND_SYSTEM_FUNCTIONS.md) | `architecture` | [GOV-AGT-001](../../AGENTS.md) | — | [ARC-SYS-001](../ARCHITECTURE.md), [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md), [GEO-LOC-001](../standards/LOCATION_STANDARD.md), [CHR-STD-001](../standards/TEMPORAL_STANDARD.md) |
| [CHR-STD-001](../standards/TEMPORAL_STANDARD.md) | `chronology` | [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | — | [EVT-INC-001](../policy/EVENT_INCLUSION_POLICY.md), [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md), [GEO-LOC-001](../standards/LOCATION_STANDARD.md) |
| [DB-SCH-001](../DATA_SCHEMA.md) | `database` | [GOV-AGT-001](../../AGENTS.md) | — | [ARC-EV2-001](../architecture/EVENT_MODEL_V2.md), [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md), [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) |
| [DES-A11Y-001](../ACCESSIBILITY.md) | `design` | [GOV-AGT-001](../../AGENTS.md) | — | [DES-KEY-001](../guides/keyboard-shortcuts.md), [ARC-SYS-001](../ARCHITECTURE.md) |
| [DES-KEY-001](../guides/keyboard-shortcuts.md) | `design` | [DES-A11Y-001](../ACCESSIBILITY.md) | — | [ARC-SYS-001](../ARCHITECTURE.md) |
| [DES-SYS-001](../architecture/DESIGN_SYSTEM_AND_ALIGNMENT.md) | `design` | [GOV-AGT-001](../../AGENTS.md) | — | [DES-A11Y-001](../ACCESSIBILITY.md), [ARC-GEO-001](../architecture/GEOSPATIAL_AND_MAP_MODES.md) |
| [EVD-CLM-001](../standards/FACT_AND_CLAIM_STANDARD.md) | `evidence` | [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | [EVD-STD-001](../standards/EVIDENCE_STANDARD.md) | [EVD-VER-001](../standards/VERIFICATION_STANDARD.md), [EVD-COR-001](../standards/CORRECTIONS_AND_DISPUTES.md) |
| [EVD-COR-001](../standards/CORRECTIONS_AND_DISPUTES.md) | `evidence` | [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | [EVD-STD-001](../standards/EVIDENCE_STANDARD.md), [EVD-CLM-001](../standards/FACT_AND_CLAIM_STANDARD.md) | [EVD-VER-001](../standards/VERIFICATION_STANDARD.md), [EVD-MTH-001](../METHODOLOGY.md) |
| [EVD-MTH-001](../METHODOLOGY.md) | `evidence` | [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | [EVD-STD-001](../standards/EVIDENCE_STANDARD.md), [EVD-SRC-001](../standards/SOURCE_CLASSIFICATION.md) | [EVD-VER-001](../standards/VERIFICATION_STANDARD.md), [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md) |
| [EVD-POL-001](../policy/SOURCE_POLICY.md) | `evidence` | [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | [EVD-SRC-001](../standards/SOURCE_CLASSIFICATION.md) | [EVD-STD-001](../standards/EVIDENCE_STANDARD.md), [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) |
| [EVD-SRC-001](../standards/SOURCE_CLASSIFICATION.md) | `evidence` | [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | — | [EVD-POL-001](../policy/SOURCE_POLICY.md), [EVD-STD-001](../standards/EVIDENCE_STANDARD.md) |
| [EVD-STD-001](../standards/EVIDENCE_STANDARD.md) | `evidence` | [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | [EVD-SRC-001](../standards/SOURCE_CLASSIFICATION.md) | [EVD-CLM-001](../standards/FACT_AND_CLAIM_STANDARD.md), [EVD-VER-001](../standards/VERIFICATION_STANDARD.md), [EVD-COR-001](../standards/CORRECTIONS_AND_DISPUTES.md) |
| [EVD-VER-001](../standards/VERIFICATION_STANDARD.md) | `evidence` | [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | [EVD-STD-001](../standards/EVIDENCE_STANDARD.md), [EVD-CLM-001](../standards/FACT_AND_CLAIM_STANDARD.md) | [EVD-POL-001](../policy/SOURCE_POLICY.md), [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) |
| [EVT-INC-001](../policy/EVENT_INCLUSION_POLICY.md) | `events` | [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | [CHR-STD-001](../standards/TEMPORAL_STANDARD.md) | [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md), [ARC-EV2-001](../architecture/EVENT_MODEL_V2.md) |
| [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md) | `events` | [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | [CHR-STD-001](../standards/TEMPORAL_STANDARD.md), [GEO-LOC-001](../standards/LOCATION_STANDARD.md) | [EVT-INC-001](../policy/EVENT_INCLUSION_POLICY.md), [ARC-EV2-001](../architecture/EVENT_MODEL_V2.md), [ARC-GEO-001](../architecture/GEOSPATIAL_AND_MAP_MODES.md) |
| [GEO-LOC-001](../standards/LOCATION_STANDARD.md) | `geography` | [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | [CHR-STD-001](../standards/TEMPORAL_STANDARD.md) | [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md), [ARC-GEO-001](../architecture/GEOSPATIAL_AND_MAP_MODES.md), [ARC-EV2-001](../architecture/EVENT_MODEL_V2.md) |
| [GOV-AGT-001](../../AGENTS.md) | `governance` | — | — | [GOV-AUTH-001](../governance/DOCUMENT_AUTHORITY.md), [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md), [OPS-CNT-001](../CONTRIBUTING.md) |
| [GOV-AIR-001](../standards/AI_RESEARCH_POLICY.md) | `governance` | [GOV-AGT-001](../../AGENTS.md), [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) | [EVD-VER-001](../standards/VERIFICATION_STANDARD.md) |
| [GOV-AUTH-001](../governance/DOCUMENT_AUTHORITY.md) | `governance` | [GOV-AGT-001](../../AGENTS.md) | — | [GOV-DOC-001](../governance/DOCUMENTATION_STANDARD.md), [GOV-XREF-001](../governance/CROSS_REFERENCE_STANDARD.md), [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md) |
| [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md) | `governance` | [GOV-AUTH-001](../governance/DOCUMENT_AUTHORITY.md) | [GOV-DOC-001](../governance/DOCUMENTATION_STANDARD.md), [GOV-XREF-001](../governance/CROSS_REFERENCE_STANDARD.md) | [PLN-IDX-001](../planning/README.md), [NAV-IDX-001](README.md) |
| [GOV-DOC-001](../governance/DOCUMENTATION_STANDARD.md) | `governance` | [GOV-AUTH-001](../governance/DOCUMENT_AUTHORITY.md) | — | [GOV-XREF-001](../governance/CROSS_REFERENCE_STANDARD.md), [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md) |
| [GOV-IDX-001](../governance/README.md) | `governance` | [GOV-AGT-001](../../AGENTS.md) | — | [GOV-AUTH-001](../governance/DOCUMENT_AUTHORITY.md), [GOV-DOC-001](../governance/DOCUMENTATION_STANDARD.md), [GOV-XREF-001](../governance/CROSS_REFERENCE_STANDARD.md), [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md) |
| [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | `governance` | [GOV-AGT-001](../../AGENTS.md) | — | [GOV-AIR-001](../standards/AI_RESEARCH_POLICY.md), [EVD-STD-001](../standards/EVIDENCE_STANDARD.md) |
| [GOV-XREF-001](../governance/CROSS_REFERENCE_STANDARD.md) | `governance` | [GOV-AUTH-001](../governance/DOCUMENT_AUTHORITY.md) | [GOV-DOC-001](../governance/DOCUMENTATION_STANDARD.md) | [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md), [NAV-IDX-001](README.md) |
| [ING-DED-001](../standards/DEDUPLICATION_AND_STUB_RESOLUTION.md) | `ingestion` | [GOV-AGT-001](../../AGENTS.md), [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) | [EVT-VEN-001](../standards/EVENT_AND_VENUE_STANDARD.md), [EVD-STD-001](../standards/EVIDENCE_STANDARD.md) | [ARC-EV2-001](../architecture/EVENT_MODEL_V2.md), [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) |
| [ING-PUB-001](../policy/AUTOPUBLISH_POLICY.md) | `ingestion` | [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | [EVD-POL-001](../policy/SOURCE_POLICY.md), [EVD-VER-001](../standards/VERIFICATION_STANDARD.md) | [GOV-AIR-001](../standards/AI_RESEARCH_POLICY.md), [EVT-INC-001](../policy/EVENT_INCLUSION_POLICY.md) |
| [NAV-GLOS-001](GLOSSARY.md) | `navigation` | [GOV-AUTH-001](../governance/DOCUMENT_AUTHORITY.md) | [GOV-DOC-001](../governance/DOCUMENTATION_STANDARD.md) | [NAV-IDX-001](README.md), [EVD-STD-001](../standards/EVIDENCE_STANDARD.md), [EVT-INC-001](../policy/EVENT_INCLUSION_POLICY.md) |
| [NAV-IDX-001](README.md) | `navigation` | [GOV-AUTH-001](../governance/DOCUMENT_AUTHORITY.md) | [GOV-XREF-001](../governance/CROSS_REFERENCE_STANDARD.md), [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md) | [NAV-ROOT-001](../INDEX.md), [NAV-GLOS-001](GLOSSARY.md) |
| [NAV-RDM-001](../../README.md) | `navigation` | [GOV-AGT-001](../../AGENTS.md) | — | [NAV-ROOT-001](../INDEX.md), [OPS-DEV-001](../guides/getting-started.md) |
| [NAV-ROOT-001](../INDEX.md) | `navigation` | [GOV-AUTH-001](../governance/DOCUMENT_AUTHORITY.md) | [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md) | [NAV-IDX-001](README.md), [GOV-IDX-001](../governance/README.md) |
| [OPS-CNT-001](../CONTRIBUTING.md) | `operations` | [GOV-AGT-001](../../AGENTS.md) | — | [OPS-DEV-001](../guides/getting-started.md) |
| [OPS-DEV-001](../guides/getting-started.md) | `operations` | [GOV-AGT-001](../../AGENTS.md) | — | [OPS-CNT-001](../CONTRIBUTING.md), [NAV-RDM-001](../../README.md) |
| [OPS-IDE-001](../guides/ide-extensions-and-mcp-setup.md) | `operations` | [GOV-AGT-001](../../AGENTS.md) | — | [OPS-DEV-001](../guides/getting-started.md) |
| [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) | `people` | [GOV-AGT-001](../../AGENTS.md), [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | [PER-INC-001](../standards/PEOPLE_AND_INCLUSION_STANDARD.md) | [PER-ELG-001](../policy/PERSON_ELIGIBILITY_POLICY.md), [DB-SCH-001](../DATA_SCHEMA.md) |
| [PER-ELG-001](../policy/PERSON_ELIGIBILITY_POLICY.md) | `people` | [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | [PER-INC-001](../standards/PEOPLE_AND_INCLUSION_STANDARD.md) | [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) |
| [PER-INC-001](../standards/PEOPLE_AND_INCLUSION_STANDARD.md) | `people` | [GOV-RES-001](../standards/RESEARCH_INTEGRITY.md) | [EVD-STD-001](../standards/EVIDENCE_STANDARD.md) | [PER-ELG-001](../policy/PERSON_ELIGIBILITY_POLICY.md), [PER-BIO-001](../standards/BIOGRAPHICAL_STANDARD.md) |
| [PLN-BKL-001](../TECHNICAL_BACKLOG.md) | `planning` | [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md) | — | [PLN-IDX-001](../planning/README.md), [PLN-RDM-001](../architecture/REPO_GROWTH_AND_ROADMAP.md) |
| [PLN-DOC-001](../planning/packages/DOC-01.md) | `planning` | [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md) | [GOV-AUTH-001](../governance/DOCUMENT_AUTHORITY.md), [GOV-DOC-001](../governance/DOCUMENTATION_STANDARD.md), [GOV-XREF-001](../governance/CROSS_REFERENCE_STANDARD.md) | [PLN-IDX-001](../planning/README.md), [PLN-DOC-002](../planning/packages/DOC-02.md) |
| [PLN-DOC-002](../planning/packages/DOC-02.md) | `planning` | [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md) | [GOV-DOC-001](../governance/DOCUMENTATION_STANDARD.md), [GOV-XREF-001](../governance/CROSS_REFERENCE_STANDARD.md) | [PLN-IDX-001](../planning/README.md), [NAV-IDX-001](README.md) |
| [PLN-IDX-001](../planning/README.md) | `planning` | [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md) | — | [PLN-DOC-001](../planning/packages/DOC-01.md), [PLN-DOC-002](../planning/packages/DOC-02.md), [PLN-RDM-001](../architecture/REPO_GROWTH_AND_ROADMAP.md) |
| [PLN-RDM-001](../architecture/REPO_GROWTH_AND_ROADMAP.md) | `planning` | [GOV-AGT-001](../../AGENTS.md) | [ARC-SYS-001](../ARCHITECTURE.md) | [PLN-IDX-001](../planning/README.md), [PLN-BKL-001](../TECHNICAL_BACKLOG.md) |
| [PLN-REV-001](../planning/reviews/PR44_REVIEW_COVERAGE_REGISTER.md) | `planning` | [GOV-CTX-001](../governance/CONTEXT_MANAGEMENT.md) | — | [PLN-IDX-001](../planning/README.md), [GOV-AGT-001](../../AGENTS.md), [DB-SCH-001](../DATA_SCHEMA.md) |
