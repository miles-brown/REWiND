#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { syncGeneratedIndexes } from "./generate-indexes.mjs";
import {
  REPO_ROOT,
  estimateTokens,
  extractHeadings,
  extractMarkdownLinks,
  isDirectCliExecution,
  loadRegister,
  parseFrontmatter,
  relFromRoot,
  resolveInsideRepo,
  scanSchemaTables,
  walkMarkdownFiles,
} from "./lib.mjs";

export function resolveRegisteredRepoPath(rawPath) {
  if (typeof rawPath !== "string" || !rawPath.trim()) {
    return { ok: false, error: "Path must be a non-empty string" };
  }
  if (rawPath.startsWith("/") || rawPath.includes("\\")) {
    return { ok: false, error: `Registered path must be relative to repository root: "${rawPath}"` };
  }
  try {
    const absPath = resolveInsideRepo(rawPath);
    return { ok: true, absPath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

const DOC_ID_REGEX = /^[A-Z]{2,5}-[A-Z0-9]{2,6}-\d{3}$/;
const REQ_ID_REGEX = /^[A-Z]{2,5}-[A-Z0-9]{2,6}-\d{3}-R\d{2}$/;
const VALID_AUTHORITIES = new Set(["canonical", "reference", "generated", "superseded"]);
const VALID_STATUSES = new Set(["proposed", "accepted", "superseded"]);
const VALID_IMPL_STATUSES = new Set([
  "not_started",
  "in_progress",
  "partial",
  "verified",
  "not_applicable",
]);

export function detectDependencyCycles(documents) {
  const byId = new Map(documents.map((d) => [d.id, d]));
  const state = new Map(); // 0/undefined = unvisited, 1 = visiting, 2 = done
  const cycles = [];

  function dfs(id, trail) {
    state.set(id, 1);
    const doc = byId.get(id);
    if (doc) {
      const deps = [...(doc.governed_by || []), ...(doc.depends_on || [])];
      for (const depId of deps) {
        if (!byId.has(depId)) continue;
        const depState = state.get(depId);
        if (depState === 1) {
          const idx = trail.indexOf(depId);
          cycles.push([...trail.slice(idx), depId]);
        } else if (!depState) {
          dfs(depId, [...trail, depId]);
        }
      }
    }
    state.set(id, 2);
  }

  for (const doc of documents) {
    if (!state.get(doc.id)) {
      dfs(doc.id, [doc.id]);
    }
  }

  return cycles;
}

export function validateDocumentation({ checkGenerated = true } = {}) {
  const errors = [];
  const warnings = [];
  const sizeReport = [];

  let register;
  try {
    register = loadRegister();
  } catch (err) {
    return {
      ok: false,
      errors: [`Failed to parse DOCUMENT_REGISTER.json: ${err.message}`],
      warnings,
      sizeReport,
    };
  }

  const docs = Array.isArray(register.documents) ? register.documents : [];
  const generatedSet = new Set(register.generated_files || []);
  const templateSet = new Set(register.excluded_templates || []);
  const docById = new Map();
  const docByPath = new Map();
  const reqIds = new Set();

  // 1. Validate Document IDs, Requirement IDs, files, frontmatter, and section anchors
  for (const doc of docs) {
    if (!DOC_ID_REGEX.test(doc.id || "")) {
      errors.push(`Invalid Document ID format "${doc.id}" on ${doc.path}`);
    }
    if (docById.has(doc.id)) {
      errors.push(`Duplicate Document ID "${doc.id}"`);
    } else {
      docById.set(doc.id, doc);
    }

    if (docByPath.has(doc.path)) {
      errors.push(`Duplicate registered path "${doc.path}"`);
    } else {
      docByPath.set(doc.path, doc);
    }

    if (!VALID_AUTHORITIES.has(doc.authority)) {
      errors.push(`Invalid authority "${doc.authority}" on ${doc.id}`);
    }
    if (!VALID_STATUSES.has(doc.status)) {
      errors.push(`Invalid status "${doc.status}" on ${doc.id}`);
    }
    if (!VALID_IMPL_STATUSES.has(doc.implementation_status)) {
      errors.push(`Invalid implementation_status "${doc.implementation_status}" on ${doc.id}`);
    }

    const resolvedDocPath = resolveRegisteredRepoPath(doc.path);
    if (!resolvedDocPath.ok) {
      errors.push(`Invalid registered path for ${doc.id}: ${resolvedDocPath.error}`);
      continue;
    }
    const absPath = resolvedDocPath.absPath;
    if (!fs.existsSync(absPath)) {
      errors.push(`Registered file does not exist: ${doc.path} (${doc.id})`);
      continue;
    }

    const content = fs.readFileSync(absPath, "utf-8");
    const tokens = estimateTokens(content);
    sizeReport.push({
      id: doc.id,
      path: doc.path,
      domain: doc.domain,
      tokens,
    });

    const budget =
      doc.path === "AGENTS.md"
        ? 4500
        : doc.path.endsWith("/README.md")
          ? 800
          : 2500;
    if (tokens > budget) {
      warnings.push(`Size advisory: ${doc.id} (${doc.path}) is ~${tokens} tokens (target <= ${budget})`);
    }

    const { data: fm } = parseFrontmatter(content);
    if (fm) {
      if (fm.id !== doc.id) {
        errors.push(`Frontmatter id "${fm.id}" does not match register id "${doc.id}" in ${doc.path}`);
      }
      if (fm.domain !== doc.domain) {
        errors.push(`Frontmatter domain "${fm.domain}" does not match register domain "${doc.domain}" in ${doc.path}`);
      }
      if (fm.authority && fm.authority !== doc.authority) {
        errors.push(`Frontmatter authority "${fm.authority}" does not match register "${doc.authority}" in ${doc.path}`);
      }
      if (fm.status && fm.status !== doc.status) {
        errors.push(`Frontmatter status "${fm.status}" does not match register "${doc.status}" in ${doc.path}`);
      }
      if (fm.implementation_status && fm.implementation_status !== doc.implementation_status) {
        errors.push(
          `Frontmatter implementation_status "${fm.implementation_status}" does not match register "${doc.implementation_status}" in ${doc.path}`
        );
      }
    }

    const headings = extractHeadings(content);
    const anchorSet = new Set(headings.map((h) => h.anchor));

    for (const sec of doc.sections || []) {
      if (!anchorSet.has(sec.anchor)) {
        errors.push(`Registered section anchor "#${sec.anchor}" missing in ${doc.path} (${doc.id})`);
      }
    }

    for (const req of doc.requirements || []) {
      if (!REQ_ID_REGEX.test(req.id || "")) {
        errors.push(`Invalid Requirement ID "${req.id}" in ${doc.id}`);
      }
      if (reqIds.has(req.id)) {
        errors.push(`Duplicate Requirement ID "${req.id}"`);
      } else {
        reqIds.add(req.id);
      }
      if (!anchorSet.has(req.anchor)) {
        errors.push(`Requirement ${req.id} points to missing anchor "#${req.anchor}" in ${doc.path}`);
      }
      for (const testPath of req.verified_by || []) {
        const resolvedTest = resolveRegisteredRepoPath(testPath);
        if (!resolvedTest.ok) {
          errors.push(`Requirement ${req.id} has invalid test path "${testPath}": ${resolvedTest.error}`);
        } else if (!fs.existsSync(resolvedTest.absPath)) {
          errors.push(`Requirement ${req.id} references missing test "${testPath}"`);
        }
      }
    }

    for (const implPath of doc.implemented_by || []) {
      const resolvedImpl = resolveRegisteredRepoPath(implPath);
      if (!resolvedImpl.ok) {
        errors.push(`${doc.id} implemented_by path escapes repository: ${implPath}`);
      } else if (!fs.existsSync(resolvedImpl.absPath)) {
        errors.push(`${doc.id} implemented_by path does not exist: ${implPath}`);
      }
    }
    for (const testPath of doc.verified_by || []) {
      const resolvedTest = resolveRegisteredRepoPath(testPath);
      if (!resolvedTest.ok) {
        errors.push(`${doc.id} verified_by path escapes repository: ${testPath}`);
      } else if (!fs.existsSync(resolvedTest.absPath)) {
        errors.push(`${doc.id} verified_by path does not exist: ${testPath}`);
      }
    }
  }

  // 2. Ensure all authoritative markdown files under docs/ are registered
  const allMdFiles = walkMarkdownFiles(REPO_ROOT);
  for (const absPath of allMdFiles) {
    const relPath = relFromRoot(absPath);
    if (relPath.startsWith("docs/") && !generatedSet.has(relPath) && !templateSet.has(relPath)) {
      if (!docByPath.has(relPath)) {
        errors.push(`Unregistered authoritative document under docs/: ${relPath}`);
      }
    }
  }

  // 3. Validate relationship targets and superseded warnings
  const incomingCount = new Map(docs.map((d) => [d.id, 0]));
  for (const doc of docs) {
    for (const field of ["governed_by", "depends_on", "related_to", "supersedes", "further_reading"]) {
      for (const targetId of doc[field] || []) {
        const target = docById.get(targetId);
        if (!target) {
          errors.push(`${doc.id}.${field} references unknown Document ID "${targetId}"`);
        } else {
          incomingCount.set(targetId, (incomingCount.get(targetId) || 0) + 1);
          if (target.authority === "superseded" && field !== "supersedes") {
            warnings.push(`${doc.id}.${field} references superseded document "${targetId}"`);
          }
        }
      }
    }
  }

  // 4. Acyclic mandatory dependency graph (governed_by + depends_on)
  const cycles = detectDependencyCycles(docs);
  for (const cycle of cycles) {
    errors.push(`Cyclic mandatory dependency detected: ${cycle.join(" -> ")}`);
  }

  // 5. Validate all markdown links and #anchors across repository markdown files
  const headingCache = new Map();
  const getHeadingAnchors = (absTarget) => {
    if (!headingCache.has(absTarget)) {
      const content = fs.readFileSync(absTarget, "utf-8");
      headingCache.set(
        absTarget,
        new Set(extractHeadings(content).map((h) => h.anchor.toLowerCase()))
      );
    }
    return headingCache.get(absTarget);
  };

  for (const absPath of allMdFiles) {
    const relPath = relFromRoot(absPath);
    if (templateSet.has(relPath)) continue;

    const dir = path.dirname(absPath);
    const content = fs.readFileSync(absPath, "utf-8");
    const selfAnchors = getHeadingAnchors(absPath);

    for (const link of extractMarkdownLinks(content)) {
      const target = link.target;
      if (
        !target ||
        target.startsWith("http://") ||
        target.startsWith("https://") ||
        target.startsWith("mailto:") ||
        target.startsWith("tel:")
      ) {
        continue;
      }

      if (target.startsWith("#")) {
        const anchor = target.slice(1).toLowerCase();
        if (anchor && !selfAnchors.has(anchor)) {
          errors.push(`${relPath}:${link.lineNumber} broken self-anchor "${target}"`);
        }
        continue;
      }

      const [rawPath, rawAnchor] = target.split("#");
      const cleanPath = rawPath.split("?")[0];
      const absTarget = cleanPath.startsWith("/")
        ? path.join(REPO_ROOT, cleanPath)
        : path.resolve(dir, cleanPath);

      const relToRepo = path.relative(REPO_ROOT, absTarget);
      if (relToRepo.startsWith("..") || path.isAbsolute(relToRepo)) {
        errors.push(`${relPath}:${link.lineNumber} link target escapes repository boundary "${target}"`);
        continue;
      }

      if (!fs.existsSync(absTarget)) {
        errors.push(`${relPath}:${link.lineNumber} broken link target "${target}"`);
        continue;
      }

      const targetRel = relFromRoot(absTarget);
      if (docByPath.has(targetRel)) {
        const targetId = docByPath.get(targetRel).id;
        incomingCount.set(targetId, (incomingCount.get(targetId) || 0) + 1);
      }

      if (rawAnchor && (absTarget.endsWith(".md") || absTarget.endsWith(".mdx"))) {
        const anchors = getHeadingAnchors(absTarget);
        if (!anchors.has(rawAnchor.toLowerCase())) {
          errors.push(`${relPath}:${link.lineNumber} missing anchor "#${rawAnchor}" in ${targetRel}`);
        }
      }
    }
  }

  // 6. Verify 100% coverage of db/schema.ts and db/schema-v2.ts tables
  const schemaTables = scanSchemaTables();
  const documentedTables = new Set(docs.flatMap((d) => d.tables || []));
  for (const tbl of schemaTables) {
    if (!documentedTables.has(tbl.name)) {
      errors.push(`Database table "${tbl.name}" (${tbl.schemas.join(", ")}) is not mapped in DOCUMENT_REGISTER.json`);
    }
  }

  // 7. Check generated navigation indexes are up to date
  if (checkGenerated) {
    const { stale } = syncGeneratedIndexes({ checkOnly: true });
    for (const s of stale) {
      errors.push(`Generated index out of date: ${s} (run npm run docs:generate)`);
    }
  }

  // 8. Warn on orphaned documents (zero incoming links or register edges)
  const rootEntryIds = new Set(["GOV-AGT-001", "NAV-RDM-001", "NAV-ROOT-001"]);
  for (const doc of docs) {
    if (!rootEntryIds.has(doc.id) && (incomingCount.get(doc.id) || 0) === 0) {
      warnings.push(`Orphaned document (no incoming references): ${doc.id} (${doc.path})`);
    }
  }

  sizeReport.sort((a, b) => b.tokens - a.tokens);

  return {
    ok: errors.length === 0,
    documentCount: docs.length,
    tableCount: schemaTables.length,
    requirementCount: reqIds.size,
    errors,
    warnings,
    sizeReport,
  };
}

function main() {
  const reportSizes = process.argv.includes("--report-sizes");
  const result = validateDocumentation({ checkGenerated: true });

  if (reportSizes) {
    console.log("Estimated Token Sizes by Registered Document:\n");
    for (const item of result.sizeReport) {
      console.log(`  ${String(item.tokens).padStart(5, " ")} tokens  [${item.id}]  ${item.path}`);
    }
    console.log("");
  }

  if (result.warnings.length > 0) {
    console.log(`Warnings (${result.warnings.length}):`);
    for (const w of result.warnings) {
      console.log(`  - ${w}`);
    }
  }

  if (!result.ok) {
    console.error(`Documentation validation failed (${result.errors.length} error(s)):`);
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `Documentation validation passed (${result.documentCount} documents, ${result.tableCount} schema tables, ${result.requirementCount} requirements, 0 errors).`
  );
}

if (isDirectCliExecution(import.meta.url)) {
  main();
}
