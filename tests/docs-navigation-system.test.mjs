import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { searchRegister } from "../scripts/docs/find.mjs";
import {
  extractHeadings,
  extractMarkdownLinks,
  extractSection,
} from "../scripts/docs/lib.mjs";
import { readDocOrSection } from "../scripts/docs/read-section.mjs";
import {
  resolveCode,
  resolveTable,
  resolveTests,
} from "../scripts/docs/resolve-reference.mjs";
import {
  detectDependencyCycles,
  resolveRegisteredRepoPath,
  validateDocumentation,
} from "../scripts/docs/validate-docs.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

test("validateDocumentation passes with zero errors on live repository", () => {
  const result = validateDocumentation({ checkGenerated: true });
  assert.deepEqual(
    result.errors,
    [],
    `Expected zero validation errors, got:\n${result.errors.join("\n")}`
  );
  assert.ok(result.documentCount >= 40, "All core and governance docs must be registered");
  assert.equal(result.tableCount, 39, "All 39 Drizzle schema tables must be discovered and mapped");
  assert.ok(result.requirementCount >= 11, "Registered Requirement IDs must be verified");
});

test("extractSection extracts nested subheadings and stops at equal/higher headings", () => {
  const sample = [
    "# Doc Title",
    "",
    "## 1. First",
    "Intro text",
    "### 1.1 Nested",
    "Nested details",
    "## 2. Second",
    "Second section text",
  ].join("\n");

  const first = extractSection(sample, "1-first");
  assert.ok(first, "Must find #1-first");
  assert.ok(first.content.includes("Intro text"));
  assert.ok(first.content.includes("### 1.1 Nested"));
  assert.ok(first.content.includes("Nested details"));
  assert.ok(!first.content.includes("## 2. Second"));
  assert.ok(!first.content.includes("Second section text"));

  const missing = extractSection(sample, "nonexistent-anchor");
  assert.equal(missing, null, "Must return null for nonexistent anchor");
});

test("searchRegister finds relevant specs for temporal, table, resumption, and ID queries", () => {
  const temporal = searchRegister("temporal");
  assert.equal(temporal[0].id, "CHR-STD-001");

  const tableHits = searchRegister("event_person_locations");
  assert.ok(
    tableHits.some((m) => m.id === "ARC-EV2-001" || m.id === "GEO-LOC-001"),
    "Table query must surface owning architecture/geography specs"
  );

  const resumptionHits = searchRegister("task resumption");
  assert.ok(
    resumptionHits.some((m) => m.id === "GOV-CTX-001" && m.matchedAnchor === "3-task-resumption")
  );

  const idHits = searchRegister("GOV-AUTH-001");
  assert.equal(idHits[0].id, "GOV-AUTH-001");
});

test("readDocOrSection resolves GOV-CTX-001#task-resumption and rejects invalid anchors", () => {
  const section = readDocOrSection("GOV-CTX-001#3-task-resumption");
  assert.equal(section.mode, "section");
  assert.equal(section.path, "docs/governance/CONTEXT_MANAGEMENT.md");
  assert.ok(section.content.includes("TASK_REGISTER.json"));
  assert.ok(!section.content.includes("## 4. Mandatory Requirements"));

  const outline = readDocOrSection("GOV-AUTH-001");
  assert.equal(outline.mode, "outline");
  assert.ok(outline.headings.some((h) => h.anchor === "2-authority-tiers"));

  assert.throws(
    () => readDocOrSection("GOV-CTX-001#missing-anchor"),
    /not found/i
  );
  assert.throws(() => readDocOrSection("NONEXISTENT-999"), /not found/i);
});

