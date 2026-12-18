#!/usr/bin/env node

import { isDirectCliExecution, loadRegister, scanSchemaTables } from "./lib.mjs";

export function resolveTable(tableName) {
  const target = tableName.trim().toLowerCase();
  const register = loadRegister();
  const schemaTables = scanSchemaTables();
  const schemaInfo = schemaTables.find((t) => t.name.toLowerCase() === target) ?? null;

  const docs = register.documents
    .filter((doc) => (doc.tables || []).some((t) => t.toLowerCase() === target))
    .map((doc) => ({
      id: doc.id,
      title: doc.title,
      path: doc.path,
      authority: doc.authority,
      verified_by: doc.verified_by || [],
    }));

  return {
    table: schemaInfo?.name ?? tableName,
    existsInSchema: Boolean(schemaInfo),
    schemas: schemaInfo?.schemas ?? [],
    migrations: schemaInfo?.migrations ?? [],
    governingDocs: docs,
  };
}

export function resolveCode(codePath) {
  const normalized = codePath.trim().replace(/^\.\//, "");
  const register = loadRegister();
  const docs = register.documents
    .filter((doc) =>
      (doc.implemented_by || []).some(
        (impl) => impl === normalized || normalized.startsWith(impl) || impl.startsWith(normalized)
      )
    )
    .map((doc) => ({
      id: doc.id,
      title: doc.title,
      path: doc.path,
      authority: doc.authority,
      sections: (doc.sections || []).map((s) => `${doc.path}#${s.anchor}`),
      verified_by: doc.verified_by || [],
    }));

  return {
    codePath: normalized,
    governingDocs: docs,
  };
}

export function resolveTests(identifier) {
  const target = identifier.trim().toLowerCase();
  const register = loadRegister();

  // Check Requirement IDs first
  for (const doc of register.documents) {
    for (const req of doc.requirements || []) {
      if (req.id.toLowerCase() === target) {
        return {
          kind: "requirement",
          id: req.id,
          title: req.title,
          document: {
            id: doc.id,
            title: doc.title,
            path: doc.path,
            target: `${doc.path}#${req.anchor}`,
          },
          verified_by: req.verified_by?.length ? req.verified_by : doc.verified_by || [],
        };
      }
    }
  }

  // Fallback to Document ID
  const doc = register.documents.find((d) => d.id.toLowerCase() === target);
  if (doc) {
    return {
      kind: "document",
      id: doc.id,
      title: doc.title,
      document: {
        id: doc.id,
        title: doc.title,
        path: doc.path,
        target: doc.path,
      },
      verified_by: doc.verified_by || [],
    };
  }

  return null;
}

function main() {
  const args = process.argv.slice(2).filter((a) => a !== "--");
  const json = args.includes("--json");
  let mode = null;
  let value = null;

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--table" && args[i + 1]) {
      mode = "table";
      value = args[i + 1];
      i += 1;
    } else if (args[i] === "--code" && args[i + 1]) {
      mode = "code";
      value = args[i + 1];
      i += 1;
    } else if (args[i] === "--tests" && args[i + 1]) {
      mode = "tests";
      value = args[i + 1];
      i += 1;
    }
  }

  if (!mode || !value) {
    console.error("Usage: resolve-reference.mjs --table <name> | --code <path> | --tests <DOC-ID|REQ-ID> [--json]");
    process.exit(1);
  }

  if (mode === "table") {
    const res = resolveTable(value);
    if (json) {
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    if (!res.existsInSchema && res.governingDocs.length === 0) {
      console.error(`Table not found in schema or register: ${value}`);
      process.exit(1);
    }
    console.log(`Table: ${res.table}`);
    console.log(`Schemas: ${res.schemas.join(", ") || "none"}`);
    console.log(`Migrations (${res.migrations.length}): ${res.migrations.slice(0, 5).join(", ")}${res.migrations.length > 5 ? " ..." : ""}`);
    console.log("Governing docs:");
    for (const d of res.governingDocs) {
      console.log(`  - [${d.id}] ${d.title} -> ${d.path} (tests: ${d.verified_by.join(", ") || "none"})`);
    }
    return;
  }

  if (mode === "code") {
    const res = resolveCode(value);
    if (json) {
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    console.log(`Code path: ${res.codePath}`);
    if (res.governingDocs.length === 0) {
      console.log("No registered specification directly lists this path under implemented_by.");
      return;
    }
    console.log("Governing specs:");
    for (const d of res.governingDocs) {
      console.log(`  - [${d.id}] ${d.title} (${d.path})`);
      console.log(`    Tests: ${d.verified_by.join(", ") || "none"}`);
    }
    return;
  }

  const res = resolveTests(value);
  if (!res) {
    console.error(`Document or Requirement ID not found: ${value}`);
    process.exit(1);
  }
  if (json) {
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  console.log(`${res.kind.toUpperCase()}: [${res.id}] ${res.title}`);
  console.log(`Specification: ${res.document.target}`);
  console.log(`Verification tests:`);
  for (const t of res.verified_by) {
    console.log(`  - ${t}`);
  }
}

if (isDirectCliExecution(import.meta.url)) {
  main();
}
