#!/usr/bin/env node

import fs from "node:fs";
import {
  extractHeadings,
  extractSection,
  isDirectCliExecution,
  loadRegister,
  relFromRoot,
  resolveInsideRepo,
} from "./lib.mjs";

export function readDocOrSection(ref) {
  if (!ref || !ref.trim()) {
    throw new Error("Expected <DOC-ID|path>[#anchor]");
  }
  const [rawTarget, rawAnchor] = ref.trim().split("#");
  const register = loadRegister();

  const byId = register.documents.find(
    (doc) => doc.id.toLowerCase() === rawTarget.toLowerCase()
  );
  const absPath = byId ? resolveInsideRepo(byId.path) : resolveInsideRepo(rawTarget);
  if (!fs.existsSync(absPath)) {
    throw new Error(`Document not found: ${rawTarget}`);
  }

  const relPath = relFromRoot(absPath);
  const docMeta = byId ?? register.documents.find((d) => d.path === relPath) ?? null;
  const markdown = fs.readFileSync(absPath, "utf-8");

  if (!rawAnchor) {
    const headings = extractHeadings(markdown);
    return {
      mode: "outline",
      id: docMeta?.id ?? null,
      path: relPath,
      title: docMeta?.title ?? headings[0]?.text ?? relPath,
      authority: docMeta?.authority ?? null,
      status: docMeta?.status ?? null,
      headings: headings.map((h) => ({
        level: h.level,
        anchor: h.anchor,
        text: h.text,
      })),
    };
  }

  const extracted = extractSection(markdown, rawAnchor);
  if (!extracted) {
    const available = extractHeadings(markdown).map((h) => `#${h.anchor}`);
    throw new Error(
      `Anchor "#${rawAnchor}" not found in ${relPath}. Available anchors: ${available.join(", ")}`
    );
  }

  return {
    mode: "section",
    id: docMeta?.id ?? null,
    path: relPath,
    anchor: extracted.heading.anchor,
    heading: extracted.heading.text,
    estimatedTokens: extracted.estimatedTokens,
    content: extracted.content,
  };
}

function main() {
  const args = process.argv.slice(2).filter((a) => a !== "--");
  const json = args.includes("--json");
  const target = args.find((a) => !a.startsWith("--"));

  try {
    const result = readDocOrSection(target);
    if (json) {
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    if (result.mode === "outline") {
      console.log(`[${result.id ?? "UNREGISTERED"}] ${result.title} (${result.path})`);
      console.log("Section outline (pass #anchor to read a specific section):\n");
      for (const h of result.headings) {
        const indent = "  ".repeat(Math.max(0, h.level - 1));
        console.log(`${indent}- #${h.anchor} — ${h.text}`);
      }
      return;
    }

    console.log(
      `[${result.id ?? "UNREGISTERED"}] ${result.path}#${result.anchor} (~${result.estimatedTokens} tokens)\n`
    );
    console.log(result.content);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}

if (isDirectCliExecution(import.meta.url)) {
  main();
}
