import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const REGISTER_PATH = path.join(REPO_ROOT, "docs/navigation/DOCUMENT_REGISTER.json");
export const TASK_REGISTER_PATH = path.join(REPO_ROOT, "docs/planning/TASK_REGISTER.json");

export const IGNORED_WALK_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  ".wrangler",
  ".vinext",
  ".sites-runtime",
  "scratch",
  "out",
  "build",
]);

export function isDirectCliExecution(metaUrl) {
  if (!process.argv[1]) {
    return false;
  }
  return path.resolve(fileURLToPath(metaUrl)) === path.resolve(process.argv[1]);
}

export function toPosix(filePath) {
  return filePath.split(path.sep).join("/");
}

export function relFromRoot(absPath) {
  return toPosix(path.relative(REPO_ROOT, absPath));
}

export function resolveInsideRepo(relPath) {
  const clean = relPath.replace(/^\/+/, "");
  const resolved = path.resolve(REPO_ROOT, clean);
  const rel = path.relative(REPO_ROOT, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Path escapes repository root: ${relPath}`);
  }
  return resolved;
}

export function loadRegister(registerPath = REGISTER_PATH) {
  const raw = fs.readFileSync(registerPath, "utf-8");
  return JSON.parse(raw);
}

export function loadTaskRegister(taskPath = TASK_REGISTER_PATH) {
  const raw = fs.readFileSync(taskPath, "utf-8");
  return JSON.parse(raw);
}

export function parseFrontmatter(markdown) {
  const normalized = markdown.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return { data: null, body: normalized, startLine: 1 };
  }
  const lines = normalized.split("\n");
  let endIndex = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === "---") {
      endIndex = i;
      break;
    }
  }
  if (endIndex === -1) {
    return { data: null, body: normalized, startLine: 1 };
  }

  const data = {};
  let currentArrayKey = null;
  for (let i = 1; i < endIndex; i += 1) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith("#")) {
      continue;
    }
    const listMatch = line.match(/^\s+-\s+(.*)$/);
    if (listMatch && currentArrayKey) {
      data[currentArrayKey].push(stripQuotes(listMatch[1].trim()));
      continue;
    }
    const kvMatch = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!kvMatch) {
      currentArrayKey = null;
      continue;
    }
    const key = kvMatch[1];
    const rawVal = kvMatch[2].trim();
    if (rawVal === "" || rawVal === "[]") {
      data[key] = [];
      currentArrayKey = rawVal === "" ? key : null;
    } else if (rawVal === "null" || rawVal === "~") {
      data[key] = null;
      currentArrayKey = null;
    } else {
      data[key] = stripQuotes(rawVal);
      currentArrayKey = null;
    }
  }

  return {
    data,
    body: lines.slice(endIndex + 1).join("\n"),
    startLine: endIndex + 2,
  };
}

function stripQuotes(value) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function stripEmphasisOutsideCode(segment) {
  return segment
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*~]+/g, "")
    .replace(/(?<![\p{L}\p{N}_])_+|_+(?![\p{L}\p{N}_])/gu, "");
}

export function stripMarkdownFormatting(headingText) {
  // Preserve literal characters (including underscores) inside inline code spans
  const parts = headingText.split(/(`[^`]*`)/g);
  return parts
    .map((part) => {
      if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
        return part.slice(1, -1);
      }
      return stripEmphasisOutsideCode(part);
    })
    .join("")
    .trim();
}

export function slugifyHeading(text, usedAnchors = null) {
  const cleaned = stripMarkdownFormatting(text);
  const baseSlug = cleaned
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/ /g, "-");
  if (!usedAnchors) {
    return baseSlug;
  }
  let candidate = baseSlug;
  let suffix = 1;
  while (usedAnchors.has(candidate)) {
    candidate = `${baseSlug}-${suffix}`;
    suffix += 1;
  }
  usedAnchors.add(candidate);
  return candidate;
}

