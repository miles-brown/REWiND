#!/usr/bin/env node

import { isDirectCliExecution, loadRegister } from "./lib.mjs";

export function searchRegister(query, options = {}) {
  const register = loadRegister();
  const domainFilter = options.domain ? options.domain.toLowerCase() : null;
  const trimmed = (query || "").trim();
  const tokens = trimmed
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const docs = register.documents.filter((doc) => {
    if (domainFilter && doc.domain.toLowerCase() !== domainFilter) {
      return false;
    }
    return true;
  });

  if (tokens.length === 0) {
    return docs.map((doc) => ({
      id: doc.id,
      title: doc.title,
      path: doc.path,
      domain: doc.domain,
      scope: doc.scope,
      score: 1,
      matchedAnchor: doc.sections?.[0]?.anchor ?? null,
      matchedSectionTitle: doc.sections?.[0]?.title ?? null,
    }));
  }

  const results = [];
  for (const doc of docs) {
    let score = 0;
    let bestSection = null;
    let bestSectionScore = 0;

    const idLower = doc.id.toLowerCase();
    const titleLower = doc.title.toLowerCase();
    const scopeLower = (doc.scope || "").toLowerCase();
    const domainLower = (doc.domain || "").toLowerCase();
    const keywords = (doc.keywords || []).map((k) => k.toLowerCase());
    const tables = (doc.tables || []).map((t) => t.toLowerCase());
    const routes = (doc.routes || []).map((r) => r.toLowerCase());
    const code = (doc.implemented_by || []).map((c) => c.toLowerCase());
    const tests = (doc.verified_by || []).map((t) => t.toLowerCase());
    const reqs = doc.requirements || [];

    for (const token of tokens) {
      if (idLower === token) score += 100;
      else if (idLower.includes(token)) score += 30;

      if (titleLower.includes(token)) score += 20;
      if (domainLower === token) score += 25;
      else if (domainLower.includes(token)) score += 10;
      if (scopeLower.includes(token)) score += 12;

      if (keywords.some((k) => k === token)) score += 25;
      else if (keywords.some((k) => k.includes(token))) score += 14;

      if (tables.some((t) => t === token)) score += 40;
      else if (tables.some((t) => t.includes(token))) score += 18;

      if (routes.some((r) => r.includes(token))) score += 18;
      if (code.some((c) => c.includes(token))) score += 16;
      if (tests.some((t) => t.includes(token))) score += 12;

      for (const req of reqs) {
        if (req.id.toLowerCase() === token) {
          score += 100;
          bestSection = { anchor: req.anchor, title: `${req.id}: ${req.title}` };
          bestSectionScore = 999;
        } else if (req.id.toLowerCase().includes(token) || req.title.toLowerCase().includes(token)) {
          score += 22;
        }
      }

      for (const sec of doc.sections || []) {
        let secScore = 0;
        if (sec.anchor.toLowerCase().includes(token)) secScore += 15;
        if (sec.title.toLowerCase().includes(token)) secScore += 15;
        if ((sec.summary || "").toLowerCase().includes(token)) secScore += 12;
        if (secScore > 0) {
          score += secScore;
          if (secScore > bestSectionScore) {
            bestSectionScore = secScore;
            bestSection = sec;
          }
        }
      }
    }

    if (score > 0) {
      results.push({
        id: doc.id,
        title: doc.title,
        path: doc.path,
        domain: doc.domain,
        authority: doc.authority,
        scope: doc.scope,
        score,
        matchedAnchor: bestSection?.anchor ?? doc.sections?.[0]?.anchor ?? null,
        matchedSectionTitle: bestSection?.title ?? doc.sections?.[0]?.title ?? null,
      });
    }
  }

  results.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return results;
}

function parseArgs(argv) {
  const queryParts = [];
  let json = false;
  let domain = null;
  let limit = 10;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") {
      json = true;
    } else if (arg === "--domain" && argv[i + 1]) {
      domain = argv[i + 1];
      i += 1;
    } else if (arg === "--limit" && argv[i + 1]) {
      limit = Number.parseInt(argv[i + 1], 10) || 10;
      i += 1;
    } else if (arg !== "--") {
      queryParts.push(arg);
    }
  }

  return { query: queryParts.join(" "), json, domain, limit };
}

function main() {
  const { query, json, domain, limit } = parseArgs(process.argv.slice(2));
  const matches = searchRegister(query, { domain }).slice(0, limit);

  if (json) {
    console.log(JSON.stringify({ query, count: matches.length, matches }, null, 2));
    return;
  }

  if (matches.length === 0) {
    console.log(`No documentation matches found for "${query}". Try "npm run docs:find --" with broader keywords or inspect docs/navigation/TASK_ROUTER.md.`);
    return;
  }

  console.log(`Matches for "${query}" (${matches.length}):\n`);
  for (const m of matches) {
    const target = m.matchedAnchor ? `${m.path}#${m.matchedAnchor}` : m.path;
    const cmd = m.matchedAnchor ? `npm run docs:read -- ${m.id}#${m.matchedAnchor}` : `npm run docs:read -- ${m.id}`;
    console.log(`- [${m.id}] ${m.title} (${m.domain}, score=${m.score})`);
    console.log(`  Target: ${target}`);
    console.log(`  Scope:  ${m.scope}`);
    console.log(`  Read:   ${cmd}`);
  }
}

if (isDirectCliExecution(import.meta.url)) {
  main();
}