test("resolve-reference maps tables, source code paths, and requirement IDs", () => {
  const tbl = resolveTable("event_person_locations");
  assert.equal(tbl.existsInSchema, true);
  assert.ok(tbl.schemas.includes("db/schema.ts"));
  assert.ok(tbl.governingDocs.some((d) => d.id === "ARC-EV2-001"));

  const code = resolveCode("lib/rewind/places.ts");
  assert.ok(code.governingDocs.some((d) => d.id === "GEO-LOC-001"));
  assert.ok(code.governingDocs.some((d) => d.id === "EVT-VEN-001"));

  const req = resolveTests("GOV-AUTH-001-R01");
  assert.ok(req);
  assert.equal(req.kind, "requirement");
  assert.equal(req.document.id, "GOV-AUTH-001");
  assert.ok(req.verified_by.includes("tests/docs-navigation-system.test.mjs"));
});

test("detectDependencyCycles rejects synthetic cyclic governed_by/depends_on graphs", () => {
  const cyclic = [
    { id: "A-001", governed_by: [], depends_on: ["B-001"] },
    { id: "B-001", governed_by: ["C-001"], depends_on: [] },
    { id: "C-001", governed_by: [], depends_on: ["A-001"] },
  ];
  const cycles = detectDependencyCycles(cyclic);
  assert.ok(cycles.length >= 1, "Must detect cycle A-001 -> B-001 -> C-001 -> A-001");
});

test("CLI entrypoints execute cleanly with expected JSON and exit codes", () => {
  const findOut = execFileSync(
    process.execPath,
    [path.join(root, "scripts/docs/find.mjs"), "historical location", "--json"],
    { cwd: root, encoding: "utf-8" }
  );
  const parsedFind = JSON.parse(findOut);
  assert.ok(parsedFind.count > 0);

  const readOut = execFileSync(
    process.execPath,
    [path.join(root, "scripts/docs/read-section.mjs"), "GOV-CTX-001#3-task-resumption", "--json"],
    { cwd: root, encoding: "utf-8" }
  );
  const parsedRead = JSON.parse(readOut);
  assert.equal(parsedRead.id, "GOV-CTX-001");
  assert.equal(parsedRead.anchor, "3-task-resumption");

  assert.throws(() => {
    execFileSync(
      process.execPath,
      [path.join(root, "scripts/docs/read-section.mjs"), "GOV-CTX-001#does-not-exist"],
      { cwd: root, stdio: "pipe" }
    );
  });
});

test("extractHeadings preserves inline code underscores and reserves duplicate anchor suffixes", () => {
  const md = [
    "## 5.2 Interior Sub-Venues & Compartments (`venue_areas`)",
    "## Foo",
    "## Foo",
    "## Foo-1",
  ].join("\n");

  const headings = extractHeadings(md);
  assert.deepEqual(
    headings.map((h) => h.anchor),
    [
      "52-interior-sub-venues--compartments-venue_areas",
      "foo",
      "foo-1",
      "foo-1-1",
    ]
  );
});

test("fence scanners keep nested 3-backtick examples inside 4-backtick fences ignored", () => {
  const md = [
    "# Real Heading",
    "",
    "````markdown",
    "## Example Heading Inside Outer Fence",
    "```markdown",
    "[Example Link](nonexistent.md)",
    "```",
    "## Still Inside Outer Fence",
    "[Still Inside](also-nonexistent.md)",
    "````",
    "",
    "## Real Second Heading",
    "[Valid](docs/INDEX.md)",
  ].join("\n");

  const headings = extractHeadings(md);
  assert.deepEqual(
    headings.map((h) => h.anchor),
    ["real-heading", "real-second-heading"]
  );

  const links = extractMarkdownLinks(md);
  assert.deepEqual(
    links.map((l) => l.target),
    ["docs/INDEX.md"]
  );
});

test("resolveRegisteredRepoPath enforces repository boundary on registered paths", () => {
  const valid = resolveRegisteredRepoPath("docs/INDEX.md");
  assert.equal(valid.ok, true);

  assert.equal(resolveRegisteredRepoPath("../outside.md").ok, false);
  assert.equal(resolveRegisteredRepoPath("docs/../../outside.md").ok, false);
  assert.equal(resolveRegisteredRepoPath("/etc/passwd").ok, false);
  assert.equal(resolveRegisteredRepoPath("").ok, false);
});