function updateFenceState(line, fence) {
  if (!fence) {
    const openMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (!openMatch) {
      return { fence: null, isFenceLine: false };
    }
    const marker = openMatch[1];
    return {
      fence: { char: marker[0], length: marker.length },
      isFenceLine: true,
    };
  }
  const closeMatch = line.match(/^\s*(`{3,}|~{3,})\s*$/);
  if (closeMatch) {
    const marker = closeMatch[1];
    if (marker[0] === fence.char && marker.length >= fence.length) {
      return { fence: null, isFenceLine: true };
    }
  }
  return { fence, isFenceLine: false };
}

export function extractHeadings(markdown) {
  const normalized = markdown.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  let startIdx = 0;
  if (normalized.startsWith("---\n")) {
    for (let i = 1; i < lines.length; i += 1) {
      if (lines[i].trim() === "---") {
        startIdx = i + 1;
        break;
      }
    }
  }

  const headings = [];
  const usedAnchors = new Set();
  let fence = null;

  for (let i = startIdx; i < lines.length; i += 1) {
    const line = lines[i];
    const fenceStep = updateFenceState(line, fence);
    fence = fenceStep.fence;
    if (fenceStep.isFenceLine || fence) {
      continue;
    }
    const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = stripMarkdownFormatting(headingMatch[2]);
      const anchor = slugifyHeading(headingMatch[2], usedAnchors);
      headings.push({
        level,
        text,
        anchor,
        lineIndex: i,
        lineNumber: i + 1,
      });
    }
  }

  return headings;
}

export function extractSection(markdown, targetAnchor) {
  const normalized = markdown.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const headings = extractHeadings(normalized);
  const cleanAnchor = targetAnchor.replace(/^#/, "").toLowerCase();
  const idx = headings.findIndex((h) => h.anchor.toLowerCase() === cleanAnchor);
  if (idx === -1) {
    return null;
  }

  const target = headings[idx];
  let endLineIndex = lines.length;
  for (let i = idx + 1; i < headings.length; i += 1) {
    if (headings[i].level <= target.level) {
      endLineIndex = headings[i].lineIndex;
      break;
    }
  }

  const content = lines.slice(target.lineIndex, endLineIndex).join("\n").trimEnd();
  return {
    heading: target,
    content,
    estimatedTokens: estimateTokens(content),
  };
}

export function extractMarkdownLinks(markdown) {
  const normalized = markdown.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  let fence = null;
  const links = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fenceStep = updateFenceState(line, fence);
    fence = fenceStep.fence;
    if (fenceStep.isFenceLine || fence) {
      continue;
    }
    // Strip inline code spans before scanning for markdown links
    const withoutCode = line.replace(/`[^`]*`/g, "");
    const regex = /!?\[([^\]]+)\]\(([^)]+)\)/g;
    let match;
    while ((match = regex.exec(withoutCode)) !== null) {
      if (match[0].startsWith("!")) {
        continue;
      }
      links.push({
        label: match[1],
        target: match[2].trim(),
        lineNumber: i + 1,
      });
    }
  }

  return links;
}

export function walkMarkdownFiles(dir = REPO_ROOT) {
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!IGNORED_WALK_DIRS.has(entry.name)) {
        results.push(...walkMarkdownFiles(fullPath));
      }
    } else if (entry.isFile() && (entry.name.endsWith(".md") || entry.name.endsWith(".mdx"))) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

export function scanSchemaTables() {
  const schemaFiles = ["db/schema.ts", "db/schema-v2.ts"];
  const tables = new Map();

  for (const relSchema of schemaFiles) {
    const absSchema = path.join(REPO_ROOT, relSchema);
    if (!fs.existsSync(absSchema)) {
      continue;
    }
    const content = fs.readFileSync(absSchema, "utf-8");
    const regex = /pgTable\(\s*["']([^"']+)["']/g;
    let match;
    while ((match = regex.exec(content)) !== null) {
      const tableName = match[1];
      if (!tables.has(tableName)) {
        tables.set(tableName, { name: tableName, schemas: [], migrations: [] });
      }
      const entry = tables.get(tableName);
      if (!entry.schemas.includes(relSchema)) {
        entry.schemas.push(relSchema);
      }
    }
  }

  const migrationsDir = path.join(REPO_ROOT, "supabase/migrations");
  if (fs.existsSync(migrationsDir)) {
    const migFiles = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
    for (const mig of migFiles) {
      const migPath = path.join(migrationsDir, mig);
      const sql = fs.readFileSync(migPath, "utf-8");
      for (const [tableName, entry] of tables.entries()) {
        const tableRegex = new RegExp(`\\b${tableName}\\b`, "i");
        if (tableRegex.test(sql)) {
          entry.migrations.push(`supabase/migrations/${mig}`);
        }
      }
    }
  }

  return Array.from(tables.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function scanApiEndpoints() {
  const apiRoot = path.join(REPO_ROOT, "app/api");
  if (!fs.existsSync(apiRoot)) {
    return [];
  }
  const routes = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name === "route.ts") {
        const rel = relFromRoot(full);
        const content = fs.readFileSync(full, "utf-8");
        const methods = [];
        for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
          const fnRegex = new RegExp(`export\\s+(?:async\\s+)?function\\s+${method}\\b`);
          if (fnRegex.test(content)) {
            methods.push(method);
          }
        }
        const urlPath =
          "/" +
          rel
            .replace(/^app\//, "")
            .replace(/\/route\.ts$/, "");
        routes.push({ file: rel, urlPath, methods });
      }
    }
  }
  walk(apiRoot);
  return routes.sort((a, b) => a.urlPath.localeCompare(b.urlPath));
}

export function scanAppPages() {
  const appRoot = path.join(REPO_ROOT, "app");
  if (!fs.existsSync(appRoot)) {
    return [];
  }
  const pages = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name === "page.tsx") {
        const rel = relFromRoot(full);
        const sub = rel.replace(/^app/, "").replace(/\/page\.tsx$/, "");
        const urlPath = sub === "" ? "/" : sub;
        pages.push({ file: rel, urlPath });
      }
    }
  }
  walk(appRoot);
  return pages.sort((a, b) => a.urlPath.localeCompare(b.urlPath));
}

export function scanTestFiles() {
  const testsDir = path.join(REPO_ROOT, "tests");
  if (!fs.existsSync(testsDir)) {
    return [];
  }
  return fs
    .readdirSync(testsDir)
    .filter((f) => f.endsWith(".test.mjs"))
    .sort()
    .map((f) => `tests/${f}`);
}

export function estimateTokens(text) {
  return Math.ceil(text.length / 4);
}
