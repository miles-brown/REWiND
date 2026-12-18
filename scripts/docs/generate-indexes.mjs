#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import {
  REPO_ROOT,
  extractMarkdownLinks,
  isDirectCliExecution,
  loadRegister,
  relFromRoot,
  scanApiEndpoints,
  scanAppPages,
  scanSchemaTables,
  scanTestFiles,
  toPosix,
  walkMarkdownFiles,
} from "./lib.mjs";

const GENERATED_HEADER =
  "<!-- GENERATED FILE: Do not edit manually. Run `npm run docs:generate` to regenerate. -->";

function linkFromNav(targetRepoPath, anchor = null) {
  const rel = toPosix(path.posix.relative("docs/navigation", targetRepoPath));
  return anchor ? `${rel}#${anchor}` : rel;
}

function escapeCell(value) {
  return String(value ?? "").replace(/\|/g, "\\|").replace(/\n+/g, " ").trim();
}

function buildTaskRouter(register) {
  const lines = [
    GENERATED_HEADER,
    "",
    "# REWiND Agent Task Router",
    "",
    "Use this router (or `npm run docs:find -- \"<subject>\"`) to jump directly to the authoritative document and section anchor for a task.",
    "",
    "## 1. Domain & Subject Routes",
    "",
  ];

  const byDomain = new Map();
  for (const doc of register.documents) {
    if (!byDomain.has(doc.domain)) {
      byDomain.set(doc.domain, []);
    }
    byDomain.get(doc.domain).push(doc);
  }

  for (const domain of Array.from(byDomain.keys()).sort()) {
    lines.push(`### ${domain.charAt(0).toUpperCase() + domain.slice(1)}`);
    lines.push("");
    lines.push("| ID | Specification | Primary Sections | Keywords |");
    lines.push("| --- | --- | --- | --- |");

    const docs = byDomain.get(domain).sort((a, b) => a.id.localeCompare(b.id));
    for (const doc of docs) {
      const docLink = `[${escapeCell(doc.title)}](${linkFromNav(doc.path)})`;
      const secLinks = (doc.sections || [])
        .slice(0, 3)
        .map((s) => `[${escapeCell(s.title)}](${linkFromNav(doc.path, s.anchor)})`)
        .join("<br/>");
      const keywords = (doc.keywords || []).slice(0, 5).map((k) => `\`${k}\``).join(", ");
      lines.push(`| \`${doc.id}\` | ${docLink} | ${secLinks || "—"} | ${keywords || "—"} |`);
    }
    lines.push("");
  }

  return lines.join("\n").trimEnd() + "\n";
}

function buildBacklinksIndex(register) {
  const docById = new Map(register.documents.map((d) => [d.id, d]));
  const docByPath = new Map(register.documents.map((d) => [d.path, d]));
  const incoming = new Map(register.documents.map((d) => [d.id, new Map()]));

  const addIncoming = (targetId, sourceId, kind) => {
    if (!incoming.has(targetId) || targetId === sourceId) return;
    const map = incoming.get(targetId);
    if (!map.has(sourceId)) {
      map.set(sourceId, new Set());
    }
    map.get(sourceId).add(kind);
  };

  // 1. Typed register relationships
  for (const doc of register.documents) {
    for (const field of ["governed_by", "depends_on", "related_to", "supersedes", "further_reading"]) {
      for (const targetId of doc[field] || []) {
        addIncoming(targetId, doc.id, field);
      }
    }
  }

  // 2. Actual markdown relative links between registered docs
  for (const absPath of walkMarkdownFiles(REPO_ROOT)) {
    const srcRel = relFromRoot(absPath);
    const srcDoc = docByPath.get(srcRel);
    if (!srcDoc) continue;
    const srcDir = path.dirname(absPath);
    const content = fs.readFileSync(absPath, "utf-8");

    for (const link of extractMarkdownLinks(content)) {
      if (
        !link.target ||
        link.target.startsWith("#") ||
        link.target.startsWith("http://") ||
        link.target.startsWith("https://") ||
        link.target.startsWith("mailto:") ||
        link.target.startsWith("tel:")
      ) {
        continue;
      }
      const clean = link.target.split("#")[0].split("?")[0];
      if (!clean) continue;
      const resolved = clean.startsWith("/")
        ? path.join(REPO_ROOT, clean)
        : path.resolve(srcDir, clean);
      const targetRel = relFromRoot(resolved);
      const targetDoc = docByPath.get(targetRel);
      if (targetDoc) {
        addIncoming(targetDoc.id, srcDoc.id, "markdown_link");
      }
    }
  }

  const lines = [
    GENERATED_HEADER,
    "",
    "# Automated Backlinks Index (`referenced_by`)",
    "",
    "Incoming references compiled automatically from `DOCUMENT_REGISTER.json` relationships and Markdown cross-links.",
    "",
    "| Document ID | Specification | Referenced By (`referenced_by`) |",
    "| --- | --- | --- |",
  ];

  for (const doc of [...register.documents].sort((a, b) => a.id.localeCompare(b.id))) {
    const refs = incoming.get(doc.id);
    const refList = [];
    for (const sourceId of Array.from(refs.keys()).sort()) {
      const src = docById.get(sourceId);
      const kinds = Array.from(refs.get(sourceId)).sort().join(", ");
      refList.push(`[${sourceId}](${linkFromNav(src.path)}) (${kinds})`);
    }
    lines.push(
      `| \`${doc.id}\` | [${escapeCell(doc.title)}](${linkFromNav(doc.path)}) | ${refList.join("<br/>") || "—"} |`
    );
  }

  return lines.join("\n").trimEnd() + "\n";
}

function buildSourceCodeIndex(register) {
  const codeMap = new Map();
  for (const doc of register.documents) {
    for (const codePath of doc.implemented_by || []) {
      if (!codeMap.has(codePath)) {
        codeMap.set(codePath, []);
      }
      codeMap.get(codePath).push(doc);
    }
  }

  const lines = [
    GENERATED_HEADER,
    "",
    "# Source Code Index",
    "",
    "Maps repository source files, schemas, and scripts to their governing REWiND specifications and verification suites.",
    "",
    "| Source Path | Governing Specifications | Verification Tests |",
    "| --- | --- | --- |",
  ];

  for (const codePath of Array.from(codeMap.keys()).sort()) {
    const docs = codeMap.get(codePath).sort((a, b) => a.id.localeCompare(b.id));
    const docCell = docs
      .map((d) => `[${d.id}](${linkFromNav(d.path)})`)
      .join(", ");
    const tests = Array.from(new Set(docs.flatMap((d) => d.verified_by || []))).sort();
    const testCell = tests.map((t) => `\`${t}\``).join(", ") || "—";
    lines.push(`| \`${codePath}\` | ${docCell} | ${testCell} |`);
  }

  return lines.join("\n").trimEnd() + "\n";
}

function buildDatabaseTableIndex(register) {
  const tables = scanSchemaTables();
  const docsByTable = new Map();
  for (const doc of register.documents) {
    for (const tbl of doc.tables || []) {
      if (!docsByTable.has(tbl)) {
        docsByTable.set(tbl, []);
      }
      docsByTable.get(tbl).push(doc);
    }
  }

  const lines = [
    GENERATED_HEADER,
    "",
    "# Database Table Index",
    "",
    `Inventories all **${tables.length}** PostgreSQL tables defined across \`db/schema.ts\` and \`db/schema-v2.ts\`, their migration history, and their governing specifications.`,
    "",
    "| Table | Drizzle Schema(s) | Migrations | Governing Specifications |",
    "| --- | --- | --- | --- |",
  ];

  for (const tbl of tables) {
    const docs = (docsByTable.get(tbl.name) || []).sort((a, b) => a.id.localeCompare(b.id));
    const schemaCell = tbl.schemas.map((s) => `\`${s}\``).join(", ");
    const migCell =
      tbl.migrations.length > 0
        ? `${tbl.migrations.length} file(s) (latest: \`${path.basename(tbl.migrations[tbl.migrations.length - 1])}\`)`
        : "—";
    const docCell =
      docs.map((d) => `[${d.id}](${linkFromNav(d.path)})`).join(", ") || "**UNMAPPED**";
    lines.push(`| \`${tbl.name}\` | ${schemaCell} | ${migCell} | ${docCell} |`);
  }

  return lines.join("\n").trimEnd() + "\n";
}

function buildApiEndpointIndex(register) {
  const endpoints = scanApiEndpoints();
  const pages = scanAppPages();
  const docsByRoute = new Map();
  for (const doc of register.documents) {
    for (const r of doc.routes || []) {
      if (!docsByRoute.has(r)) {
        docsByRoute.set(r, []);
      }
      docsByRoute.get(r).push(doc);
    }
  }

  const lines = [
    GENERATED_HEADER,
    "",
    "# API Endpoint & Application Route Index",
    "",
    "## 1. API Route Handlers (`app/api/`)",
    "",
    "| HTTP Path | Methods | Route File | Governing Specifications |",
    "| --- | --- | --- | --- |",
  ];

  for (const ep of endpoints) {
    const docs = (docsByRoute.get(ep.file) || []).sort((a, b) => a.id.localeCompare(b.id));
    const docCell = docs.map((d) => `[${d.id}](${linkFromNav(d.path)})`).join(", ") || "—";
    lines.push(
      `| \`${ep.urlPath}\` | ${ep.methods.map((m) => `\`${m}\``).join(", ") || "—"} | \`${ep.file}\` | ${docCell} |`
    );
  }

  lines.push("");
  lines.push("## 2. Application Pages (`app/**/page.tsx`)");
  lines.push("");
  lines.push("| Route | Page Component | Governing Specifications |");
  lines.push("| --- | --- | --- |");

  for (const pg of pages) {
    const docs = (docsByRoute.get(pg.file) || []).sort((a, b) => a.id.localeCompare(b.id));
    const docCell = docs.map((d) => `[${d.id}](${linkFromNav(d.path)})`).join(", ") || "—";
    lines.push(`| \`${pg.urlPath}\` | \`${pg.file}\` | ${docCell} |`);
  }

  return lines.join("\n").trimEnd() + "\n";
}

function buildTestCoverageIndex(register) {
  const testFiles = scanTestFiles();
  const docsByTest = new Map(testFiles.map((t) => [t, []]));
  const reqsByTest = new Map(testFiles.map((t) => [t, []]));

  for (const doc of register.documents) {
    for (const t of doc.verified_by || []) {
      if (!docsByTest.has(t)) docsByTest.set(t, []);
      docsByTest.get(t).push(doc);
    }
    for (const req of doc.requirements || []) {
      const reqTests = req.verified_by?.length ? req.verified_by : doc.verified_by || [];
      for (const t of reqTests) {
        if (!reqsByTest.has(t)) reqsByTest.set(t, []);
        reqsByTest.get(t).push(`${req.id} (${doc.id})`);
      }
    }
  }

  const lines = [
    GENERATED_HEADER,
    "",
    "# Test Coverage Index",
    "",
    `Maps all **${testFiles.length}** Node.js verification suites under \`tests/\` to documented specifications and requirements.`,
    "",
    "| Test Suite | Governing Specifications | Verified Requirement IDs |",
    "| --- | --- | --- |",
  ];

  for (const testFile of Array.from(docsByTest.keys()).sort()) {
    const docs = docsByTest.get(testFile).sort((a, b) => a.id.localeCompare(b.id));
    const reqs = Array.from(new Set(reqsByTest.get(testFile) || [])).sort();
    const docCell = docs.map((d) => `[${d.id}](${linkFromNav(d.path)})`).join(", ") || "—";
    lines.push(
      `| \`${testFile}\` | ${docCell} | ${reqs.map((r) => `\`${r}\``).join(", ") || "—"} |`
    );
  }

  return lines.join("\n").trimEnd() + "\n";
}

function buildRequirementsIndex(register) {
  const rows = [];
  for (const doc of register.documents) {
    for (const req of doc.requirements || []) {
      rows.push({
        reqId: req.id,
        title: req.title,
        docId: doc.id,
        docPath: doc.path,
        anchor: req.anchor,
        verifiedBy: req.verified_by?.length ? req.verified_by : doc.verified_by || [],
      });
    }
  }
  rows.sort((a, b) => a.reqId.localeCompare(b.reqId));

  const lines = [
    GENERATED_HEADER,
    "",
    "# Requirements Index",
    "",
    "Normative Requirement IDs registered in `DOCUMENT_REGISTER.json`, linked directly to their governing section anchors and tests.",
    "",
    "| Requirement ID | Requirement | Specification Section | Verification Tests |",
    "| --- | --- | --- | --- |",
  ];

  for (const row of rows) {
    const specLink = `[${row.docId}#${row.anchor}](${linkFromNav(row.docPath, row.anchor)})`;
    const testsCell = row.verifiedBy.map((t) => `\`${t}\``).join(", ") || "—";
    lines.push(`| \`${row.reqId}\` | ${escapeCell(row.title)} | ${specLink} | ${testsCell} |`);
  }

  return lines.join("\n").trimEnd() + "\n";
}

function buildDependencyMap(register) {
  const docById = new Map(register.documents.map((d) => [d.id, d]));
  const lines = [
    GENERATED_HEADER,
    "",
    "# Domain & Document Dependency Map",
    "",
    "Visualizes mandatory `governed_by` and `depends_on` edges (enforced acyclic by `npm run docs:validate`).",
    "",
    "## 1. Mandatory Dependency Graph",
    "",
    "```mermaid",
    "flowchart TD",
  ];

  const sortedDocs = [...register.documents].sort((a, b) => a.id.localeCompare(b.id));
  for (const doc of sortedDocs) {
    const nodeId = doc.id.replace(/[^A-Za-z0-9_]/g, "_");
    lines.push(`    ${nodeId}["${doc.id}"]`);
  }
  for (const doc of sortedDocs) {
    const fromId = doc.id.replace(/[^A-Za-z0-9_]/g, "_");
    for (const parent of doc.governed_by || []) {
      const toId = parent.replace(/[^A-Za-z0-9_]/g, "_");
      lines.push(`    ${fromId} -->|governed_by| ${toId}`);
    }
    for (const dep of doc.depends_on || []) {
      const toId = dep.replace(/[^A-Za-z0-9_]/g, "_");
      lines.push(`    ${fromId} -->|depends_on| ${toId}`);
    }
  }

  lines.push("```");
  lines.push("");
  lines.push("## 2. Document Dependency Table");
  lines.push("");
  lines.push("| ID | Domain | Governed By | Depends On | Related To |");
  lines.push("| --- | --- | --- | --- | --- |");

  const formatIds = (ids) =>
    (ids || [])
      .map((id) => {
        const target = docById.get(id);
        return target ? `[${id}](${linkFromNav(target.path)})` : `\`${id}\``;
      })
      .join(", ") || "—";

  for (const doc of sortedDocs) {
    lines.push(
      `| [${doc.id}](${linkFromNav(doc.path)}) | \`${doc.domain}\` | ${formatIds(doc.governed_by)} | ${formatIds(doc.depends_on)} | ${formatIds(doc.related_to)} |`
    );
  }

  return lines.join("\n").trimEnd() + "\n";
}

export function buildGeneratedIndexes(register = loadRegister()) {
  return {
    "docs/navigation/TASK_ROUTER.md": buildTaskRouter(register),
    "docs/navigation/BACKLINKS_INDEX.md": buildBacklinksIndex(register),
    "docs/navigation/SOURCE_CODE_INDEX.md": buildSourceCodeIndex(register),
    "docs/navigation/DATABASE_TABLE_INDEX.md": buildDatabaseTableIndex(register),
    "docs/navigation/API_ENDPOINT_INDEX.md": buildApiEndpointIndex(register),
    "docs/navigation/TEST_COVERAGE_INDEX.md": buildTestCoverageIndex(register),
    "docs/navigation/REQUIREMENTS_INDEX.md": buildRequirementsIndex(register),
    "docs/navigation/DEPENDENCY_MAP.md": buildDependencyMap(register),
  };
}

export function syncGeneratedIndexes({ checkOnly = false } = {}) {
  const generated = buildGeneratedIndexes();
  const stale = [];
  const written = [];

  for (const [relPath, content] of Object.entries(generated)) {
    const absPath = path.join(REPO_ROOT, relPath);
    const existing = fs.existsSync(absPath) ? fs.readFileSync(absPath, "utf-8") : null;
    if (existing !== content) {
      if (checkOnly) {
        stale.push(relPath);
      } else {
        fs.mkdirSync(path.dirname(absPath), { recursive: true });
        fs.writeFileSync(absPath, content, "utf-8");
        written.push(relPath);
      }
    }
  }

  return { stale, written, total: Object.keys(generated).length };
}

function main() {
  const checkOnly = process.argv.includes("--check");
  const { stale, written, total } = syncGeneratedIndexes({ checkOnly });

  if (checkOnly) {
    if (stale.length > 0) {
      console.error(`Stale generated documentation indexes (${stale.length}):`);
      for (const s of stale) {
        console.error(`  - ${s}`);
      }
      console.error("Run `npm run docs:generate` to update them.");
      process.exit(1);
    }
    console.log(`All ${total} generated navigation indexes are up to date.`);
    return;
  }

  console.log(`Generated navigation indexes (${total} total, ${written.length} updated):`);
  for (const w of written) {
    console.log(`  - ${w}`);
  }
}

if (isDirectCliExecution(import.meta.url)) {
  main();
}
