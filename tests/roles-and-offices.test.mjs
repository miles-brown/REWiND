/**
 * REWIND EVIDENCE ATLAS — FORENSIC VERIFICATION SUITE: ROLES & SUCCESSION
 *
 * Validates canonical prominent offices, succession lineages, scrollytelling contracts,
 * navigation integration, and WCAG AA accessibility compliance.
 */

import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));

const vite = await createServer({
  appType: "custom",
  configFile: false,
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
});

after(async () => {
  if (vite) await vite.close();
});

test("Roles & Succession — Canonical Prominent Offices Register", async (t) => {
  const { prominentOfficesSeed } = await vite.ssrLoadModule("/data/seeds/prominent-offices.ts");

  await t.test("verifies all prominent offices exist and conform to schema", () => {
    assert.ok(prominentOfficesSeed.length >= 8, `Expected at least 8 prominent offices, got ${prominentOfficesSeed.length}`);

    const expectedOffices = [
      "president-of-the-united-states",
      "prime-minister-of-the-united-kingdom",
      "prime-minister-of-israel",
      "secretary-general-of-the-united-nations",
      "united-states-secretary-of-state",
      "chancellor-of-germany",
      "president-of-france",
      "monarch-of-the-united-kingdom",
      "pope-bishop-of-rome",
    ];

    for (const officeId of expectedOffices) {
      const office = prominentOfficesSeed.find((o) => o.id === officeId);
      assert.ok(office, `Prominent office missing: ${officeId}`);
      assert.ok(office.title && office.title.length > 5, `Office ${officeId} has invalid title`);
      assert.ok(office.jurisdiction && office.jurisdiction.length > 3, `Office ${officeId} has invalid jurisdiction`);
      assert.ok(office.flag && office.flag.length > 0, `Office ${officeId} missing flag`);
      assert.ok(office.residence && office.residence.length > 3, `Office ${officeId} missing residence`);
      assert.ok(office.description && office.description.length > 20, `Office ${officeId} missing description`);
      assert.ok(Array.isArray(office.holders) && office.holders.length > 0, `Office ${officeId} has zero holders`);
    }
  });

  await t.test("verifies officeholder tenures, chronological ordering, and ISO dates", () => {
    const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

    for (const office of prominentOfficesSeed) {
      assert.ok(office.holders.length > 0, `${office.id} must have holders`);

      let prevStartDate = "";
      for (const holder of office.holders) {
        assert.ok(holder.name && holder.name.length > 2, `Holder missing name in ${office.id}`);
        assert.ok(holder.ordinal > 0, `Holder ${holder.name} invalid ordinal`);
        assert.ok(holder.ordinalLabel, `Holder ${holder.name} missing ordinalLabel`);
        assert.match(holder.startDate, isoDateRegex, `Holder ${holder.name} startDate must be ISO-8601`);

        if (holder.endDate) {
          assert.match(holder.endDate, isoDateRegex, `Holder ${holder.name} endDate must be ISO-8601`);
          assert.ok(
            holder.startDate <= holder.endDate,
            `Holder ${holder.name} startDate (${holder.startDate}) must precede or equal endDate (${holder.endDate})`
          );
        } else {
          assert.ok(holder.isCurrent, `Holder ${holder.name} with null endDate must be isCurrent: true`);
        }

        assert.ok(holder.era && holder.era.length > 2, `Holder ${holder.name} missing era`);
        assert.ok(holder.summary && holder.summary.length > 20, `Holder ${holder.name} missing summary`);

        // Check non-decreasing start dates
        assert.ok(
          holder.startDate >= prevStartDate,
          `Holders in ${office.id} must be ordered chronologically: ${holder.name} (${holder.startDate}) vs prev (${prevStartDate})`
        );
        prevStartDate = holder.startDate;
      }
    }
  });

  await t.test("verifies current incumbents across sovereign and multilateral offices", () => {
    const currentUSPresident = prominentOfficesSeed
      .find((o) => o.id === "president-of-the-united-states")
      ?.holders.find((h) => h.isCurrent);
    assert.ok(currentUSPresident, "US Presidency must have a current incumbent");
    assert.equal(currentUSPresident.name, "Donald Trump");
    assert.equal(currentUSPresident.ordinal, 47);

    const ukPmOffice = prominentOfficesSeed.find((o) => o.id === "prime-minister-of-the-united-kingdom");
    const trussTenure = ukPmOffice?.holders.find((h) => h.name === "Liz Truss");
    assert.ok(trussTenure, "Liz Truss tenure must be recorded between Boris Johnson and Rishi Sunak");
    assert.equal(trussTenure.ordinal, 56);
    assert.equal(trussTenure.startDate, "2022-09-06");
    assert.equal(trussTenure.endDate, "2022-10-25");

    const sunakTenure = ukPmOffice?.holders.find((h) => h.personSlug === "rishi-sunak");
    assert.equal(sunakTenure?.ordinal, 57, "Rishi Sunak must use UK PM ordinal 57");
    assert.equal(sunakTenure?.ordinalLabel, "57th Prime Minister");
    const starmerTenure = ukPmOffice?.holders.find((h) => h.personSlug === "keir-starmer");
    assert.ok(starmerTenure, "Sir Keir Starmer completed tenure must be preserved");
    assert.equal(starmerTenure.ordinal, 58);
    assert.equal(starmerTenure.endDate, "2026-07-20");
    assert.equal(starmerTenure.isCurrent, false);

    const currentUKPM = ukPmOffice?.holders.find((h) => h.isCurrent);
    assert.ok(currentUKPM, "UK Prime Minister must have a current incumbent");
    assert.equal(currentUKPM.name, "Andy Burnham");
    assert.equal(currentUKPM.ordinal, 59);
    assert.equal(currentUKPM.ordinalLabel, "59th Prime Minister");
    assert.equal(currentUKPM.startDate, "2026-07-20");
    assert.ok(
      !currentUKPM.keyEvents?.includes("2026 Labour Party Leadership Election"),
      "Burnham keyEvents must exclude pre-tenure Labour Party leadership election"
    );
    assert.ok(
      !currentUKPM.keyEvents?.some((ev) => ev.startsWith("2024") || ev.startsWith("2025")),
      "Burnham keyEvents must exclude pre-tenure events before July 2026"
    );

    const germanChancellorOffice = prominentOfficesSeed.find((o) => o.id === "chancellor-of-germany");
    const scholzTenure = germanChancellorOffice?.holders.find((h) => h.personSlug === "olaf-scholz");
    assert.equal(scholzTenure?.endDate, "2025-05-06");
    assert.equal(scholzTenure?.isCurrent, false);
    const currentChancellor = germanChancellorOffice?.holders.find((h) => h.isCurrent);
    assert.ok(currentChancellor, "German Chancellery must have a current incumbent");
    assert.equal(currentChancellor.name, "Friedrich Merz");
    assert.equal(currentChancellor.startDate, "2025-05-06");
    assert.ok(
      !currentChancellor.keyEvents?.includes("2025 German Federal Election Victory"),
      "Merz keyEvents must exclude pre-tenure February 2025 federal election"
    );

    const secStateOffice = prominentOfficesSeed.find((o) => o.id === "united-states-secretary-of-state");
    const blinkenTenure = secStateOffice?.holders.find((h) => h.personSlug === "antony-blinken");
    assert.ok(blinkenTenure && !blinkenTenure.isCurrent && blinkenTenure.endDate === "2025-01-20");
    const currentSecState = secStateOffice?.holders.find((h) => h.isCurrent);
    assert.ok(currentSecState, "US Secretary of State must have a current incumbent");
    assert.equal(currentSecState.name, "Marco Rubio");
    assert.equal(currentSecState.startDate, "2025-01-21");

    const popeOffice = prominentOfficesSeed.find((o) => o.id === "pope-bishop-of-rome");
    const francisTenure = popeOffice?.holders.find((h) => h.personSlug === "pope-francis");
    assert.equal(francisTenure?.endDate, "2025-04-21");
    assert.equal(francisTenure?.isCurrent, false);
    const currentPope = popeOffice?.holders.find((h) => h.isCurrent);
    assert.equal(currentPope?.name, "Pope Leo XIV");
    assert.equal(currentPope?.startDate, "2025-05-08");

    const unSecGenOffice = prominentOfficesSeed.find((o) => o.id === "secretary-general-of-the-united-nations");
    const trygveLie = unSecGenOffice?.holders.find((h) => h.name === "Trygve Lie");
    assert.equal(trygveLie?.endDate, "1953-04-10", "Trygve Lie endDate must reflect April 10, 1953 end of service");
    const unHoldersWithoutDossier = unSecGenOffice?.holders.filter((h) =>
      ["Trygve Lie", "U Thant", "Kurt Waldheim"].includes(h.name)
    );
    assert.ok(unHoldersWithoutDossier && unHoldersWithoutDossier.length === 3);
    for (const h of unHoldersWithoutDossier) {
      assert.equal(h.personSlug, null, `Holder ${h.name} without dossier seed must have personSlug: null`);
    }

    const kissinger = prominentOfficesSeed
      .find((o) => o.id === "united-states-secretary-of-state")
      ?.holders.find((h) => h.personSlug === "henry-kissinger");
    assert.ok(
      !kissinger?.keyEvents?.some((ev) => ev.includes("Paris Peace Accords")),
      "Kissinger Secretary of State keyEvents must exclude pre-tenure January 1973 Paris Peace Accords"
    );
    const deGaulle = prominentOfficesSeed
      .find((o) => o.id === "president-of-france")
      ?.holders.find((h) => h.personSlug === "charles-de-gaulle");
    assert.ok(
      !deGaulle?.keyEvents?.some((ev) => ev.startsWith("1958")),
      "De Gaulle presidential keyEvents must exclude pre-tenure 1958 founding event"
    );

    const currentUNSecGen = prominentOfficesSeed
      .find((o) => o.id === "secretary-general-of-the-united-nations")
      ?.holders.find((h) => h.isCurrent);
    assert.ok(currentUNSecGen, "UN Secretary-General must have a current incumbent");
    assert.equal(currentUNSecGen.name, "António Guterres");

    const currentMonarch = prominentOfficesSeed
      .find((o) => o.id === "monarch-of-the-united-kingdom")
      ?.holders.find((h) => h.isCurrent);
    assert.ok(currentMonarch, "British Monarchy must have a current incumbent");
    assert.equal(currentMonarch.name, "King Charles III");
  });
});

test("Roles & Succession — Domain Engine & Query Methods", async (t) => {
  const {
    getProminentOffices,
    getProminentOfficeBySlug,
    getOfficeHolders,
  } = await vite.ssrLoadModule("/lib/rewind/offices.ts");

  await t.test("getProminentOffices returns all offices", async () => {
    const offices = await getProminentOffices();
    assert.ok(offices.length >= 8);
  });

  await t.test("getProminentOfficeBySlug returns specific office or null", async () => {
    const usPres = await getProminentOfficeBySlug("president-of-the-united-states");
    assert.ok(usPres);
    assert.equal(usPres.shortTitle, "US President");

    const missing = await getProminentOfficeBySlug("non-existent-office-slug");
    assert.equal(missing, null);
  });

  await t.test("getOfficeHolders returns expected office holders and enforces chronological startDate order across every adjacent pair", async () => {
    const holders = await getOfficeHolders("prime-minister-of-israel");
    assert.ok(holders.length > 5, "Expected Israeli Prime Minister succession list");
    assert.equal(holders[0].name, "David Ben-Gurion", "Expected lookup to return Israeli PM office starting with Ben-Gurion");
    assert.equal(holders[0].startDate, "1948-05-14");

    for (let i = 1; i < holders.length; i++) {
      assert.ok(
        holders[i - 1].startDate <= holders[i].startDate,
        `Adjacent tenures out of order at index ${i - 1} -> ${i}: ${holders[i - 1].name} (${holders[i - 1].startDate}) vs ${holders[i].name} (${holders[i].startDate})`
      );
    }
  });
});

test("Roles & Succession — Navigation and Viewport Integration", async (t) => {
  await t.test("Shell.tsx includes Roles navigation link in primary nav", () => {
    const shellContent = fs.readFileSync(path.join(process.cwd(), "components/rewind/Shell.tsx"), "utf8");
    assert.match(shellContent, /label:\s*"Roles"/, "Shell.tsx must define Roles in baseNav");
    assert.match(shellContent, /href:\s*"\/roles"/, "Shell.tsx must point Roles to /roles");
  });

  await t.test("Home page launchpad features Roles card", () => {
    const homeContent = fs.readFileSync(path.join(process.cwd(), "app/page.tsx"), "utf8");
    assert.match(homeContent, /href="\/roles"/, "Home page must link to /roles in launchpad");
    assert.match(homeContent, /<b>Roles<\/b>/, "Home page must render Roles launch card title");
  });

  await t.test("Person roles timeline includes cross-link to /roles", () => {
    const timelineContent = fs.readFileSync(
      path.join(process.cwd(), "components/rewind/RolesTimeline.tsx"),
      "utf8"
    );
    assert.match(timelineContent, /href="\/roles"/, "RolesTimeline must cross-link to /roles");
  });

  await t.test("globals.css defines roles scrollytelling styles and complies with WCAG AA", () => {
    const cssContent = fs.readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
    assert.match(cssContent, /\.roles-hub-root/, "globals.css must define .roles-hub-root");
    assert.match(cssContent, /\.roles-scrollytelling-layout/, "globals.css must define .roles-scrollytelling-layout");
    assert.match(cssContent, /\.roles-scrolly-card/, "globals.css must define .roles-scrolly-card");
    assert.match(cssContent, /\.roles-scrolly-hud/, "globals.css must define .roles-scrolly-hud");

    assert.match(cssContent, /\.roles-overview-stats\s*\{[^}]*flex-wrap:\s*wrap;/, ".roles-overview-stats must allow wrapping on narrow viewports");
    assert.match(cssContent, /\.roles-search-wrapper\s*\{[^}]*min-width:\s*min\(260px,\s*100%\);/, ".roles-search-wrapper must cap min-width at 100%");
    assert.doesNotMatch(cssContent, /\.roles-badge-active-pulse\s*\{[^}]*animation:\s*pulse/, ".roles-badge-active-pulse must not use opacity pulse animation on text badge");

    // Banned-token check: forbid low-contrast #64748b token anywhere in globals.css
    assert.doesNotMatch(
      cssContent,
      /#64748b/i,
      "Banned-token check: globals.css must contain zero occurrences of #64748b"
    );
  });

  await t.test("Roles controls meet WCAG 2.1 AA computed foreground/background contrast across supported states", () => {
    const cssContent = fs.readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");

    const extractRuleProps = (selector) => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`, "g");
      const props = {};
      let m;
      while ((m = regex.exec(cssContent)) !== null) {
        for (const decl of m[1].split(";")) {
          const idx = decl.indexOf(":");
          if (idx === -1) continue;
          const key = decl.slice(0, idx).trim().toLowerCase();
          const val = decl.slice(idx + 1).trim();
          if (key && val) props[key] = val;
        }
      }
      return props;
    };

    const parseHex = (raw) => {
      const hexMatch = (raw || "").match(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/);
      if (!hexMatch) return null;
      let h = hexMatch[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      return [
        parseInt(h.slice(0, 2), 16),
        parseInt(h.slice(2, 4), 16),
        parseInt(h.slice(4, 6), 16),
      ];
    };

    const luminance = ([r, g, b]) => {
      const chan = (c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b);
    };

    const contrastRatio = (fgRgb, bgRgb) => {
      const l1 = luminance(fgRgb);
      const l2 = luminance(bgRgb);
      const lighter = Math.max(l1, l2);
      const darker = Math.min(l1, l2);
      return (lighter + 0.05) / (darker + 0.05);
    };

    const resolveControlColors = (selectors, parentBgHex) => {
      let colorVal = null;
      let bgVal = parentBgHex;
      for (const sel of selectors) {
        const props = extractRuleProps(sel);
        if (props.color && props.color !== "inherit") colorVal = props.color;
        const candidateBg = props["background-color"] || props.background;
        if (candidateBg && candidateBg !== "none" && candidateBg !== "transparent") {
          bgVal = candidateBg;
        }
      }
      const fgRgb = parseHex(colorVal);
      const bgRgb = parseHex(bgVal);
      assert.ok(fgRgb, `Expected computed hex foreground color for ${selectors.join(" + ")}, got ${colorVal}`);
      assert.ok(bgRgb, `Expected computed hex background color for ${selectors.join(" + ")}, got ${bgVal}`);
      return contrastRatio(fgRgb, bgRgb);
    };

    const controlStates = [
      { label: "pill button (default)", selectors: [".roles-pill-btn"], parentBg: "#050811" },
      { label: "pill button (hover)", selectors: [".roles-pill-btn", ".roles-pill-btn:hover"], parentBg: "#050811" },
      { label: "pill button (active)", selectors: [".roles-pill-btn", ".roles-pill-btn-active"], parentBg: "#050811" },
      { label: "pill button (active + hover)", selectors: [".roles-pill-btn", ".roles-pill-btn-active", ".roles-pill-btn:hover", ".roles-pill-btn.roles-pill-btn-active:hover"], parentBg: "#050811" },
      { label: "pill count badge (default)", selectors: [".roles-pill-count"], parentBg: "#f1f5f9" },
      { label: "pill count badge (active)", selectors: [".roles-pill-count", ".roles-pill-btn-active .roles-pill-count"], parentBg: "#e0f2fe" },
      { label: "search input (default)", selectors: [".roles-search-input"], parentBg: "#f1f5f9" },
      { label: "search clear button", selectors: [".roles-search-clear"], parentBg: "#ffffff" },
      { label: "era jump tag (default)", selectors: [".roles-era-tag"], parentBg: "#f1f5f9" },
      { label: "era jump tag (hover)", selectors: [".roles-era-tag", ".roles-era-tag:hover"], parentBg: "#f1f5f9" },
      { label: "HUD primary button (default)", selectors: [".roles-hud-btn-primary"], parentBg: "#f8fafc" },
      { label: "HUD primary button (hover)", selectors: [".roles-hud-btn-primary", ".roles-hud-btn-primary:hover"], parentBg: "#f8fafc" },
      { label: "HUD secondary button (default)", selectors: [".roles-hud-btn-secondary"], parentBg: "#f8fafc" },
      { label: "HUD secondary button (hover)", selectors: [".roles-hud-btn-secondary", ".roles-hud-btn-secondary:hover"], parentBg: "#f8fafc" },
      { label: "monogram link (default)", selectors: [".roles-monogram"], parentBg: "#f8fafc" },
      { label: "monogram link (hover)", selectors: [".roles-monogram", ".roles-monogram-link:hover"], parentBg: "#f8fafc" },
      { label: "card primary action link (default)", selectors: [".roles-action-primary"], parentBg: "#f8fafc" },
      { label: "card primary action link (hover)", selectors: [".roles-action-primary", ".roles-action-primary:hover"], parentBg: "#f8fafc" },
      { label: "card subtle action link (default)", selectors: [".roles-action-subtle"], parentBg: "#f8fafc" },
      { label: "card subtle action link (hover)", selectors: [".roles-action-subtle", ".roles-action-subtle:hover"], parentBg: "#f8fafc" },
      { label: "reset search button (default)", selectors: [".roles-reset-btn"], parentBg: "#f8fafc" },
      { label: "reset search button (hover)", selectors: [".roles-reset-btn", ".roles-reset-btn:hover"], parentBg: "#f8fafc" },
    ];

    for (const state of controlStates) {
      const ratio = resolveControlColors(state.selectors, state.parentBg);
      assert.ok(
        ratio >= 4.5,
        `WCAG 2.1 AA violation on ${state.label}: computed contrast ratio ${ratio.toFixed(2)}:1 is below 4.5:1`
      );
    }
  });
});

test("PR 44 Code Review Fixes — Database Scripts, Person Dossier Fallback & Venue Areas", async (t) => {
  const { getPersonBySlugWithStatus } = await vite.ssrLoadModule("/lib/rewind/people.ts");
  const { generateAllEnrichmentSql } = await vite.ssrLoadModule("/scripts/generate-enrichment-sql.ts");

  await t.test("getPersonBySlugWithStatus suppresses withdrawn database records without seed fallback", async () => {
    const mockSupabase = {
      from: () => ({
        select: () => {
          const query = {
            eq: () => query,
            or: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "person-withdrawn",
                  slug: "benjamin-netanyahu",
                  publication_status: "withdrawn",
                },
                error: null,
              }),
            }),
          };
          return query;
        },
      }),
    };

    const res = await getPersonBySlugWithStatus("benjamin-netanyahu", mockSupabase);
    assert.equal(res.data, null, "Withdrawn database row must return null data and suppress dossier");
    assert.equal(res.error, null, "Suppression must not return database error");
  });

  await t.test("getPersonBySlugWithStatus preserves publication restrictions and returns canonical miss for absent or unpublished records", async () => {
    const mockSupabase = {
      from: () => ({
        select: () => {
          const query = {
            eq: () => query,
            or: () => ({
              maybeSingle: async () => ({
                data: null,
                error: null,
              }),
            }),
          };
          return query;
        },
      }),
    };

    const res = await getPersonBySlugWithStatus("benjamin-netanyahu", mockSupabase);
    assert.equal(res.data, null, "Public query with no matching published DB row must return canonical miss to preserve RLS publication restrictions");
    assert.equal(res.error, null);
  });

  await t.test("getPersonBySlugWithStatus falls back to seed when Supabase client is unavailable in dev/test", async () => {
    const res = await getPersonBySlugWithStatus("benjamin-netanyahu", null);
    assert.ok(res.data, "Unavailable DB client in dev/test must safely fall back to seed");
    assert.equal(res.data.slug, "benjamin-netanyahu");
  });

  await t.test("purge-delegation-placeholders script strictly enforces AGENTS.md Permanent Addition & Non-Deletion Rule", () => {
    const scriptPath = path.join(process.cwd(), "scripts/purge-delegation-placeholders.mjs");
    const scriptCode = fs.readFileSync(scriptPath, "utf8");
    assert.ok(!scriptCode.includes(".delete()"), "Script must never call .delete() per AGENTS.md Permanent Addition & Non-Deletion Rule");
    assert.ok(scriptCode.includes('publication_status: "archived"'), "Script must archive records in place");
    assert.ok(scriptCode.includes("Archival Provenance Audit"), "Script must record archival provenance audit notes");
    assert.ok(scriptCode.includes('typeof qRes.count !== "number"'), "Script must validate evidence counts");
    assert.ok(scriptCode.includes("archive_delegation_placeholder"), "Script must invoke atomic body-based RPC to compare summary and update");
    assert.ok(!scriptCode.includes('query.eq("summary"'), "Script must not place unbounded summary into URL-encoded filter");
    assert.ok(scriptCode.includes("p_expected_primary_role: currentPrimaryRole ?? null"), "Script must pass null primary_role revision expectation to the audited RPC");
    assert.ok(scriptCode.includes("p_expected_updated_at: currentUpdatedAt ?? null"), "Script must pass bounded revision token to the audited RPC");
    assert.ok(scriptCode.includes("missingIds.length > 0"), "Script must reject verification if expected IDs are missing");

    const migrationPath = path.join(process.cwd(), "supabase/migrations/20260904120000_archive_delegation_placeholder_rpc.sql");
    const migrationSql = fs.readFileSync(migrationPath, "utf8");
    assert.ok(
      migrationSql.includes("REVOKE EXECUTE ON FUNCTION public.archive_delegation_placeholder") &&
      migrationSql.includes("FROM PUBLIC, anon, authenticated;"),
      "Migration must revoke EXECUTE from PUBLIC, anon, and authenticated on SECURITY DEFINER RPC"
    );
    assert.ok(
      migrationSql.includes("GRANT EXECUTE ON FUNCTION public.archive_delegation_placeholder") &&
      migrationSql.includes("TO service_role;"),
      "Migration must grant EXECUTE exclusively to service_role"
    );
  });

  await t.test("generateAllEnrichmentSql advances updated_at across all people update and upsert statements", () => {
    const sqls = generateAllEnrichmentSql();
    const peopleStatements = sqls.peopleSql;
    assert.ok(peopleStatements.length > 0, "Expected people SQL statements");
    let aliasInsertCount = 0;
    for (const stmt of peopleStatements) {
      if (stmt.includes("INSERT INTO public.person_aliases")) {
        aliasInsertCount++;
        assert.ok(stmt.includes("ON CONFLICT DO NOTHING"), "person_aliases insert must skip duplicate aliases");
        continue;
      }
      if (stmt.includes("DO UPDATE SET")) {
        const updateClause = stmt.split("DO UPDATE SET")[1];
        assert.ok(updateClause.includes("updated_at"), "Every people upsert statement must advance updated_at in its DO UPDATE SET clause");
      } else {
        const match = stmt.match(/\bSET\b([\s\S]+)\bWHERE\b/i);
        assert.ok(match && match[1].includes("updated_at"), "Every plain people update statement must advance updated_at in its SET list");
      }
    }
    assert.ok(aliasInsertCount > 0, "Enrichment SQL must persist statesman seed aliases into public.person_aliases");
    assert.ok(
      peopleStatements.some((s) => s.includes("Cy Vance") && s.includes("public.person_aliases")),
      "Cy Vance alias must be persisted to public.person_aliases"
    );
    const salvoUpsert = peopleStatements.find((s) => s.includes("'salvo-commentator'") && s.includes("DO UPDATE SET"));
    assert.ok(salvoUpsert && salvoUpsert.includes("publication_status = CASE"), "Statesman upsert must synchronize draft/staging publication_status while preserving withdrawn");
    assert.ok(salvoUpsert.includes("date_precision = CASE"), "Statesman upsert must update birth_date and date_precision together as a pair");
    const pelosiUpdate = peopleStatements.find((s) => s.includes("'nancy-pelosi'") && s.includes("UPDATE public.people SET"));
    assert.ok(pelosiUpdate && pelosiUpdate.includes("parliamentary-leader"), "Master people update must synchronize parliamentary-leader qualification");
  });

  await t.test("generateAllEnrichmentSql preserves existing room coordinates as pairs and home base IDs", () => {
    const sqls = generateAllEnrichmentSql();
    const venueAreaStatements = sqls.venueAreasSql;
    assert.ok(venueAreaStatements.length > 0, "Expected venue area statements");

    // Room position preservation check (pair-wise coordinate preservation)
    const sampleArea = venueAreaStatements.find((s) => s.includes("public.venue_areas.latitude IS NOT NULL AND public.venue_areas.longitude IS NOT NULL"));
    assert.ok(sampleArea, "Venue areas upsert must preserve existing room positions as complete pairs");

    // Home base place preservation check
    const sampleVenue = sqls.venuesSql.find((s) => s.includes("COALESCE(EXCLUDED.home_base_place_id, public.venues.home_base_place_id)"));
    assert.ok(sampleVenue, "Venues upsert must preserve existing home base places using COALESCE");
  });

  await t.test("PlacesExplorer VenueTargetButton specifies accessible focus outline and offset", () => {
    const placesExplorerCode = fs.readFileSync(path.join(process.cwd(), "components/rewind/PlacesExplorer.tsx"), "utf8");
    assert.match(placesExplorerCode, /focus-visible:outline-\[#38bdf8\]/, "VenueTargetButton must use focus-visible:outline-[#38bdf8] per the focus-visible standard");
    assert.match(placesExplorerCode, /focus-visible:outline-offset-2/, "VenueTargetButton must use focus-visible:outline-offset-2");
    assert.match(placesExplorerCode, /bg-sky-700\s+text-white\s+border-sky-700/, "VenueTargetButton selected state must use bg-sky-700 for >= 4.5:1 contrast against white text");
  });

  await t.test("formatStandardPersonName maps King and Queen in comma-form royal names and extractPersonNameParts strips regnal ordinals", async () => {
    const { formatStandardPersonName, extractPersonNameParts, filterDistinctAwards } = await vite.ssrLoadModule("/lib/rewind/utils.ts");
    assert.equal(
      formatStandardPersonName({ displayName: "Louis XIV, King of France", classification: "monarch-royal" }),
      "King Louis XIV"
    );
    assert.equal(
      formatStandardPersonName({ displayName: "Elizabeth II, Queen of the United Kingdom", classification: "monarch-royal" }),
      "Queen Elizabeth II"
    );

    const carlParts = extractPersonNameParts({ displayName: "King Carl XVI Gustaf" });
    assert.equal(carlParts.firstName, "Carl Gustaf");
    assert.equal(carlParts.lastName, "Carl Gustaf");

    // Verify duplicate 1972 valor honor deduplication across milestones and awards
    const dedupedAwards = filterDistinctAwards(
      [
        {
          id: "mlst-netanyahu-1972-operation-isotope",
          title: "Decorated for Valor in Sabena Flight 571 Counter-Terrorist Hostage Rescue",
          category: "honor",
          year: 1972,
          description: "Led Sayeret Matkal assault team storming hijacked aircraft at Lod Airport.",
        },
      ],
      [
        {
          id: "awd-netanyahu-1",
          awardName: "IDF Valor Citation Commendation",
          yearReceived: "1972",
          citation: "For courage and leadership during Sabena Flight 571 hostage rescue operation",
        },
        {
          id: "awd-distinct-1972",
          awardName: "MIT Dean's Academic Architecture Prize",
          yearReceived: "1972",
          citation: "For undergraduate architectural studio excellence",
        },
      ]
    );
    assert.equal(dedupedAwards.length, 1, "Duplicate 1972 Sabena valor honor must be collapsed while distinct awards remain");
    assert.equal(dedupedAwards[0].id, "awd-distinct-1972");

    // Verify Peres 2012 Presidential Medal of Freedom is deduplicated both with split milestones and composite honor milestone titles
    const { milestonesSeed } = await vite.ssrLoadModule("/data/seeds/milestones-seed.ts");
    const { figuresAwardsSeed } = await vite.ssrLoadModule("/data/seeds/figures-bio-details-seed.ts");
    const peresMilestones = milestonesSeed.filter((m) => m.personId === "shimon-peres");
    const peresAwards = figuresAwardsSeed.filter((a) => a.personId === "shimon-peres");
    const peresDistinctFromSeed = filterDistinctAwards(peresMilestones, peresAwards);
    assert.equal(peresDistinctFromSeed.length, 0, "All 3 Peres awards (1994 Nobel, 2012 Medal of Freedom, 2014 Congressional Gold Medal) are covered by milestones");

    const crossYearAndSameYearDedup = filterDistinctAwards(
      [
        {
          id: "mlst-honor-2014",
          title: "Presidential Medal of Freedom",
          category: "honor",
          year: 2014,
        },
      ],
      [
        { id: "awd-earlier-2012", awardName: "Presidential Medal of Freedom", yearReceived: "2012" },
        { id: "awd-same-year-2014", awardName: "Presidential Medal of Freedom", yearReceived: "2014" },
        { id: "awd-other-2014", awardName: "Israel Prize for Lifetime Achievement", yearReceived: "2014" },
      ]
    );
    assert.deepEqual(
      crossYearAndSameYearDedup.map((a) => a.id),
      ["awd-earlier-2012", "awd-other-2014"],
      "Title and phrase milestone matching must suppress same-year duplicate honors while preserving awards received in different years"
    );
  });

  await t.test("mobile vessels, accented-city disambiguation, and country-scoped sibling place lookup work accurately", async () => {
    const placesMod = await vite.ssrLoadModule("/lib/rewind/places.ts");
    assert.equal(
      placesMod.GLOBAL_GAZETTEER_METADATA["marine one (sikorsky vh-3d / vh-92a)"].vesselType,
      "aircraft",
      "Marine One must use controlled vesselType 'aircraft'"
    );

    // Mock Supabase hierarchy with:
    // 1. Marine One recorded in Washington, D.C. (outside Quantico home base)
    // 2. Two 'Community Hall' venues in Zürich vs Zurich with distinct street addresses
    let placesCalled = false;
    let venuesCalled = false;
    let eventsCalled = false;
    const mockHierarchyClient = {
      from(table) {
        if (table === "places") {
          const chain = {
            order() {
              return chain;
            },
            range() {
              if (placesCalled) {
                return Promise.resolve({ data: [], error: null });
              }
              placesCalled = true;
              return Promise.resolve({
                data: [
                  {
                    id: "plc-dc-marine-one",
                    slug: "dc-marine-one",
                    venue: "Marine One (Sikorsky VH-3D / VH-92A)",
                    city: "Washington, D.C.",
                    country: "United States",
                    latitude: 38.8977,
                    longitude: -77.0365,
                    place_type: "transport",
                  },
                ],
                error: null,
              });
            },
          };
          return { select: () => chain };
        }
        if (table === "venues") {
          const chain = {
            order() {
              return chain;
            },
            range() {
              if (venuesCalled) {
                return Promise.resolve({ data: [], error: null });
              }
              venuesCalled = true;
              return Promise.resolve({
                data: [
                  { id: "ven-zurich-hall-1", name: "Community Hall", address_id: "addr-zh-1", latitude: 47.3769, longitude: 8.5417 },
                  { id: "ven-zurich-hall-2", name: "Community Hall", address_id: "addr-zh-2", latitude: 47.38, longitude: 8.55 },
                ],
                error: null,
              });
            },
          };
          return { select: () => chain };
        }
        if (table === "addresses") {
          return {
            select: () => ({
              in: () =>
                Promise.resolve({
                  data: [
                    { id: "addr-zh-1", city: "Zürich", country_code: "CH", formatted_english: "Bahnhofstrasse 10" },
                    { id: "addr-zh-2", city: "Zurich", country_code: "CH", formatted_english: "Limmatquai 42" },
                  ],
                  error: null,
                }),
            }),
          };
        }
        if (table === "events") {
          const chain = {
            eq: () => chain,
            order: () => chain,
            range: () => {
              if (!eventsCalled) {
                eventsCalled = true;
                return Promise.resolve({
                  data: [
                    {
                      id: "evt-zh-1",
                      slug: "evt-zh-1",
                      place_id: null,
                      venue_id: null,
                      address_id: "addr-zh-1",
                      city: "Zurich",
                      country: "Switzerland",
                      venue_name: "Community Hall",
                      address: "Bahnhofstrasse 10",
                    },
                  ],
                  error: null,
                });
              }
              return Promise.resolve({ data: [], error: null });
            },
          };
          return { select: () => chain };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };

    const hierarchy = await placesMod.getGeographicHierarchyStrict(mockHierarchyClient);
    const marineOneVenue = hierarchy.allVenues.find((v) => v.id === "plc-dc-marine-one");
    assert.ok(marineOneVenue, "Marine One in Washington must exist in allVenues");
    assert.equal(marineOneVenue.isMobileVessel, true, "Mobile vessel identity must be preserved outside home-base city");
    assert.equal(marineOneVenue.vesselType, "aircraft");
    assert.equal(marineOneVenue.homeBasePlaceId, "plc-mcaf-quantico");
    assert.equal(marineOneVenue.latitude, 38.8977, "Recorded coordinates must be preserved");
    assert.equal(marineOneVenue.streetAddress, null, "Mobile vessel must not carry a fixed street address");

    const zurichVenues = hierarchy.allVenues.filter((v) => v.name === "Community Hall");
    assert.equal(zurichVenues.length, 2, "Distinct street addresses in Zürich/Zurich must remain separate venue nodes");
    const hall1 = zurichVenues.find((v) => v.id === "ven-zurich-hall-1");
    const hall2 = zurichVenues.find((v) => v.id === "ven-zurich-hall-2");
    assert.equal(hall1?.eventCount, 1, "Bahnhofstrasse 10 hall must receive its 1 matching event");
    assert.equal(hall2?.eventCount, 0, "Limmatquai 42 hall must not receive Bahnhofstrasse 10's event across accented/unaccented city names");
  });

  await t.test("event page, skip-link, and places layout CSS comply with Forensic Obsidian and WCAG AA standards", () => {
    const globalsCss = fs.readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
    assert.match(globalsCss, /\.skip-link\s*\{[^}]*color:\s*var\(--ink\);/, ".skip-link must define dark foreground color on white background");
    assert.match(globalsCss, /\.places-layout-btn:focus-visible\s*\{[^}]*outline:\s*2px solid #38bdf8;[^}]*outline-offset:\s*2px;/, ".places-layout-btn must define 2px #38bdf8 focus-visible outline");
    assert.match(
      globalsCss,
      /\.places-map-sticky-column:has\(\.evidence-map-wrapper\.expanded-view\)\s*\{[^}]*z-index:\s*1000;/,
      ".places-map-sticky-column must elevate z-index when .evidence-map-wrapper.expanded-view is active"
    );
    assert.match(
      globalsCss,
      /@media\s*\(max-width:\s*1180px\)\s*\{[\s\S]*?\.places-map-sticky-column\s*\{[^}]*height:\s*auto;[^}]*min-height:\s*0;/,
      ".places-map-sticky-column narrow breakpoint must size to content without clipping venue address preview"
    );
    assert.match(globalsCss, /\.event-page\s*\{[^}]*background:\s*var\(--bg-primary,\s*#050811\);[^}]*color:\s*#f8fafc;/, "event-page must use dark Obsidian background and #f8fafc text");
    assert.match(globalsCss, /\.participant-list a\s*\{[^}]*color:\s*#f8fafc;/, "participant-list a must set #f8fafc foreground on dark surface");
    assert.match(globalsCss, /\.evidence-rail article\s*\{[^}]*color:\s*#f8fafc;/, "evidence-rail article must set #f8fafc foreground on dark surface");
    assert.match(globalsCss, /\.event-pager > a\s*\{[^}]*color:\s*#f8fafc;/, "event-pager a must set #f8fafc foreground on dark surface");
    assert.match(globalsCss, /\.event-summary\s*\{[^}]*color:\s*#cbd5e1;/, "event-summary must use high-contrast #cbd5e1 on dark canvas");

    const placesExplorerCode = fs.readFileSync(path.join(process.cwd(), "components/rewind/PlacesExplorer.tsx"), "utf8");
    assert.doesNotMatch(
      placesExplorerCode,
      /scrollIntoView\(\{\s*behavior:\s*"smooth"/,
      "PlacesExplorer must not hardcode behavior: 'smooth' on scrollIntoView, allowing CSS reduced-motion rules to govern"
    );
    assert.doesNotMatch(
      placesExplorerCode,
      /\.country\.toLowerCase\(\)\.replace\(\/\\s\+\/g,\s*"-"\)/,
      "PlacesExplorer must normalize country slugs via sanitizePlaceSlug rather than ad-hoc whitespace replacement"
    );
  });

  await t.test("Air Force One alias, Lod Area city alias, fallback 100-page limit, independent address nodes, and injected-client merged venue dossiers", async () => {
    const placesMod = await vite.ssrLoadModule("/lib/rewind/places.ts");

    // 1. Air Force One alias resolves cleanly
    const afoMeta = placesMod.resolveVenueMetadata("Air Force One");
    assert.ok(afoMeta, "resolveVenueMetadata('Air Force One') must resolve to Air Force One metadata");
    assert.equal(afoMeta.isMobileVessel, true);
    assert.equal(afoMeta.homeBasePlaceId, "plc-joint-base-andrews");

    // 2. Fallback pagination distinguishes exact 100-page completion from 101-page truncation
    const emptyPlacesClient = {
      from(table) {
        if (table === "places" || table === "venues") {
          const chain = { order: () => chain, range: () => Promise.resolve({ data: [], error: null }) };
          return { select: () => chain };
        }
        if (table === "events") {
          const chain = { eq: () => chain, order: () => chain, range: () => Promise.resolve({ data: null, error: new Error("Primary scan failed") }) };
          return { select: () => chain };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };

    const complete100 = await placesMod.getGeographicHierarchyStrict(emptyPlacesClient, {
      fallbackGetEvents: async ({ page }) => ({
        data: [{ id: `evt-p-${page}`, slug: `evt-p-${page}`, city: "London", country: "United Kingdom", address: "221B Baker Street" }],
        totalPages: 100,
        error: null,
      }),
    });
    assert.equal(complete100.error || null, null, "Exact 100-page fallback scan must complete without error");
    assert.equal(complete100.summary.isIncomplete, undefined);
    assert.equal(complete100.allAddresses.length, 1, "Address-only events must build an independent Tier 4 AddressNode");
    assert.equal(complete100.allAddresses[0].formattedAddress, "221B Baker Street");
    assert.equal(complete100.allAddresses[0].eventCount, 100);
    assert.equal(complete100.allVenues.length, 0, "Address-only events must not fabricate a venue node");

    const truncated101 = await placesMod.getGeographicHierarchyStrict(emptyPlacesClient, {
      fallbackGetEvents: async ({ page }) => ({
        data: [{ id: `evt-p-${page}`, slug: `evt-p-${page}`, city: "London", country: "United Kingdom" }],
        totalPages: 101,
        error: null,
      }),
    });
    assert.equal(truncated101.summary.isIncomplete, true, "101-page fallback scan hitting 100-page limit must mark summary.isIncomplete = true");
    assert.match(truncated101.error || "", /Incomplete event scan/, "101-page truncation must report incomplete status");

    // 3. Lod Area matches Lod in hierarchy while preserving country check
    let lodPlacesCalled = false;
    const lodClient = {
      from(table) {
        if (table === "places") {
          const chain = {
            order: () => chain,
            range: () => {
              if (lodPlacesCalled) return Promise.resolve({ data: [], error: null });
              lodPlacesCalled = true;
              return Promise.resolve({
                data: [
                  { id: "plc-bga-lod-area", slug: "bga-lod-area", venue: "Ben Gurion International Airport", city: "Lod Area", country: "Israel", latitude: null, longitude: null, place_type: "airport" },
                  { id: "plc-bga-other-country", slug: "bga-canada", venue: "Ben Gurion International Airport", city: "Lod Area", country: "Canada", latitude: null, longitude: null, place_type: "airport" },
                ],
                error: null,
              });
            },
          };
          return { select: () => chain };
        }
        if (table === "venues" || table === "events") {
          const chain = { eq: () => chain, order: () => chain, range: () => Promise.resolve({ data: [], error: null }) };
          return { select: () => chain };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };
    const lodHierarchy = await placesMod.getGeographicHierarchyStrict(lodClient);
    const ilBga = lodHierarchy.allVenues.find((v) => v.country === "Israel");
    const caBga = lodHierarchy.allVenues.find((v) => v.country === "Canada");
    assert.ok(ilBga?.latitude != null && ilBga?.longitude != null, "Ben Gurion International Airport in Lod Area, Israel must inherit gazetteer coordinates");
    assert.equal(caBga?.latitude, null, "Same-named venue in another country must not inherit Israel coordinates");

    // 4. getPlaceBySlug uses injected client, discovers paginated sibling venues rows (with no places row), excludes distinct addresses, and sorts merged events globally
    const venueRowsPage1 = Array.from({ length: 1000 }, (_, i) =>
      i === 0
        ? { id: "ven-london-hall-a", name: "Civic Assembly Hall", address_id: "addr-hall-10", latitude: 51.5, longitude: -0.12 }
        : { id: `ven-filler-${i}`, name: `Filler Venue ${i}`, address_id: null, latitude: null, longitude: null }
    );
    const venueRowsPage2 = [
      { id: "ven-london-hall-b", name: "Civic Assembly Hall", address_id: "addr-hall-10", latitude: 51.5, longitude: -0.12 },
      { id: "ven-london-hall-other-addr", name: "Civic Assembly Hall", address_id: "addr-hall-99", latitude: 51.51, longitude: -0.13 },
    ];
    const allVenueMockRows = [...venueRowsPage1, ...venueRowsPage2];

    const sortMockRows = (rows, orders) => {
      if (!orders || orders.length === 0) return rows;
      return [...rows].sort((a, b) => {
        for (const [col, asc] of orders) {
          const va = String(a[col] ?? "");
          const vb = String(b[col] ?? "");
          if (va !== vb) {
            return asc ? (va < vb ? -1 : 1) : (va > vb ? -1 : 1);
          }
        }
        return 0;
      });
    };

    const makeMockSelectChain = (rowsResolver) => {
      const state = { orFilter: null, eqFilters: [], isFilters: [], inFilter: null, gtFilter: null, orders: [], limitVal: null, from: 0, to: null };
      const chain = {
        or(expr) {
          state.orFilter = expr;
          return chain;
        },
        eq(col, val) {
          state.eqFilters.push([col, val]);
          return chain;
        },
        is(col, val) {
          state.isFilters.push([col, val]);
          return chain;
        },
        in(col, vals) {
          state.inFilter = [col, vals];
          return chain;
        },
        ilike() {
          return chain;
        },
        gt(col, val) {
          state.gtFilter = [col, val];
          return chain;
        },
        limit(val) {
          state.limitVal = val;
          return chain;
        },
        order(col, opts) {
          if (col) {
            state.orders.push([col, opts?.ascending !== false]);
          }
          return chain;
        },
        range(from, to) {
          state.from = from;
          state.to = to;
          return chain;
        },
        async maybeSingle() {
          const rows = rowsResolver(state);
          if (rows.length === 0) {
            return { data: null, error: null };
          }
          if (rows.length === 1) {
            return { data: rows[0], error: null };
          }
          return {
            data: null,
            error: {
              code: "PGRST116",
              message: "JSON object requested, multiple (or no) rows returned",
            },
          };
        },
        then(resolve, reject) {
          try {
            const rows = rowsResolver(state);
            resolve({ data: rows, count: rows.length, error: null });
          } catch (e) {
            reject(e);
          }
        },
      };
      return chain;
    };

    const injectedDossierClient = {
      from(table) {
        return {
          select() {
            if (table === "places") {
              return makeMockSelectChain(() => []);
            }
            if (table === "venues") {
              return makeMockSelectChain((st) => {
                let rows = allVenueMockRows;
                if (st.orFilter) {
                  const m = st.orFilter.match(/id\.eq\.([^,]+)/g) || [];
                  const ids = m.map((x) => x.replace("id.eq.", ""));
                  rows = rows.filter((r) => ids.includes(r.id));
                }
                if (st.to !== null) {
                  rows = rows.slice(st.from, st.to + 1);
                }
                return rows;
              });
            }
            if (table === "addresses") {
              const addrList = [
                { id: "addr-hall-10", city: "London", country_code: "GB", formatted_english: "10 Whitehall" },
                { id: "addr-hall-99", city: "London", country_code: "GB", formatted_english: "99 Bishopsgate" },
              ];
              return makeMockSelectChain((st) => {
                if (st.eqFilters.length > 0) {
                  const [, val] = st.eqFilters[0];
                  return addrList.filter((a) => a.id === val);
                }
                if (st.inFilter) {
                  const [, vals] = st.inFilter;
                  return addrList.filter((a) => vals.includes(a.id));
                }
                return addrList;
              });
            }
            if (table === "events") {
              const evts = [
                { id: "evt-older-primary", slug: "evt-older-primary", title: "2022 Hall Event", start_date: "2022-05-10", publication_status: "published", verification_status: "verified", venue_id: "ven-london-hall-a", city: "London", country: "United Kingdom" },
                { id: "evt-newer-sibling", slug: "evt-newer-sibling", title: "2024 Sibling Venue Event", start_date: "2024-09-15", publication_status: "published", verification_status: "verified", venue_id: "ven-london-hall-b", city: "London", country: "United Kingdom" },
                { id: "evt-other-addr", slug: "evt-other-addr", title: "2025 Different Address Event", start_date: "2025-01-01", publication_status: "published", verification_status: "verified", venue_id: "ven-london-hall-other-addr", city: "London", country: "United Kingdom" },
              ];
              return makeMockSelectChain((st) => {
                let rows = evts;
                for (const [col, val] of st.eqFilters) {
                  rows = rows.filter((r) => r[col] === val);
                }
                if (st.to !== null) {
                  rows = rows.slice(st.from, st.to + 1);
                }
                return rows;
              });
            }
            // Empty hydration auxiliary tables
            return makeMockSelectChain(() => []);
          },
        };
      },
    };

    const dossierRes = await placesMod.getPlaceBySlug("ven-london-hall-a", injectedDossierClient);
    assert.equal(dossierRes.error, null);
    assert.ok(dossierRes.data, "Injected client must resolve venue dossier and its events");
    assert.deepEqual(
      dossierRes.data.events.map((e) => e.id),
      ["evt-newer-sibling", "evt-older-primary"],
      "Dossier must merge events from paginated venues-table sibling at same address (excluding 99 Bishopsgate) and sort newest-first"
    );

    // 5. Verify maybeSingle() mock rejects non-unique lookups with PGRST116
    const dupRes = await makeMockSelectChain(() => [{ id: "a" }, { id: "b" }]).maybeSingle();
    assert.equal(dupRes.data, null);
    assert.equal(dupRes.error?.code, "PGRST116");

    // 6. Verify venue_id precedence over national place_id, keyset pagination, empty-scan preservation, address_id dossier fetch, and no stripped-prefix alias leak
    const { statesmenAndDiplomatsSeed } = await vite.ssrLoadModule("/data/seeds/statesmen-and-diplomats-seed.ts");
    const higgins = statesmenAndDiplomatsSeed.find((p) => p.slug === "rosalyn-higgins");
    assert.equal(higgins?.fullBirthName, "Rosalyn Cohen", "Rosalyn Higgins fullBirthName must contain only birth name");
    assert.ok(higgins?.aliases?.includes("Baroness Higgins"));
    const saud = statesmenAndDiplomatsSeed.find((p) => p.slug === "saud-al-faisal");
    assert.match(saud?.culturalImpactSummary || "", /four royal reigns/);

    // Empty primary scan must NOT invoke fallbackGetEvents
    let fallbackCalledOnEmpty = false;
    const validEmptyClient = {
      from(table) {
        return {
          select() {
            if (table === "places") {
              return makeMockSelectChain((st) =>
                st.from > 0 ? [] : [{ id: "plc-uk", slug: "united-kingdom", venue: null, city: "Unknown", country: "United Kingdom", place_type: "country" }]
              );
            }
            return makeMockSelectChain(() => []);
          },
        };
      },
    };
    const emptyScanTree = await placesMod.getGeographicHierarchyStrict(validEmptyClient, {
      fallbackGetEvents: async () => {
        fallbackCalledOnEmpty = true;
        return { data: [], totalPages: 1, error: "Should not run" };
      },
    });
    assert.equal(fallbackCalledOnEmpty, false, "Successful empty primary scan must not call fallback");
    assert.equal(emptyScanTree.error || null, null);

    // Collision-safe venue ID dossier must not query stripped-prefix place slug owned by another city
    const collisionClient = {
      from(table) {
        return {
          select() {
            if (table === "places") {
              const pRows = [
                { id: "plc-paris-assembly-hall", slug: "assembly-hall", venue: "Assembly Hall", city: "Paris", country: "France", place_type: "venue" },
              ];
              return makeMockSelectChain((st) => {
                let rows = pRows;
                if (st.orFilter) {
                  const matchesSlug = st.orFilter.includes("slug.eq.assembly-hall") && !st.orFilter.includes("slug.eq.ven-assembly-hall");
                  const matchesId = st.orFilter.includes("id.eq.plc-paris-assembly-hall");
                  if (!matchesSlug && !matchesId) return [];
                }
                if (st.to !== null) rows = rows.slice(st.from, st.to + 1);
                return rows;
              });
            }
            if (table === "venues") {
              const vRows = [
                { id: "ven-assembly-hall", name: "Assembly Hall", address_id: "addr-lon-1", latitude: 51.5, longitude: -0.12 },
              ];
              return makeMockSelectChain((st) => {
                let rows = vRows;
                if (st.orFilter) {
                  const m = st.orFilter.match(/id\.eq\.([^,]+)/g) || [];
                  const ids = m.map((x) => x.replace("id.eq.", ""));
                  rows = rows.filter((r) => ids.includes(r.id));
                }
                if (st.to !== null) rows = rows.slice(st.from, st.to + 1);
                return rows;
              });
            }
            if (table === "addresses") {
              const aRows = [{ id: "addr-lon-1", city: "London", country_code: "GB", formatted_english: "1 Dean's Yard" }];
              return makeMockSelectChain((st) => {
                if (st.eqFilters.length > 0) return aRows.filter((a) => a.id === st.eqFilters[0][1]);
                if (st.inFilter) return aRows.filter((a) => st.inFilter[1].includes(a.id));
                return aRows;
              });
            }
            if (table === "events") {
              const eRows = [
                { id: "evt-paris-unrelated", slug: "evt-paris-unrelated", title: "Paris Event", start_date: "2023-01-01", publication_status: "published", verification_status: "verified", place_id: "plc-paris-assembly-hall", venue_id: null, address_id: null, city: "Paris", country: "France" },
                { id: "evt-london-venue", slug: "evt-london-venue", title: "London Venue Event", start_date: "2023-06-01", publication_status: "published", verification_status: "verified", place_id: "plc-paris-assembly-hall", venue_id: "ven-assembly-hall", address_id: "addr-lon-1", city: null, country: null },
                { id: "evt-london-addr-only", slug: "evt-london-addr-only", title: "Address Only Event", start_date: "2024-02-01", publication_status: "published", verification_status: "verified", place_id: null, venue_id: null, address_id: "addr-lon-1", city: null, country: null, address: null, venue_name: null },
              ];
              return makeMockSelectChain((st) => {
                let rows = eRows;
                for (const [col, val] of st.eqFilters) {
                  rows = rows.filter((r) => r[col] === val);
                }
                for (const [col, val] of st.isFilters) {
                  rows = rows.filter((r) => (val === null ? r[col] == null : r[col] === val));
                }
                rows = sortMockRows(rows, st.orders);
                if (st.gtFilter) {
                  const [col, val] = st.gtFilter;
                  rows = rows.filter((r) => String(r[col]) > String(val));
                }
                if (st.limitVal != null) {
                  rows = rows.slice(0, st.limitVal);
                } else if (st.to !== null) {
                  rows = rows.slice(st.from, st.to + 1);
                }
                return rows;
              });
            }
            return makeMockSelectChain(() => []);
          },
        };
      },
    };

    const venDossier = await placesMod.getPlaceBySlug("ven-assembly-hall", collisionClient);
    assert.equal(venDossier.error, null);
    assert.deepEqual(
      venDossier.data?.events.map((e) => e.id),
      ["evt-london-venue"],
      "ven-assembly-hall dossier must not include unrelated Paris assembly-hall events via stripped prefix"
    );

    const treeForAddr = await placesMod.getGeographicHierarchyStrict(collisionClient);
    const londonCity = treeForAddr.allCities.find((c) => c.name === "London");
    assert.equal(londonCity?.eventCount, 2, "Explicit venue_id geography must assign event to London rather than broader place_id");
    const deansYardAddr = treeForAddr.allAddresses.find((a) => a.formattedAddress === "1 Dean's Yard");
    assert.ok(deansYardAddr?.addressIds?.includes("addr-lon-1"), "Address node must retain source addressIds");
    const addrDossier = await placesMod.getPlaceBySlug(deansYardAddr.slug, collisionClient);
    assert.equal(addrDossier.error, null);
    assert.ok(
      addrDossier.data?.events.some((e) => e.id === "evt-london-addr-only"),
      "Address dossier must retrieve address_id-linked events even when location text is null"
    );
    assert.ok(
      addrDossier.data?.events.some((e) => e.id === "evt-london-venue"),
      "Address dossier must also include events linked through a venue situated at that address"
    );
  });

  await t.test("verifies fail-closed empty IDs, street-number boundary matching, diacritic city slugs, long address slug disambiguation, and published people fallbacks", async () => {
    const eventsMod = await vite.ssrLoadModule("/lib/rewind/events.ts");
    const placesMod = await vite.ssrLoadModule("/lib/rewind/places.ts");
    const utilsMod = await vite.ssrLoadModule("/lib/rewind/utils.ts");
    const peopleMod = await vite.ssrLoadModule("/lib/rewind/people.ts");
    const { eventsCorpus } = await vite.ssrLoadModule("/data/seeds/events-corpus.ts");
    const { statesmenAndDiplomatsSeed } = await vite.ssrLoadModule("/data/seeds/statesmen-and-diplomats-seed.ts");

    // 1. Explicitly supplied empty placeId or venueId fails closed instead of returning unfiltered events
    const emptyPlaceSeedRes = eventsMod.getFallbackEventsResult({ placeId: "" });
    assert.equal(emptyPlaceSeedRes.data.length, 0, "Empty placeId must fail closed in seed path");
    const emptyVenueSeedRes = eventsMod.getFallbackEventsResult({ venueId: "" });
    assert.equal(emptyVenueSeedRes.data.length, 0, "Empty venueId must fail closed in seed path");

    let queryExecutions = 0;
    const makeSentinelChain = () => {
      const chain = {
        eq: () => chain,
        is: () => chain,
        in: () => chain,
        or: () => chain,
        like: () => chain,
        ilike: () => chain,
        order: () => chain,
        range: async () => {
          queryExecutions++;
          return {
            data: [{ id: "evt-sentinel-fail-open", title: "Sentinel", start_date: "2024-01-01", publication_status: "published" }],
            count: 1,
            error: null,
          };
        },
      };
      return chain;
    };
    const guardClient = {
      from() {
        return { select: () => makeSentinelChain() };
      },
    };
    const emptyPlaceDbRes = await eventsMod.getEvents({ placeId: "" }, guardClient);
    assert.equal(emptyPlaceDbRes.data.length, 0, "Empty placeId must fail closed in DB path");
    const emptyVenueDbRes = await eventsMod.getEvents({ venueId: "" }, guardClient);
    assert.equal(emptyVenueDbRes.data.length, 0, "Empty venueId must fail closed in DB path");
    assert.equal(queryExecutions, 0, "Empty placeId/venueId must never execute a database range() query");

    // 2. Street address identity keeps 10 vs 110 and Bahnhofstrasse 1 vs 10 distinct while supporting postal suffixes
    assert.equal(utilsMod.matchesStreetAddressIdentity("110 Downing Street", "10 Downing Street"), false);
    assert.equal(utilsMod.matchesStreetAddressIdentity("Bahnhofstrasse 10", "Bahnhofstrasse 1"), false);
    assert.equal(utilsMod.matchesStreetAddressIdentity("10 Downing Street, SW1A 2AA", "10 Downing Street"), true);
    assert.equal(utilsMod.matchesStreetAddressIdentity("10 Downing Street SW1A 2AA", "10 Downing Street"), true);

    // 3. Spelling variants Zürich and Zurich share identical canonical city slug
    assert.equal(
      utilsMod.getCanonicalCitySlug("Switzerland", "Zürich"),
      utilsMod.getCanonicalCitySlug("Switzerland", "Zurich")
    );
    assert.equal(utilsMod.getCanonicalCitySlug("Switzerland", "Zürich"), "switzerland-zurich");

    // 4. Generic honor words alone do not collapse distinct same-year awards
    const genericSameYearAwards = utilsMod.filterDistinctAwards(
      [
        {
          id: "mlst-1",
          title: "French Legion of Honor",
          category: "honor",
          year: 2015,
          description: "Presented at diplomatic ceremony in Paris for international leadership",
        },
      ],
      [
        {
          id: "awd-1",
          awardName: "Order of Saint-Charles",
          yearReceived: "2015",
          citation: "Presented at diplomatic ceremony in Monaco for international leadership",
        },
      ]
    );
    assert.equal(genericSameYearAwards.length, 1, "Shared generic ceremony/diplomatic words must not mark distinct awards as duplicates");

    const humanRightsDistinctAwards = utilsMod.filterDistinctAwards(
      [
        {
          id: "mlst-hr-2020",
          title: "Human Rights Award",
          category: "honor",
          year: 2020,
        },
      ],
      [
        {
          id: "awd-hr-medal-2020",
          awardName: "Human Rights Medal",
          yearReceived: "2020",
        },
      ]
    );
    assert.equal(
      humanRightsDistinctAwards.length,
      1,
      "Two shared generic words ('human', 'rights') across distinct award and medal records must not suppress the distinct honor"
    );

    // 5. Published-only people fallback excludes draft records (e.g. salvo-commentator)
    const failingPeopleClient = {
      from: () => ({
        select: () => ({
          or: () => ({
            maybeSingle: async () => ({ data: null, error: { message: "Simulated query failure" } }),
          }),
        }),
      }),
    };
    const draftErrFallback = await peopleMod.getPersonBySlugWithStatus("salvo-commentator", failingPeopleClient);
    assert.equal(draftErrFallback.data, null, "Query-error fallback must exclude non-published seed records");
    const allFallbackPeople = await peopleMod.getPeopleWithStatus();
    assert.ok(
      !allFallbackPeople.data.some((p) => p.slug === "salvo-commentator"),
      "getPeopleWithStatus fallback must exclude draft seed records"
    );

    // 6. generateAllEnrichmentSql excludes legacyEvents and preserves stored wikidata_id / viaf_id on statesmen conflict
    const sqls = generateAllEnrichmentSql();
    assert.equal(
      sqls.eventsSql.length,
      eventsCorpus.length,
      "generateAllEnrichmentSql must generate event updates strictly for eventsCorpus"
    );
    const bouritaSeed = statesmenAndDiplomatsSeed.find((p) => p.slug === "nasser-bourita");
    const aibanSeed = statesmenAndDiplomatsSeed.find((p) => p.slug === "musaad-al-aiban");
    const shiSeed = statesmenAndDiplomatsSeed.find((p) => p.slug === "shi-jiuyong");
    assert.equal(bouritaSeed?.wikidataId, "Q26036628");
    assert.equal(bouritaSeed?.viafId, null);
    assert.equal(aibanSeed?.wikidataId, "Q12242560");
    assert.equal(aibanSeed?.viafId, null);
    assert.equal(shiSeed?.viafId, "284209932");

    const bouritaSql = sqls.peopleSql.find((s) => s.includes("'nasser-bourita'") && s.includes("DO UPDATE SET"));
    assert.ok(
      bouritaSql?.includes("wikidata_id = COALESCE(public.people.wikidata_id, EXCLUDED.wikidata_id)"),
      "Statesmen upsert must preserve existing stored wikidata_id"
    );
    assert.ok(
      bouritaSql?.includes("viaf_id = COALESCE(public.people.viaf_id, EXCLUDED.viaf_id)"),
      "Statesmen upsert must preserve existing stored viaf_id"
    );

    // 7. Long street addresses sharing the first 30 sanitized characters receive distinct dossier slugs
    let pDone = false;
    const longAddrClient = {
      from(table) {
        if (table === "places") {
          const chain = {
            order: () => chain,
            range: async () => {
              if (pDone) return { data: [], error: null };
              pDone = true;
              return {
                data: [
                  { id: "plc-city-only", slug: "united-states-washington-d-c", venue: null, city: "Washington, D.C.", country: "United States", place_type: "city" },
                ],
                error: null,
              };
            },
          };
          return { select: () => chain };
        }
        if (table === "venues") {
          let vDone = false;
          const chain = {
            order: () => chain,
            range: async () => {
              if (vDone) return { data: [], error: null };
              vDone = true;
              return {
                data: [
                  { id: "ven-bldg-a", name: "Diplomatic Annex A", address_id: "addr-long-a", latitude: 38.9, longitude: -77.04 },
                  { id: "ven-bldg-b", name: "Diplomatic Annex B", address_id: "addr-long-b", latitude: 38.91, longitude: -77.05 },
                ],
                error: null,
              };
            },
          };
          return { select: () => chain };
        }
        if (table === "addresses") {
          return {
            select: () => ({
              in: async () => ({
                data: [
                  { id: "addr-long-a", city: "Washington, D.C.", country_code: "US", formatted_english: "1600 International Diplomatic Boulevard Building A" },
                  { id: "addr-long-b", city: "Washington, D.C.", country_code: "US", formatted_english: "1600 International Diplomatic Boulevard Building B" },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === "events") {
          const chain = { eq: () => chain, order: () => chain, range: async () => ({ data: [], error: null }) };
          return { select: () => chain };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };
    const longAddrTree = await placesMod.getGeographicHierarchyStrict(longAddrClient);
    assert.equal(longAddrTree.allVenues.length, 2, "City-only row must not create a third VenueNode");
    assert.equal(longAddrTree.allAddresses.length, 2, "Both long addresses must exist");
    assert.notEqual(
      longAddrTree.allAddresses[0].slug,
      longAddrTree.allAddresses[1].slug,
      "Addresses sharing first 30 sanitized characters must receive distinct slugs"
    );

    // 8. Zürich venue dossier includes address_id-matched Community Hall event while keeping the second Community Hall separate
    const zurichDossierClient = {
      from(table) {
        if (table === "places") {
          return { select: () => ({ or: () => ({ maybeSingle: async () => ({ data: null, error: null }) }), order: () => ({ range: async () => ({ data: [], error: null }) }) }) };
        }
        if (table === "venues") {
          const vRows = [
            { id: "ven-zurich-hall-1", name: "Community Hall", address_id: "addr-zh-1", latitude: 47.3769, longitude: 8.5417 },
            { id: "ven-zurich-hall-2", name: "Community Hall", address_id: "addr-zh-2", latitude: 47.38, longitude: 8.55 },
          ];
          return {
            select: () => ({
              or(expr) {
                const m = expr.match(/id\.eq\.([^,]+)/g) || [];
                const ids = m.map((x) => x.replace("id.eq.", ""));
                const hit = vRows.find((r) => ids.includes(r.id)) || null;
                return { maybeSingle: async () => ({ data: hit, error: null }) };
              },
              order() {
                return {
                  range: async (from) => ({ data: from > 0 ? [] : vRows, error: null }),
                };
              },
            }),
          };
        }
        if (table === "addresses") {
          const aRows = [
            { id: "addr-zh-1", city: "Zürich", country_code: "CH", formatted_english: "Bahnhofstrasse 10" },
            { id: "addr-zh-2", city: "Zurich", country_code: "CH", formatted_english: "Limmatquai 42" },
          ];
          return {
            select: () => ({
              eq: (_col, val) => ({ maybeSingle: async () => ({ data: aRows.find((a) => a.id === val) || null, error: null }) }),
              in: async (_col, vals) => ({ data: aRows.filter((a) => vals.includes(a.id)), error: null }),
            }),
          };
        }
        if (table === "events") {
          const eRows = [
            {
              id: "evt-zh-1",
              slug: "evt-zh-1",
              title: "Bahnhofstrasse Community Hall Assembly",
              start_date: "2024-03-10",
              publication_status: "published",
              verification_status: "verified",
              place_id: null,
              venue_id: null,
              address_id: "addr-zh-1",
              city: "Zurich",
              country: "Switzerland",
              venue_name: "Community Hall",
              address: null,
            },
            {
              id: "evt-zh-2",
              slug: "evt-zh-2",
              title: "Limmatquai Community Hall Forum",
              start_date: "2024-04-12",
              publication_status: "published",
              verification_status: "verified",
              place_id: null,
              venue_id: null,
              address_id: "addr-zh-2",
              city: "Zürich",
              country: "Switzerland",
              venue_name: "Community Hall",
              address: "Limmatquai 42",
            },
          ];
          return {
            select: () => {
              let rows = [...eRows];
              const chain = {
                eq(col, val) {
                  rows = rows.filter((r) => r[col] === val);
                  return chain;
                },
                is(col, val) {
                  rows = rows.filter((r) => (val === null ? r[col] == null : r[col] === val));
                  return chain;
                },
                in(col, vals) {
                  rows = rows.filter((r) => vals.includes(r[col]));
                  return chain;
                },
                or() {
                  return chain;
                },
                ilike() {
                  return chain;
                },
                order() {
                  return chain;
                },
                async range(from, to) {
                  const sliced = rows.slice(from, to + 1);
                  return { data: sliced, count: rows.length, error: null };
                },
              };
              return chain;
            },
          };
        }
        const emptyAuxChain = {
          in: () => emptyAuxChain,
          eq: () => emptyAuxChain,
          order: () => emptyAuxChain,
          range: () => emptyAuxChain,
          then: (resolve) => resolve({ data: [], error: null }),
        };
        return { select: () => emptyAuxChain };
      },
    };

    const hall1Dossier = await placesMod.getPlaceBySlug("ven-zurich-hall-1", zurichDossierClient);
    assert.equal(hall1Dossier.error, null);
    assert.deepEqual(
      hall1Dossier.data?.events.map((e) => e.id),
      ["evt-zh-1"],
      "Zürich Community Hall 1 dossier must include its address_id-matched event while excluding Hall 2's event"
    );
    assert.equal(hall1Dossier.data?.events[0]?.venueName, "Community Hall");

    const hall2Dossier = await placesMod.getPlaceBySlug("ven-zurich-hall-2", zurichDossierClient);
    assert.equal(hall2Dossier.error, null);
    assert.deepEqual(
      hall2Dossier.data?.events.map((e) => e.id),
      ["evt-zh-2"],
      "Zürich Community Hall 2 dossier must include only its Limmatquai 42 event"
    );
  });

  await t.test("PR 44 latest review fixes: street symmetry, explicit address mapping, country codes, exact-before-pagination, address merging, resolved geography, incomplete scan status, UI contrast, coincident pins, and data integrity", async (st) => {
    const origDatabaseUrl = process.env.DATABASE_URL;
    const origPostgresUrl = process.env.POSTGRES_URL;
    delete process.env.DATABASE_URL;
    delete process.env.POSTGRES_URL;
    st.after(() => {
      if (origDatabaseUrl !== undefined) {
        process.env.DATABASE_URL = origDatabaseUrl;
      } else {
        delete process.env.DATABASE_URL;
      }
      if (origPostgresUrl !== undefined) {
        process.env.POSTGRES_URL = origPostgresUrl;
      } else {
        delete process.env.POSTGRES_URL;
      }
    });

    const utilsMod = await vite.ssrLoadModule("/lib/rewind/utils.ts");
    const eventsMod = await vite.ssrLoadModule("/lib/rewind/events.ts");
    const placesMod = await vite.ssrLoadModule("/lib/rewind/places.ts");
    const mapMod = await vite.ssrLoadModule("/components/rewind/MapGraphic.tsx");
    const evidenceMod = await vite.ssrLoadModule("/lib/evidence-service.ts");
    const { getRelationalStore } = await vite.ssrLoadModule("/lib/db/client.ts");

    // 1. Bare street matches locality-suffixed target symmetrically while keeping street numbers & distinct names separate
    assert.equal(
      utilsMod.matchesStreetAddressIdentity("10 Downing Street", "10 Downing Street, London, United Kingdom"),
      true
    );
    assert.equal(
      utilsMod.matchesStreetAddressIdentity("10 Downing Street, London, United Kingdom", "10 Downing Street"),
      true
    );
    assert.equal(
      utilsMod.matchesStreetAddressIdentity("110 Downing Street", "10 Downing Street, London, United Kingdom"),
      false
    );
    assert.equal(
      utilsMod.matchesStreetAddressIdentity("10 High Street West", "10 High Street"),
      false
    );

    // 2. mapDatabaseEvent resolves explicit address_id text separately from venue's linked address
    const testPlacesMap = new Map([
      ["ven-a", { venue: "Venue A", city: "London", country: "United Kingdom", streetAddress: "Address A Street" }],
      ["addr-b", { venue: undefined, city: "London", country: "United Kingdom", streetAddress: "Address B Boulevard", isAddressFallback: true }],
      ["addr-blank", { venue: undefined, city: "London", country: "United Kingdom", streetAddress: "   ", isAddressFallback: true }],
    ]);
    const mappedExplicitAddr = eventsMod.mapDatabaseEvent(
      { id: "evt-explicit-b", title: "Event at B", start_date: "2024-01-01", venue_id: "ven-a", address_id: "addr-b", address: null },
      testPlacesMap
    );
    assert.equal(mappedExplicitAddr.venueName, "Venue A");
    assert.equal(mappedExplicitAddr.addressId, "addr-b");
    assert.equal(mappedExplicitAddr.address, "Address B Boulevard");

    const mappedBlankAddrFallback = eventsMod.mapDatabaseEvent(
      { id: "evt-explicit-blank", title: "Event blank", start_date: "2024-01-01", venue_id: "ven-a", address_id: "addr-blank", address: "Legacy Row Street" },
      testPlacesMap
    );
    assert.equal(mappedBlankAddrFallback.address, "Legacy Row Street");

    // 3. getCountryMatchVariants includes UK and USA alongside GB and US
    const ukVariants = placesMod.getCountryMatchVariants("United Kingdom");
    assert.ok(ukVariants.includes("UK"), "United Kingdom variants must include UK");
    assert.ok(ukVariants.includes("GB"), "United Kingdom variants must include GB");
    const usVariants = placesMod.getCountryMatchVariants("United States");
    assert.ok(usVariants.includes("USA"), "United States variants must include USA");
    assert.ok(usVariants.includes("US"), "United States variants must include US");

    // 4. Exact-before-pagination: 500 newer false-positive prefix matches must trigger batch 2 and still surface the exact match on page 1
    const candidateSqlRows = [
      ...Array.from({ length: 500 }, (_, idx) => ({
        id: `evt-west-${idx}`,
        slug: `evt-west-${idx}`,
        title: `West Event ${idx}`,
        start_date: "2025-02-01",
        publication_status: "published",
        verification_status: "verified",
        address: "10 High Street West",
        city: "London",
        country: "UK",
        address_id: null,
      })),
      {
        id: "evt-exact-high-st",
        slug: "evt-exact-high-st",
        title: "Exact 10 High Street Event",
        start_date: "2024-01-01",
        publication_status: "published",
        verification_status: "verified",
        address: "10 High Street",
        city: "London",
        country: "UK",
        address_id: null,
      },
    ];
    const rangeRequests = [];
    const paginatedPrefixClient = {
      from(table) {
        if (table === "events") {
          const state = { from: 0, to: 99 };
          const chain = {
            select: () => chain,
            eq: () => chain,
            is: () => chain,
            in: () => chain,
            or: () => chain,
            ilike: () => chain,
            order: () => chain,
            range: async (from, to) => {
              state.from = from;
              state.to = to;
              rangeRequests.push([from, to]);
              return {
                data: candidateSqlRows.slice(state.from, state.to + 1),
                count: candidateSqlRows.length,
                error: null,
              };
            },
          };
          return chain;
        }
        const emptyChain = {
          select: () => emptyChain,
          in: () => emptyChain,
          eq: () => emptyChain,
          order: () => emptyChain,
          range: () => emptyChain,
          then: (resolve) => resolve({ data: [], error: null }),
        };
        return emptyChain;
      },
    };
    const exactPage1 = await eventsMod.getEvents(
      {
        legacyAddressQuery: { streetAddress: "10 High Street", city: "London", country: "United Kingdom" },
        page: 1,
        limit: 100,
      },
      paginatedPrefixClient
    );
    assert.equal(exactPage1.error, null);
    assert.ok(rangeRequests.length >= 2, `Expected at least 2 SQL range requests across 501 candidates, got ${rangeRequests.length}`);
    assert.equal(exactPage1.count, 1, "Exact match count must exclude 10 High Street West");
    assert.equal(exactPage1.totalPages, 1);
    assert.deepEqual(
      exactPage1.data.map((e) => e.id),
      ["evt-exact-high-st"],
      "Exact match after 500 false-positive SQL candidates must still be returned on page 1"
    );

    // 5. Street-label and formatted-address sharing an addressId merge into a single AddressNode, while distinct numbers stay separate
    let mergePlacesDone = false;
    let mergeVenuesDone = false;
    let mergeEventsDone = false;
    const mergedAddrClient = {
      from(table) {
        if (table === "places") {
          const chain = {
            order: () => chain,
            range: async () => {
              if (mergePlacesDone) return { data: [], error: null };
              mergePlacesDone = true;
              return { data: [], error: null };
            },
          };
          return { select: () => chain };
        }
        if (table === "venues") {
          const chain = {
            order: () => chain,
            range: async () => {
              if (mergeVenuesDone) return { data: [], error: null };
              mergeVenuesDone = true;
              return {
                data: [
                  { id: "ven-us-washington-d-c-the-white-house", name: "The White House", address_id: "addr-wh-1", latitude: 38.8977, longitude: -77.0365 },
                  { id: "ven-uk-london-number-10", name: "10 Downing Street Residence", address_id: "addr-10-ds", latitude: 51.5034, longitude: -0.1276 },
                  { id: "ven-uk-london-number-110", name: "110 Downing Office", address_id: "addr-110-ds", latitude: 51.504, longitude: -0.128 },
                ],
                error: null,
              };
            },
          };
          return { select: () => chain };
        }
        if (table === "addresses") {
          return {
            select: () => ({
              in: async () => ({
                data: [
                  { id: "addr-wh-1", city: "Washington, D.C.", country_code: "US", formatted_english: "1600 Pennsylvania Avenue NW, Washington, D.C., United States" },
                  { id: "addr-10-ds", city: "London", country_code: "GB", formatted_english: "10 Downing Street, London, United Kingdom" },
                  { id: "addr-110-ds", city: "London", country_code: "GB", formatted_english: "110 Downing Street, London, United Kingdom" },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === "events") {
          const chain = {
            eq: () => chain,
            order: () => chain,
            range: async () => {
              if (mergeEventsDone) return { data: [], error: null };
              mergeEventsDone = true;
              return {
                data: [
                  {
                    id: "evt-wh-by-id",
                    slug: "evt-wh-by-id",
                    venue_id: "ven-us-washington-d-c-the-white-house",
                    address_id: "addr-wh-1",
                    city: "Washington, D.C.",
                    country: "United States",
                  },
                  {
                    id: "evt-wh-bare-legacy",
                    slug: "evt-wh-bare-legacy",
                    venue_id: null,
                    address_id: null,
                    address: "1600 Pennsylvania Avenue NW",
                    city: "Washington, D.C.",
                    country: "United States",
                  },
                  {
                    id: "evt-london-venue-paris-addr",
                    slug: "evt-london-venue-paris-addr",
                    venue_id: "ven-uk-london-number-10",
                    address_id: "addr-paris-override",
                    city: "London",
                    country: "United Kingdom",
                  },
                ],
                error: null,
              };
            },
          };
          return { select: () => chain };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };
    // Provide addr-paris-override via a second addresses lookup wrapper
    const geoMismatchClient = {
      from(table) {
        if (table === "addresses") {
          return {
            select: () => ({
              in: async (_col, ids) => {
                const all = [
                  { id: "addr-wh-1", city: "Washington, D.C.", country_code: "US", formatted_english: "1600 Pennsylvania Avenue NW, Washington, D.C., United States" },
                  { id: "addr-10-ds", city: "London", country_code: "GB", formatted_english: "10 Downing Street, London, United Kingdom" },
                  { id: "addr-110-ds", city: "London", country_code: "GB", formatted_english: "110 Downing Street, London, United Kingdom" },
                  { id: "addr-paris-override", city: "Paris", country_code: "FR", formatted_english: "55 Rue du Faubourg Saint-Honoré, Paris, France" },
                ];
                return { data: all.filter((a) => ids.includes(a.id)), error: null };
              },
            }),
          };
        }
        return mergedAddrClient.from(table);
      },
    };
    const mergedTree = await placesMod.getGeographicHierarchyStrict(geoMismatchClient);
    const paNodes = mergedTree.allAddresses.filter((a) => a.addressIds?.includes("addr-wh-1"));
    assert.equal(paNodes.length, 1, "Street-label and formatted-address sharing addr-wh-1 must merge into a single AddressNode");
    assert.ok(paNodes[0].eventIds?.includes("evt-wh-by-id"));
    assert.ok(
      paNodes[0].eventIds?.includes("evt-wh-bare-legacy"),
      "ID-less bare-street event in Washington, D.C. must merge into the addr-wh-1 AddressNode"
    );
    const ds10 = mergedTree.allAddresses.find((a) => a.addressIds?.includes("addr-10-ds"));
    const ds110 = mergedTree.allAddresses.find((a) => a.addressIds?.includes("addr-110-ds"));
    assert.ok(ds10 && ds110 && ds10.id !== ds110.id, "10 vs 110 Downing Street must remain separate AddressNodes");

    // 6. Resolved event geography determines city/country membership (London venue + Paris address belongs to Paris/France, not London/UK)
    const londonCityNode = mergedTree.allCities.find((c) => c.name === "London");
    const ukCountryNode = mergedTree.allCountries.find((c) => c.name === "United Kingdom");
    const parisCityNode = mergedTree.allCities.find((c) => c.name === "Paris");
    const franceCountryNode = mergedTree.allCountries.find((c) => c.name === "France");
    assert.ok(!londonCityNode?.eventIds?.includes("evt-london-venue-paris-addr"), "London city node must exclude Paris-addressed event");
    assert.ok(!ukCountryNode?.eventIds?.includes("evt-london-venue-paris-addr"), "UK country node must exclude Paris-addressed event");
    assert.ok(parisCityNode?.eventIds?.includes("evt-london-venue-paris-addr"), "Paris city node must include Paris-addressed event");
    assert.ok(franceCountryNode?.eventIds?.includes("evt-london-venue-paris-addr"), "France country node must include Paris-addressed event");
    const londonVenueNode = mergedTree.allVenues.find((v) => v.id === "ven-uk-london-number-10");
    assert.ok(londonVenueNode?.eventIds?.includes("evt-london-venue-paris-addr"), "London venue node must still retain its explicitly linked event");

    // 7. getPlaceBySlug propagates incomplete hierarchy status instead of returning partial dossier or false 404
    const incompleteClient = {
      from(table) {
        const emptyQuery = {
          order: () => emptyQuery,
          range: async () => ({ data: [], error: null }),
        };
        const emptyMaybe = {
          or: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          order: () => emptyQuery,
          eq: () => ({ order: () => ({ range: async () => ({ data: null, error: new Error("Primary scan failed") }) }) }),
        };
        if (table === "events") {
          const fallbackQuery = {
            eq() { return fallbackQuery; },
            order() { return fallbackQuery; },
            range: async () => ({ data: null, error: new Error("Fallback scan failed") }),
          };
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  range: async () => ({ data: null, error: new Error("Primary scan failed") }),
                }),
              }),
              order: () => fallbackQuery,
              in: () => fallbackQuery,
            }),
          };
        }
        return { select: () => emptyMaybe };
      },
    };
    // Simulate incomplete scan when fallback hits page error by injecting via getGeographicHierarchyStrict check:
    // Primary scan fails AND fallback events table query fails -> hierarchy.error is set and propagated
    const partialRes = await placesMod.getPlaceBySlug("united-kingdom", incompleteClient);
    assert.equal(partialRes.data, null);
    assert.match(String(partialRes.error), /Fallback scan failed/, "Incomplete hierarchy scan must propagate the fallback events query error rather than failing on a missing .order() method");

    // 8. UI checks: PlacesExplorer hides tree actions in Full Map; globals.css uses light contrast on place dossier headings; MapGraphic separates coincident pins
    const placesExplorerSrc = fs.readFileSync(path.join(process.cwd(), "components/rewind/PlacesExplorer.tsx"), "utf8");
    assert.match(
      placesExplorerSrc,
      /mapLayout !== "map" && activeTab === "tree"/,
      "PlacesExplorer must hide Expand/Collapse All tree controls in Full Map mode"
    );
    const globalsCss = fs.readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
    assert.match(globalsCss, /\.section-title-wrap h2\s*\{[^}]*color:\s*var\(--text-primary,\s*#f8fafc\)/);
    assert.match(globalsCss, /\.section-subtitle\s*\{[^}]*color:\s*var\(--text-secondary,\s*#cbd5e1\)/);

    const mapGraphicSrc = fs.readFileSync(path.join(process.cwd(), "components/rewind/MapGraphic.tsx"), "utf8");
    assert.match(mapGraphicSrc, /key=\{c\.clusterKey\}/, "SVG map pins must key by full clusterKey rather than coordinates alone");
    const [dx0, dy0] = mapMod.computeCoincidentPinOffset(0, 2, 22);
    const [dx1, dy1] = mapMod.computeCoincidentPinOffset(1, 2, 22);
    assert.notEqual(dx0, dx1, "Coincident map pins must receive distinct horizontal offsets so both remain reachable");
    assert.equal(dy0, 0);
    assert.equal(dy1, 0);

    // 9. Data integrity checks: sync-corpus, generate-enrichment-sql, purge-delegation-placeholders, and evidence-service
    const syncSrc = fs.readFileSync(path.join(process.cwd(), "scripts/sync-corpus-to-supabase.ts"), "utf8");
    assert.match(
      syncSrc,
      /existingPublicationStatus && existingPublicationStatus !== "published"\s*\?\s*existingPublicationStatus/,
      "Corpus sync must preserve existing non-published publicationStatus decisions"
    );
    assert.match(
      syncSrc,
      /const existingIdForSlug = existingPlacesMap\.get\(placeSlug\);\s*\n\s*const placeId = existingIdForSlug \|\| `plc-\$\{placeSlug\}`;/g,
      "Corpus sync event pass must resolve placeId through existingPlacesMap"
    );
    assert.match(
      syncSrc,
      /COALESCE\(public\.events\.venue_id,\s*\$\{venueId\}\)/,
      "Corpus sync must preserve existing curated venue_id links on conflict"
    );

    const enrichSql = generateAllEnrichmentSql();
    const sampleEvtSql = enrichSql.eventsSql.find((s) => s.includes("venue_id = COALESCE(venue_id,"));
    assert.ok(sampleEvtSql, "Enrichment SQL must preserve existing curated venue_id via COALESCE");
    assert.ok(!enrichSql.eventsSql.some((s) => s.includes("address_id = NULL")), "Enrichment SQL must never clear existing curated address_id on conflict");
    const sampleStatesmanSql = enrichSql.peopleSql.find((s) => s.includes("publication_status = CASE"));
    assert.ok(
      sampleStatesmanSql?.includes("public.people.publication_status <> 'published'"),
      "Enrichment SQL must preserve non-published (draft/provisional/staging/withdrawn/archived) statuses"
    );

    const purgeSrc = fs.readFileSync(path.join(process.cwd(), "scripts/purge-delegation-placeholders.mjs"), "utf8");
    assert.ok(purgeSrc.includes("isEligibleDelegationPlaceholder"), "Delegation archival script must re-check placeholder eligibility after conflicts");
    assert.ok(purgeSrc.includes("refusing unaudited direct archival"), "Archival must require the audited RPC and never fall back to an unaudited direct UPDATE");
    assert.ok(!purgeSrc.includes('.from("people")\n              .update('), "Archival must not issue direct people UPDATEs");
    const migrationSql = fs.readFileSync(
      path.join(process.cwd(), "supabase/migrations/20260904120000_archive_delegation_placeholder_rpc.sql"),
      "utf8"
    );
    assert.ok(
      (migrationSql.includes("AND p.birth_date IS NULL") || migrationSql.includes("AND birth_date IS NULL")) &&
        (migrationSql.includes("AND p.wikidata_id IS NULL") || migrationSql.includes("AND wikidata_id IS NULL"))
    );

    const validHash = crypto.createHash("sha256").update("official-transcript-body").digest("hex");
    assert.equal(
      evidenceMod.isQualifyingPrimaryVerificationSource(
        {
          id: "src-tier-a-verified",
          tier: "tier-a",
          sourceType: "official-transcript",
          url: "https://example.gov/transcript/1",
        },
        [
          {
            sourceId: "src-tier-a-verified",
            url: "https://example.gov/transcript/1",
            sha256: validHash,
            httpStatus: 200,
            rawContent: "official-transcript-body",
            fetchProvenance: "verified-http-fetch",
          },
        ]
      ),
      true
    );
    assert.equal(
      evidenceMod.isQualifyingPrimaryVerificationSource(
        {
          id: "src-tier-a-legacy-unverified",
          tier: "tier-a",
          sourceType: "official-transcript",
          url: "https://example.gov/transcript/legacy",
        },
        [
          {
            sourceId: "src-tier-a-legacy-unverified",
            url: "https://example.gov/transcript/legacy",
            sha256: validHash,
            httpStatus: 200,
            rawContent: "official-transcript-body",
            fetchProvenance: "legacy-unverified",
          },
        ]
      ),
      false,
      "Legacy-unverified fetch records must not establish locator verification"
    );
    assert.equal(
      evidenceMod.isQualifyingPrimaryVerificationSource({
        id: "src-tier-a-unverified",
        tier: "tier-a",
        sourceType: "official-transcript",
        url: "https://example.gov/transcript/1",
      }),
      false,
      "Tier-A sources with an unverified locator (no sourceFetches verification record) must not receive verified status"
    );
    assert.equal(
      evidenceMod.isQualifyingPrimaryVerificationSource(
        {
          tier: "tier-b",
          sourceType: "contemporary-news-report",
          url: "https://example.com/article",
        },
        [
          {
            url: "https://example.com/article",
            sha256: validHash,
            httpStatus: 200,
            fetchProvenance: "verified-http-fetch",
          },
        ]
      ),
      false,
      "Tier-B secondary sources must not receive verified status"
    );
    assert.equal(
      evidenceMod.isQualifyingPrimaryVerificationSource({
        tier: "tier-a",
        sourceType: "official-transcript",
        url: null,
        archiveUrl: null,
      }),
      false,
      "Tier-A sources lacking a verified locator must not receive verified status"
    );

    const store = getRelationalStore();
    const tierBCandId = `cand-tier-b-${Date.now()}`;
    store.sources.push({
      id: "src-tier-b-test",
      title: "Newspaper Dispatch",
      publisher: "Press Wire",
      sourceType: "contemporary-news-report",
      tier: "tier-b",
      url: "https://example.com/wire",
      classification: "secondary",
      trustScore: 0.75,
    });
    store.candidateEvents.push({
      id: tierBCandId,
      fingerprint: `fp_tier_b_${Date.now()}`,
      rawExtraction: JSON.stringify({
        title: "Press Report Candidate",
        summary: "Reported by secondary press",
        startDate: "2024-03-10",
        eventType: "statement",
        sourceId: "src-tier-b-test",
      }),
      suggestedTitle: "Press Report Candidate",
      suggestedDate: "2024-03-10",
      suggestedPlace: "Geneva",
      suggestedParticipants: JSON.stringify([]),
      primarySourceTier: "tier-b",
      assignedLane: "human-review",
      duplicateMatchId: null,
      duplicateSimilarity: 0,
      status: "pending",
      rejectionReason: null,
      createdAt: new Date(),
    });
    const tierBApprove = await evidenceMod.approveCandidate(tierBCandId, "Senior Editor");
    assert.equal(tierBApprove.success, true);
    const approvedTierBEvt = store.events.find((e) => e.id === tierBApprove.eventId);
    assert.equal(approvedTierBEvt?.verificationStatus, "provisional", "Tier-B approval must remain provisional until primary Tier-A source with verified locator is attached");

    // 10. Follow-up review & architecture regressions
    // 10a. MapGraphic catalog-venue pins group by EventRecord.id in both SVG & WebGL renderers
    assert.match(mapGraphicSrc, /pt\.e\.pointType === "catalog-venue"[\s\S]*?_catalog_\$\{pt\.e\.id\}/);
    assert.match(mapGraphicSrc, /p\.pointType === "catalog-venue"[\s\S]*?_catalog_\$\{p\.id\}/);

    // 10b. Street address sub-unit normalization & strict matching
    assert.equal(utilsMod.matchesStreetAddressIdentity("10 High Street", "10 High Street, Suite 2"), false);
    assert.equal(utilsMod.matchesStreetAddressIdentity("10 High Street, Suite 2", "10 High Street"), false);
    assert.equal(utilsMod.matchesStreetAddressIdentity("10 High Street, # 4B", "10 High Street"), false);
    assert.equal(utilsMod.matchesStreetAddressIdentity("10 High Street, # 4B", "10 High Street, # 4B, London"), true);
    assert.equal(
      utilsMod.matchesStreetAddressIdentity("10 High Street, Floor 2, Room 201", "10 High Street, Floor 2, Room 202"),
      false
    );
    assert.equal(
      utilsMod.matchesStreetAddressIdentity(
        "10 High Street, Floor 2, Room 201",
        "10 High Street, Floor 2, Room 201, London"
      ),
      true
    );

    // 10c. streetPatternClauses whitespace-flexible SQL filter admits internal spaces (including comma-suffixed) & excludes 110 High Street
    let capturedOrExpr = "";
    let sqlSelectedIds = [];
    const wsCandidateRows = [
      {
        id: "evt-ws-1",
        slug: "evt-ws-1",
        title: "Whitespace Match",
        start_date: "2024-01-01",
        publication_status: "published",
        verification_status: "verified",
        address: "10  High Street",
        city: "London",
        country: "UK",
        address_id: null,
      },
      {
        id: "evt-ws-comma",
        slug: "evt-ws-comma",
        title: "Whitespace Comma Match",
        start_date: "2024-01-01",
        publication_status: "published",
        verification_status: "verified",
        address: "10  High Street, London",
        city: "London",
        country: "UK",
        address_id: null,
      },
      {
        id: "evt-110-excluded",
        slug: "evt-110-excluded",
        title: "Excluded 110",
        start_date: "2024-01-01",
        publication_status: "published",
        verification_status: "verified",
        address: "110 High Street",
        city: "London",
        country: "UK",
        address_id: null,
      },
    ];
    const wsMockClient = {
      from(table) {
        if (table === "events") {
          const chain = {
            select: () => chain,
            eq: () => chain,
            is: () => chain,
            in: () => chain,
            ilike: () => chain,
            or: (expr) => {
              if (expr.includes("address.ilike")) capturedOrExpr = expr;
              return chain;
            },
            order: () => chain,
            range: async () => {
              const clauses = Array.from(capturedOrExpr.matchAll(/address\.ilike\."([^"]+)"/g)).map((m) => m[1]);
              const matched = clauses.length
                ? wsCandidateRows.filter((row) =>
                  clauses.some((pat) => {
                    const regexStr =
                      "^" +
                      pat
                        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
                        .replace(/%/g, ".*")
                        .replace(/_/g, ".") +
                      "$";
                    return new RegExp(regexStr, "i").test(row.address || "");
                  })
                )
                : wsCandidateRows;
              sqlSelectedIds = matched.map((row) => row.id);
              return {
                data: matched,
                count: matched.length,
                error: null,
              };
            },
          };
          return chain;
        }
        const emptyChain = {
          select: () => emptyChain,
          in: () => emptyChain,
          eq: () => emptyChain,
          order: () => emptyChain,
          range: () => emptyChain,
          then: (resolve) => resolve({ data: [], error: null }),
        };
        return emptyChain;
      },
    };
    const wsEvents = await eventsMod.getEvents(
      { legacyAddressQuery: { streetAddress: "10 High Street", city: "London", country: "United Kingdom" } },
      wsMockClient
    );
    assert.ok(capturedOrExpr.includes("10%High%Street"), "SQL pattern must use whitespace-flexible tokens");
    assert.ok(!capturedOrExpr.includes('"%10'), "SQL pattern must not add a leading wildcard");
    assert.deepEqual(sqlSelectedIds, ["evt-ws-1", "evt-ws-comma"]);
    assert.deepEqual(wsEvents.data.map((e) => e.id), ["evt-ws-1", "evt-ws-comma"]);

    // 10d. mapDatabaseEvent & getEventBySlug resolve explicit address geography independently from venue identity
    const geoSepMap = new Map([
      ["ven-uk", { venue: "10 Downing Street", city: "London", country: "United Kingdom", streetAddress: "10 Downing Street", latitude: 51.5034, longitude: -0.1276 }],
      ["addr-fr", { venue: undefined, city: "Paris", country: "France", streetAddress: "55 Rue du Faubourg Saint-Honore", isAddressFallback: true, latitude: 48.8704, longitude: 2.3168 }],
      ["addr-empty-geo", { venue: undefined, city: "Unknown", country: "Unknown", streetAddress: "10 Downing Street Annex", isAddressFallback: true, latitude: null, longitude: null }],
      ["addr-fr-country-only", { venue: undefined, city: "Unknown", country: "France", streetAddress: "Rue Inconnue", isAddressFallback: true, latitude: null, longitude: null }],
    ]);
    const evtExplicitGeo = eventsMod.mapDatabaseEvent(
      { id: "evt-geo-sep", title: "Separated Geo", start_date: "2024-01-01", venue_id: "ven-uk", address_id: "addr-fr" },
      geoSepMap
    );
    assert.equal(evtExplicitGeo.venueName, "10 Downing Street");
    assert.equal(evtExplicitGeo.city, "Paris");
    assert.equal(evtExplicitGeo.country, "France");
    assert.equal(evtExplicitGeo.latitude, 48.8704);
    assert.equal(evtExplicitGeo.longitude, 2.3168);

    const evtFallbackVenueGeo = eventsMod.mapDatabaseEvent(
      { id: "evt-geo-ven", title: "Venue Geo Fallback", start_date: "2024-01-01", venue_id: "ven-uk", address_id: "addr-empty-geo" },
      geoSepMap
    );
    assert.equal(evtFallbackVenueGeo.venueName, "10 Downing Street");
    assert.equal(evtFallbackVenueGeo.city, "London");
    assert.equal(evtFallbackVenueGeo.latitude, 51.5034);

    const evtCountryOnlyOverride = eventsMod.mapDatabaseEvent(
      { id: "evt-geo-fr-only", title: "Country Only Override", start_date: "2024-01-01", venue_id: "ven-uk", address_id: "addr-fr-country-only" },
      geoSepMap
    );
    assert.equal(evtCountryOnlyOverride.country, "France");
    assert.equal(evtCountryOnlyOverride.city, "Unknown");
    assert.notEqual(evtCountryOnlyOverride.latitude, 51.5034);
    assert.notEqual(evtCountryOnlyOverride.longitude, -0.1276);

    // 10e. getEventBySlug hydrates retained address_id alongside venue_id
    const slugHydrateClient = {
      from(table) {
        if (table === "events") {
          const chain = {
            select: () => chain,
            eq: () => chain,
            maybeSingle: async () => ({
              data: {
                id: "evt-slug-geo",
                slug: "evt-slug-geo",
                title: "Slug Retained Address",
                start_date: "2024-05-01",
                publication_status: "published",
                verification_status: "verified",
                venue_id: "ven-uk",
                address_id: "addr-fr",
              },
              error: null,
            }),
          };
          return chain;
        }
        if (table === "venues") {
          const chain = {
            select: () => chain,
            eq: () => chain,
            maybeSingle: async () => ({
              data: { name: "10 Downing Street", address_id: "addr-uk", latitude: 51.5034, longitude: -0.1276 },
              error: null,
            }),
          };
          return chain;
        }
        if (table === "addresses") {
          return {
            select: () => ({
              eq: (_col, val) => ({
                maybeSingle: async () => ({
                  data:
                    val === "addr-fr"
                      ? { id: "addr-fr", city: "Paris", country_code: "FR", latitude: 48.8704, longitude: 2.3168, formatted_english: "55 Rue du Faubourg Saint-Honore" }
                      : { id: "addr-uk", city: "London", country_code: "GB", latitude: 51.5034, longitude: -0.1276, formatted_english: "10 Downing Street" },
                  error: null,
                }),
              }),
            }),
          };
        }
        const emptyChain = {
          select: () => emptyChain,
          eq: () => emptyChain,
          in: () => emptyChain,
          or: () => emptyChain,
          order: () => emptyChain,
          range: () => emptyChain,
          then: (resolve) => resolve({ data: [], error: null }),
        };
        return emptyChain;
      },
    };
    const slugEventRes = await eventsMod.getEventBySlug("evt-slug-geo", slugHydrateClient);
    assert.equal(slugEventRes.error, null);
    assert.equal(slugEventRes.data?.venueName, "10 Downing Street");
    assert.equal(slugEventRes.data?.city, "Paris");
    assert.equal(slugEventRes.data?.country, "France");
    assert.equal(slugEventRes.data?.address, "55 Rue du Faubourg Saint-Honore");
    assert.equal(slugEventRes.data?.latitude, 48.8704);

    // 10f. places.ts: recorded address street wins over gazetteer; explicit addressId isolates from other address nodes; Annex preserved
    let recPlacesDone = false;
    let recVenuesDone = false;
    let recEventsDone = false;
    const recordedAddrClient = {
      from(table) {
        if (table === "places") {
          const chain = {
            order: () => chain,
            range: async () => {
              if (recPlacesDone) return { data: [], error: null };
              recPlacesDone = true;
              return { data: [], error: null };
            },
          };
          return { select: () => chain };
        }
        if (table === "venues") {
          const chain = {
            order: () => chain,
            range: async () => {
              if (recVenuesDone) return { data: [], error: null };
              recVenuesDone = true;
              return {
                data: [
                  { id: "ven-us-washington-d-c-the-white-house", name: "The White House", address_id: "addr-custom-wh", latitude: 38.8977, longitude: -77.0365 },
                ],
                error: null,
              };
            },
          };
          return { select: () => chain };
        }
        if (table === "addresses") {
          return {
            select: () => ({
              in: async (_col, ids) => {
                const all = [
                  { id: "addr-custom-wh", city: "Washington, D.C.", country_code: "US", formatted_english: "1700 Custom Annex, Washington, D.C., United States" },
                  { id: "addr-other-same-text", city: "Washington, D.C.", country_code: "US", formatted_english: "1700 Custom Annex, Washington, D.C., United States" },
                ];
                return { data: all.filter((a) => ids.includes(a.id)), error: null };
              },
            }),
          };
        }
        if (table === "events") {
          const chain = {
            eq: () => chain,
            order: () => chain,
            range: async () => {
              if (recEventsDone) return { data: [], error: null };
              recEventsDone = true;
              return {
                data: [
                  {
                    id: "evt-addr-a",
                    slug: "evt-addr-a",
                    venue_id: "ven-us-washington-d-c-the-white-house",
                    address_id: "addr-custom-wh",
                    city: "Washington, D.C.",
                    country: "United States",
                  },
                  {
                    id: "evt-addr-b",
                    slug: "evt-addr-b",
                    venue_id: "ven-us-washington-d-c-the-white-house",
                    address_id: "addr-other-same-text",
                    city: "Washington, D.C.",
                    country: "United States",
                  },
                ],
                error: null,
              };
            },
          };
          return { select: () => chain };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };
    const recordedTree = await placesMod.getGeographicHierarchyStrict(recordedAddrClient);
    const addrNodeA = recordedTree.allAddresses.find((a) => a.addressIds?.includes("addr-custom-wh"));
    assert.ok(addrNodeA, "Recorded addressId must remain indexed under its recorded street");
    assert.equal(addrNodeA.formattedAddress, "1700 Custom Annex");
    assert.ok(!addrNodeA.eventIds?.includes("evt-addr-b"), "Event explicitly linked to addr-other-same-text must not be admitted into addr-custom-wh");

    // 10g. City/country dossier hydrates resolvedEventIdSet directly without paginated geography scans
    let geoQueryExecuted = false;
    let cityPlacesScanDone = false;
    let cityEventsScanDone = false;
    const parisEventRow = {
      id: "evt-paris-only",
      slug: "evt-paris-only",
      title: "Paris Event",
      start_date: "2024-06-01",
      publication_status: "published",
      verification_status: "verified",
      city: "Paris",
      country: "France",
    };
    const cityHydrateClient = {
      from(table) {
        if (table === "places") {
          const chain = {
            or: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
            order: () => chain,
            range: async () => {
              if (cityPlacesScanDone) return { data: [], error: null };
              cityPlacesScanDone = true;
              return {
                data: [
                  {
                    id: "plc-paris-city",
                    slug: "paris-city-row",
                    venue: "Paris",
                    city: "Paris",
                    country: "France",
                    place_type: "city",
                  },
                  {
                    id: "plc-iceland-country",
                    slug: "iceland-country-row",
                    venue: "Iceland",
                    city: "Unknown",
                    country: "Iceland",
                    place_type: "country",
                  },
                ],
                error: null,
              };
            },
          };
          return { select: () => chain };
        }
        if (table === "venues") {
          const chain = {
            or: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
            order: () => chain,
            range: async () => ({ data: [], error: null }),
          };
          return { select: () => chain };
        }
        if (table === "events") {
          const state = { hasInIds: false, hasGeoFilter: false, idVals: [], rangeFrom: null, rangeTo: null };
          const chain = {
            select: () => chain,
            eq: (col) => {
              if (col === "country" || col === "city") state.hasGeoFilter = true;
              return chain;
            },
            in: (col, vals) => {
              if (col === "id") {
                state.hasInIds = true;
                state.idVals = vals;
              } else if (col === "country" || col === "city") {
                state.hasGeoFilter = true;
              }
              return chain;
            },
            ilike: () => {
              state.hasGeoFilter = true;
              return chain;
            },
            or: () => {
              state.hasGeoFilter = true;
              return chain;
            },
            order: () => chain,
            range: async (from, to) => {
              if (state.hasGeoFilter) geoQueryExecuted = true;
              if (state.hasInIds) {
                const matched = [parisEventRow].filter((r) => state.idVals.includes(r.id));
                return { data: matched.slice(from, to + 1), error: null };
              }
              if (cityEventsScanDone) return { data: [], error: null };
              cityEventsScanDone = true;
              return {
                data: [parisEventRow],
                error: null,
              };
            },
            then: (resolve) => {
              if (state.hasGeoFilter) geoQueryExecuted = true;
              const rows = state.hasInIds
                ? [parisEventRow].filter((r) => state.idVals.includes(r.id))
                : [];
              resolve({ data: rows, error: null });
            },
          };
          return chain;
        }
        const emptyChain = {
          select: () => emptyChain,
          in: () => emptyChain,
          eq: () => emptyChain,
          or: () => emptyChain,
          order: () => emptyChain,
          range: () => emptyChain,
          then: (resolve) => resolve({ data: [], error: null }),
        };
        return emptyChain;
      },
    };
    geoQueryExecuted = false;
    const parisDossier = await placesMod.getPlaceBySlug("france-paris", cityHydrateClient);
    assert.equal(parisDossier.error, null);
    assert.equal(geoQueryExecuted, false, "City dossier with resolvedEventIdSet must hydrate IDs directly without geography scan");
    assert.deepEqual(parisDossier.data?.events.map((e) => e.id), ["evt-paris-only"]);
    cityPlacesScanDone = false;
    cityEventsScanDone = false;
    geoQueryExecuted = false;
    const emptyIcelandDossier = await placesMod.getPlaceBySlug("iceland", cityHydrateClient);
    assert.equal(emptyIcelandDossier.error, null);
    assert.deepEqual(emptyIcelandDossier.data?.events, []);
    assert.equal(geoQueryExecuted, false, "Empty resolvedEventIdSet must return no events without scanning geography");

    // 10h. Purge script & SQL migration require tightened classification + primary_role eligibility (never matching NULL/NULL)
    assert.ok(purgeSrc.includes("isSyntheticName && hasNonPersonMetadata && lacksBiographicalIdentifiers"));
    assert.ok(purgeSrc.includes("p.primary_role.trim()") && purgeSrc.includes('trimmedRole === ""'));
    assert.ok(migrationSql.includes("p.classification IN ('delegation', 'entity')"));
    assert.ok(
      migrationSql.includes("p.classification IS NULL") &&
        migrationSql.includes("pg_catalog.regexp_replace(COALESCE(p.primary_role, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g') IN ('Delegation', 'Official Delegation')")
    );

    // 10i. Corpus sync & enrichment SQL preserve curated venue address_id (clearing mobile vessels) and backfill event addresses from persisted venue
    assert.match(syncSrc, /CASE WHEN excluded\.is_mobile_vessel THEN NULL ELSE COALESCE\(public\.venues\.address_id,\s*excluded\.address_id\) END/);
    assert.match(syncSrc, /SELECT v\.address_id FROM public\.venues v WHERE v\.id =/);
    assert.ok(
      enrichSql.venuesSql.some((s) =>
        s.includes("address_id = CASE WHEN EXCLUDED.is_mobile_vessel THEN NULL ELSE COALESCE(public.venues.address_id, EXCLUDED.address_id) END")
      ),
      "Enrichment SQL must clear mobile-vessel address_id and preserve curated fixed-venue address_id"
    );
    assert.ok(
      enrichSql.eventsSql.some(
        (s) =>
          s.includes("CASE WHEN venue_id IS NULL OR venue_id =") &&
          s.includes("COALESCE(address_id, (SELECT v.address_id FROM public.venues v WHERE v.id =") &&
          s.includes("ELSE address_id END")
      ),
      "Enrichment SQL event backfill must pull missing address_id from public.venues only when venue_id matches or is null"
    );

    // 10j. Evidence Review: Tier-A without verified fetch stays provisional; merging verified Tier-A promotes provisional but not disputed
    const unverifiedTierACandId = `cand-tier-a-unverified-${Date.now()}`;
    store.sources.push({
      id: "src-tier-a-unfetched",
      title: "Unfetched Transcript",
      publisher: "State Archive",
      sourceType: "official-transcript",
      tier: "tier-a",
      url: "https://example.gov/unfetched-transcript",
      classification: "primary",
      trustScore: 1.0,
    });
    store.candidateEvents.push({
      id: unverifiedTierACandId,
      fingerprint: `fp_unfetched_${Date.now()}`,
      rawExtraction: JSON.stringify({
        title: "Unfetched Tier-A Candidate",
        summary: "Locator not yet verified via sourceFetches",
        startDate: "2024-04-01",
        eventType: "speech-plenary",
        sourceId: "src-tier-a-unfetched",
      }),
      suggestedTitle: "Unfetched Tier-A Candidate",
      suggestedDate: "2024-04-01",
      suggestedPlace: "London",
      suggestedParticipants: JSON.stringify([]),
      primarySourceTier: "tier-a",
      assignedLane: "human-review",
      duplicateMatchId: null,
      duplicateSimilarity: 0,
      status: "pending",
      rejectionReason: null,
      createdAt: new Date(),
    });
    const unfetchedApprove = await evidenceMod.approveCandidate(unverifiedTierACandId, "Senior Editor");
    assert.equal(unfetchedApprove.success, true);
    const unfetchedEvt = store.events.find((e) => e.id === unfetchedApprove.eventId);
    assert.equal(
      unfetchedEvt?.verificationStatus,
      "provisional",
      "Tier-A candidate without verified sourceFetches record must stay provisional"
    );

    // Now merge a qualifying Tier-A source WITH verified sourceFetches into that provisional event
    store.sources.push({
      id: "src-tier-a-verified-fetch",
      title: "Fetched Official Transcript",
      publisher: "Parliamentary Hansard",
      sourceType: "official-transcript",
      tier: "tier-a",
      url: "https://example.gov/verified-transcript",
      classification: "primary",
      trustScore: 1.0,
    });
    const corroboratingMergeBody = `2024-04-01 ${unfetchedEvt.title} — London. Verified official transcript.`;
    store.sourceFetches.push({
      id: 9901,
      sourceId: "src-tier-a-verified-fetch",
      url: "https://example.gov/verified-transcript",
      sha256: crypto.createHash("sha256").update(corroboratingMergeBody).digest("hex"),
      httpStatus: 200,
      rawContent: corroboratingMergeBody,
      contentType: "text/plain",
      fetchProvenance: "verified-http-fetch",
      fetchedAt: new Date(),
    });
    const promoteMergeCandId = `cand-promote-merge-${Date.now()}`;
    store.candidateEvents.push({
      id: promoteMergeCandId,
      fingerprint: `fp_promote_${Date.now()}`,
      rawExtraction: JSON.stringify({
        title: "Corroborating Verified Transcript",
        summary: "Adds verified Tier-A primary source",
        startDate: "2024-04-01",
        eventType: "speech-plenary",
        sourceId: "src-tier-a-verified-fetch",
      }),
      suggestedTitle: "Corroborating Verified Transcript",
      suggestedDate: "2024-04-01",
      suggestedPlace: "London",
      suggestedParticipants: JSON.stringify([]),
      primarySourceTier: "tier-a",
      assignedLane: "human-review",
      duplicateMatchId: unfetchedEvt.id,
      duplicateSimilarity: 0.92,
      status: "pending",
      rejectionReason: null,
      createdAt: new Date(),
    });
    const promoteMergeRes = await evidenceMod.mergeCandidate(promoteMergeCandId, unfetchedEvt.id, "Senior Editor");
    assert.equal(promoteMergeRes.success, true);
    assert.equal(
      unfetchedEvt?.verificationStatus,
      "verified",
      "Merging a verified Tier-A primary source into a provisional event must promote it to verified"
    );

    // Ensure disputed events remain disputed even when merging a verified Tier-A source
    const disputedEvtId = `evt-disputed-${Date.now()}`;
    store.events.push({
      id: disputedEvtId,
      slug: disputedEvtId,
      parentId: null,
      eventType: "statement",
      title: "Disputed Event",
      summary: "Contested date",
      description: null,
      startDate: "2024-04-02",
      endDate: null,
      temporalPrecision: "exact-day",
      placeId: "plc-london",
      verificationStatus: "disputed",
      confidenceScore: 0.4,
      publicationStatus: "published",
      publicationLane: "human-review",
      significanceScore: 50,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const disputedMergeCandId = `cand-disputed-merge-${Date.now()}`;
    store.candidateEvents.push({
      id: disputedMergeCandId,
      fingerprint: `fp_disputed_${Date.now()}`,
      rawExtraction: JSON.stringify({
        title: "Disputed Event Source",
        summary: "Corroborating source on disputed event",
        startDate: "2024-04-02",
        eventType: "statement",
        sourceId: "src-tier-a-verified-fetch",
      }),
      suggestedTitle: "Disputed Event Source",
      suggestedDate: "2024-04-02",
      suggestedPlace: "London",
      suggestedParticipants: JSON.stringify([]),
      primarySourceTier: "tier-a",
      assignedLane: "human-review",
      duplicateMatchId: disputedEvtId,
      duplicateSimilarity: 0.9,
      status: "pending",
      rejectionReason: null,
      createdAt: new Date(),
    });
    const disputedMergeRes = await evidenceMod.mergeCandidate(disputedMergeCandId, disputedEvtId, "Senior Editor");
    assert.equal(disputedMergeRes.success, true);
    const disputedEvtAfter = store.events.find((e) => e.id === disputedEvtId);
    assert.equal(disputedEvtAfter?.verificationStatus, "disputed", "Disputed status must not be overwritten on merge");

    // 11. PR 44 round-2 review & architecture fixes
    // 11a. MapGraphic buildMapPinAriaLabel distinguishes same-name catalog venues by address
    assert.equal(
      mapMod.buildMapPinAriaLabel({
        rep: {
          id: "ven-hall-1",
          slug: "ven-hall-1",
          eventName: "Community Hall",
          city: "London",
          country: "United Kingdom",
          address: "10 High Street",
          pointType: "catalog-venue",
          eventCount: 2,
          startDate: "",
          datePrecision: "exact-day",
          locationPrecision: "venue",
          latitude: 51.5,
          longitude: -0.1,
          summary: "",
          verificationStatus: "verified",
          confidence: "confirmed",
          confidenceScore: 1,
          sourceIds: [],
          sources: [],
          participants: [],
          categories: [],
        },
        clusterCount: 1,
        catalogRecordCount: 2,
        isSelected: false,
        disableJourneys: true,
      }),
      "Venue: Community Hall, 10 High Street, London, United Kingdom (2 documented records)"
    );

    // 11b. utils.ts postal normalization before sub-unit comparison & locality exclusion ("Tower Hamlets" vs "Tower 2")
    assert.equal(
      utilsMod.matchesStreetAddressIdentity("10 High Street, Suite B SW1A 1AA", "10 High Street, Suite B, London"),
      true
    );
    assert.equal(
      utilsMod.matchesStreetAddressIdentity("10 High Street, Suite B SW1A 1AA", "10 High Street, Suite C, London"),
      false
    );
    assert.equal(
      utilsMod.matchesStreetAddressIdentity("10 Commercial Street, Tower Hamlets, London", "10 Commercial Street"),
      true
    );
    assert.equal(
      utilsMod.matchesStreetAddressIdentity("10 Commercial Street, Tower 2", "10 Commercial Street"),
      false
    );

    // 11c. mapDatabaseEvent uses explicit address city/country independently even without coordinates (no conflicting venue coords)
    const noCoordAddrMap = new Map([
      ["ven-uk", { venue: "10 Downing Street", city: "London", country: "United Kingdom", streetAddress: "10 Downing Street", latitude: 51.5034, longitude: -0.1276 }],
      ["addr-paris-nocoords", { venue: undefined, city: "Paris", country: "France", streetAddress: "55 Rue du Faubourg Saint-Honore", isAddressFallback: true, latitude: null, longitude: null }],
    ]);
    const evtExplicitNoCoords = eventsMod.mapDatabaseEvent(
      { id: "evt-explicit-nocoord", title: "Paris No Coords", start_date: "2024-01-01", venue_id: "ven-uk", address_id: "addr-paris-nocoords" },
      noCoordAddrMap
    );
    assert.equal(evtExplicitNoCoords.city, "Paris");
    assert.equal(evtExplicitNoCoords.country, "France");
    assert.notEqual(evtExplicitNoCoords.latitude, 51.5034, "Must not inherit London venue latitude when explicit address overrides geography to Paris");
    assert.notEqual(evtExplicitNoCoords.longitude, -0.1276, "Must not inherit London venue longitude when explicit address overrides geography to Paris");

    // 11d. getEventBySlug retains event when place_id is usable and supplemental venue_id lookup fails
    const partialLocClient = {
      from(table) {
        if (table === "events") {
          const chain = {
            select: () => chain,
            eq: () => chain,
            maybeSingle: async () => ({
              data: {
                id: "evt-partial-loc",
                slug: "evt-partial-loc",
                title: "Partial Location Event",
                start_date: "2024-05-02",
                publication_status: "published",
                verification_status: "verified",
                place_id: "plc-ok",
                venue_id: "ven-broken",
              },
              error: null,
            }),
          };
          return chain;
        }
        if (table === "places") {
          const chain = {
            select: () => chain,
            eq: () => chain,
            maybeSingle: async () => ({
              data: { venue: "Whitehall", city: "London", country: "United Kingdom", latitude: 51.503, longitude: -0.126 },
              error: null,
            }),
          };
          return chain;
        }
        if (table === "venues") {
          const chain = {
            select: () => chain,
            eq: () => chain,
            maybeSingle: async () => ({ data: null, error: { message: "Supplemental venue read failed" } }),
          };
          return chain;
        }
        const emptyChain = {
          select: () => emptyChain,
          eq: () => emptyChain,
          in: () => emptyChain,
          or: () => emptyChain,
          order: () => emptyChain,
          range: () => emptyChain,
          then: (resolve) => resolve({ data: [], error: null }),
        };
        return emptyChain;
      },
    };
    const partialLocRes = await eventsMod.getEventBySlug("evt-partial-loc", partialLocClient);
    assert.equal(partialLocRes.error, null);
    assert.equal(partialLocRes.data?.id, "evt-partial-loc");
    assert.equal(partialLocRes.data?.city, "London");
    assert.equal(partialLocRes.data?.supplementalLocationUnavailable, true);

    // 11e. getEventsByIds paginates with keyset cursor (.gt) and does not skip rows when earlier rows become unpublished
    const cappedRows = [
      { id: "evt-cap-1", slug: "evt-cap-1", title: "Cap 1", start_date: "2024-01-03", publication_status: "published", verification_status: "verified" },
      { id: "evt-cap-2", slug: "evt-cap-2", title: "Cap 2", start_date: "2024-01-02", publication_status: "published", verification_status: "verified" },
      { id: "evt-cap-3", slug: "evt-cap-3", title: "Cap 3", start_date: "2024-01-01", publication_status: "published", verification_status: "verified" },
    ];
    const cappedGtCalls = [];
    const cappedIdsClient = {
      from(table) {
        if (table === "events") {
          let currentGt = null;
          const chain = {
            select: () => chain,
            in: () => chain,
            eq: () => chain,
            order: () => chain,
            gt: (_col, val) => {
              currentGt = val;
              return chain;
            },
            limit: async () => {
              cappedGtCalls.push(currentGt);
              const page = cappedRows
                .filter((row) => row.publication_status === "published" && (!currentGt || row.id > currentGt))
                .slice(0, 2);
              if (currentGt === null) {
                // Simulate an earlier row unpublishing before page 2 is queried
                cappedRows[0].publication_status = "withdrawn";
              }
              return { data: page, error: null };
            },
          };
          return chain;
        }
        const emptyChain = {
          select: () => emptyChain,
          in: () => emptyChain,
          eq: () => emptyChain,
          order: () => emptyChain,
          gt: () => emptyChain,
          limit: () => emptyChain,
          range: () => emptyChain,
          then: (resolve) => resolve({ data: [], error: null }),
        };
        return emptyChain;
      },
    };
    const cappedEvents = await eventsMod.getEventsByIds(["evt-cap-1", "evt-cap-2", "evt-cap-3"], cappedIdsClient);
    assert.deepEqual(cappedGtCalls, [null, "evt-cap-2"]);
    assert.deepEqual(cappedEvents.map((e) => e.id), ["evt-cap-1", "evt-cap-2", "evt-cap-3"]);

    // 11f. Ingestion: manual rawText without fetchResult does NOT record sourceFetches; real fetchResult does & promotes provisional duplicate
    const { processCandidateEvent } = await vite.ssrLoadModule("/lib/ingestion/pipeline.ts");
    const manualSrcId = `src-manual-excerpt-${Date.now()}`;
    await processCandidateEvent(
      {
        title: "Manual Excerpt Event",
        summary: "Entered manually with excerpt text only",
        startDate: "2024-07-10",
        temporalPrecision: "exact-day",
        eventType: "speech-plenary",
        venue: "Palais des Nations",
        city: "Geneva",
        country: "Switzerland",
        participants: [{ name: "Benjamin Netanyahu", role: "principal", presenceMode: "physical" }],
        claims: [],
        quotes: [],
        hasSensitiveLegalMatters: false,
        involvesLivingPersonPrivateMovement: false,
        involvesMinors: false,
      },
      {
        sourceId: manualSrcId,
        sourceTitle: "Manual Excerpt",
        publisher: "Archive",
        sourceType: "official-transcript",
        sourceTier: "tier-a",
        url: "https://example.gov/manual-only",
        rawText: "Manual excerpt text without HTTP fetch",
      }
    );
    assert.equal(
      store.sourceFetches.some((f) => f.sourceId === manualSrcId),
      false,
      "Manual rawText without fetchResult must not synthesize a sourceFetches record"
    );

    // Provisional target event automatically adopts verified fetch evidence on duplicate merge in memory-only mode
    const provDupEvtId = `evt-prov-dup-${Date.now()}`;
    store.places.push({
      id: "plc-geneva-dup-test",
      slug: "geneva-dup-test",
      venue: "Palais des Nations",
      city: "Geneva",
      country: "Switzerland",
      latitude: 46.226,
      longitude: 6.1404,
      placeType: "venue",
    });
    store.events.push({
      id: provDupEvtId,
      slug: provDupEvtId,
      parentId: null,
      eventType: "speech-plenary",
      title: "Geneva Diplomatic Address",
      summary: "Address on multilateral cooperation in Geneva",
      description: null,
      startDate: "2024-08-12",
      endDate: null,
      temporalPrecision: "exact-day",
      placeId: "plc-geneva-dup-test",
      verificationStatus: "provisional",
      confidenceScore: 0.5,
      publicationStatus: "published",
      publicationLane: "provisional",
      significanceScore: 80,
      participants: [{ personId: "benjamin-netanyahu", name: "Benjamin Netanyahu", role: "principal", presenceMode: "physical" }],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const fetchedSrcId = `src-real-fetch-${Date.now()}`;
    const dupMergeRes = await processCandidateEvent(
      {
        title: "Geneva Diplomatic Address",
        summary: "Address on multilateral cooperation in Geneva",
        startDate: "2024-08-12",
        temporalPrecision: "exact-day",
        eventType: "speech-plenary",
        venue: "Palais des Nations",
        city: "Geneva",
        country: "Switzerland",
        participants: [{ name: "Benjamin Netanyahu", role: "principal", presenceMode: "physical" }],
        claims: [],
        quotes: [],
        hasSensitiveLegalMatters: false,
        involvesLivingPersonPrivateMovement: false,
        involvesMinors: false,
      },
      {
        sourceId: fetchedSrcId,
        sourceTitle: "Official UN Fetch",
        publisher: "UN Digital Library",
        sourceType: "official-transcript",
        sourceTier: "tier-a",
        url: "https://example.gov/geneva-address",
        fetchResult: {
          url: "https://example.gov/geneva-address",
          httpStatus: 200,
          rawContent: "Full verbatim UN transcript for Benjamin Netanyahu Geneva Diplomatic Address on 2024-08-12 fetched via HTTP",
        },
      }
    );
    assert.equal(dupMergeRes.publishedEventId, provDupEvtId);
    assert.equal(
      store.sourceFetches.some((f) => f.sourceId === fetchedSrcId && f.httpStatus === 200),
      true,
      "Memory-only ingestion with real fetchResult must record sourceFetches"
    );
    assert.equal(
      store.events.find((e) => e.id === provDupEvtId)?.verificationStatus,
      "verified",
      "Automatic duplicate merge with verified fetch evidence must promote provisional event to verified"
    );

    // 11g. Manual mergeCandidate must NOT promote provisional event when candidate describes a different event
    const unrelatedProvEvtId = `evt-unrelated-prov-${Date.now()}`;
    store.events.push({
      id: unrelatedProvEvtId,
      slug: unrelatedProvEvtId,
      parentId: null,
      eventType: "treaty-signing",
      title: "Oslo Protocol Signing",
      summary: "Bilateral treaty signing ceremony",
      description: null,
      startDate: "2024-09-01",
      endDate: null,
      temporalPrecision: "exact-day",
      placeId: "plc-geneva-dup-test",
      verificationStatus: "provisional",
      confidenceScore: 0.5,
      publicationStatus: "published",
      publicationLane: "human-review",
      significanceScore: 70,
      participants: [{ personId: "benjamin-netanyahu", name: "Benjamin Netanyahu", role: "principal" }],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const mismatchedMergeCandId = `cand-mismatch-merge-${Date.now()}`;
    store.candidateEvents.push({
      id: mismatchedMergeCandId,
      fingerprint: `fp_mismatch_${Date.now()}`,
      rawExtraction: JSON.stringify({
        title: "Unrelated Budget Hearing in Ottawa",
        summary: "Parliamentary budget hearing",
        startDate: "2024-10-15",
        city: "Ottawa",
        eventType: "parliamentary-debate",
        sourceId: "src-tier-a-verified-fetch",
      }),
      suggestedTitle: "Unrelated Budget Hearing in Ottawa",
      suggestedDate: "2024-10-15",
      suggestedPlace: "Ottawa",
      suggestedParticipants: JSON.stringify([]),
      primarySourceTier: "tier-a",
      assignedLane: "human-review",
      duplicateMatchId: null,
      duplicateSimilarity: 0,
      status: "pending",
      rejectionReason: null,
      createdAt: new Date(),
    });
    const mismatchedMergeRes = await evidenceMod.mergeCandidate(mismatchedMergeCandId, unrelatedProvEvtId, "Senior Editor");
    assert.equal(mismatchedMergeRes.success, true);
    assert.equal(
      store.events.find((e) => e.id === unrelatedProvEvtId)?.verificationStatus,
      "provisional",
      "Manual merge of mismatched candidate must not promote target event to verified"
    );

    // 12. PR #44 round-3 review & architecture regressions
    // 12a. Bare # unit suffix, building sub-unit distinction, and non-unit locality exclusion
    assert.equal(
      utilsMod.matchesStreetAddressIdentity("10 High Street, Suite # 12345", "10 High Street, Suite # 67890"),
      false
    );
    assert.equal(
      utilsMod.matchesStreetAddressIdentity("10 High Street, Suite # 12345", "10 High Street, Suite # 12345, London"),
      true
    );
    assert.equal(
      utilsMod.matchesStreetAddressIdentity("10 High Street, Building Alpha", "10 High Street, Building Beta"),
      false
    );
    assert.equal(
      utilsMod.matchesStreetAddressIdentity("10 Commercial Street, Tower Hamlets, London", "10 Commercial Street"),
      true
    );

    // 12b. Gazetteer enforces country compatibility and leaves country-mismatched city unplotted
    assert.equal(placesMod.resolveGazetteerCoordinates({ city: "Paris", country: "United States" }), null);
    const countryMismatchMap = new Map([
      ["addr-paris-us", { venue: undefined, city: "Paris", country: "United States", streetAddress: "100 Main St", isAddressFallback: true, latitude: null, longitude: null }],
    ]);
    const evtMismatchCoords = eventsMod.mapDatabaseEvent(
      { id: "evt-paris-us", title: "Paris Texas Unplotted", start_date: "2024-05-05", address_id: "addr-paris-us" },
      countryMismatchMap
    );
    assert.equal(evtMismatchCoords.latitude, null);
    assert.equal(evtMismatchCoords.longitude, null);

    // 12c. getEventBySlug clears recovered address failure and flags failed explicit address fallback
    let recoveredAddrCall = 0;
    const recoveredAddrClient = {
      from(table) {
        if (table === "events") {
          const chain = {
            select: () => chain,
            eq: () => chain,
            maybeSingle: async () => ({
              data: {
                id: "evt-recovered-addr",
                slug: "evt-recovered-addr",
                title: "Recovered Address Event",
                start_date: "2024-06-01",
                publication_status: "published",
                verification_status: "verified",
                venue_id: "ven-shared-1",
                address_id: "addr-shared-1",
              },
              error: null,
            }),
          };
          return chain;
        }
        if (table === "venues") {
          const chain = {
            select: () => chain,
            eq: () => chain,
            maybeSingle: async () => ({
              data: { name: "Main Hall", city: "London", country: "United Kingdom", address_id: "addr-shared-1", latitude: 51.5, longitude: -0.12 },
              error: null,
            }),
          };
          return chain;
        }
        if (table === "addresses") {
          const chain = {
            select: () => chain,
            eq: () => chain,
            maybeSingle: async () => {
              recoveredAddrCall++;
              if (recoveredAddrCall === 1) {
                return { data: null, error: { message: "Transient address read failure" } };
              }
              return {
                data: { formatted_english: "10 Downing Street, London", city: "London", country_code: "GB", latitude: 51.5034, longitude: -0.1276 },
                error: null,
              };
            },
          };
          return chain;
        }
        const emptyChain = {
          select: () => emptyChain,
          eq: () => emptyChain,
          in: () => emptyChain,
          or: () => emptyChain,
          order: () => emptyChain,
          range: () => emptyChain,
          then: (resolve) => resolve({ data: [], error: null }),
        };
        return emptyChain;
      },
    };
    const recoveredAddrRes = await eventsMod.getEventBySlug("evt-recovered-addr", recoveredAddrClient);
    assert.equal(recoveredAddrRes.error, null);
    assert.equal(Boolean(recoveredAddrRes.data?.locationIsFallback), false);
    assert.equal(Boolean(recoveredAddrRes.data?.supplementalLocationUnavailable), false);

    const failedExplicitAddrClient = {
      from(table) {
        if (table === "events") {
          const chain = {
            select: () => chain,
            eq: () => chain,
            maybeSingle: async () => ({
              data: {
                id: "evt-fallback-loc",
                slug: "evt-fallback-loc",
                title: "Explicit Address Failed Event",
                start_date: "2024-06-02",
                publication_status: "published",
                verification_status: "verified",
                place_id: "plc-ok-fallback",
                address_id: "addr-broken-explicit",
              },
              error: null,
            }),
          };
          return chain;
        }
        if (table === "places") {
          const chain = {
            select: () => chain,
            eq: () => chain,
            maybeSingle: async () => ({
              data: { venue: "Whitehall", city: "London", country: "United Kingdom", latitude: 51.503, longitude: -0.126 },
              error: null,
            }),
          };
          return chain;
        }
        if (table === "addresses") {
          const chain = {
            select: () => chain,
            eq: () => chain,
            maybeSingle: async () => ({ data: null, error: { message: "Address lookup failed" } }),
          };
          return chain;
        }
        const emptyChain = {
          select: () => emptyChain,
          eq: () => emptyChain,
          in: () => emptyChain,
          or: () => emptyChain,
          order: () => emptyChain,
          range: () => emptyChain,
          then: (resolve) => resolve({ data: [], error: null }),
        };
        return emptyChain;
      },
    };
    const failedExplicitRes = await eventsMod.getEventBySlug("evt-fallback-loc", failedExplicitAddrClient);
    assert.equal(failedExplicitRes.error, null);
    assert.equal(failedExplicitRes.data?.locationIsFallback, true);
    assert.equal(failedExplicitRes.data?.supplementalLocationUnavailable, true);
    assert.equal(failedExplicitRes.data?.latitude, null);
    assert.equal(failedExplicitRes.data?.longitude, null);
    assert.equal(failedExplicitRes.data?.locationPrecision, "unknown");

    // 12d. SourceFetchResultSchema rejects non-64-hex hashes & 503 -> 200 retry with identical body retains 200 fetch
    const typesMod = await vite.ssrLoadModule("/lib/ingestion/types.ts");
    assert.equal(
      typesMod.SourceFetchResultSchema.safeParse({
        url: "https://example.gov/doc",
        httpStatus: 200,
        sha256: "short-hash",
      }).success,
      false,
      "SourceFetchResultSchema must reject short non-64-hex sha256 values"
    );

    const retrySrcId = `src-retry-503-200-${Date.now()}`;
    const retryBody = "Identical error/recovered body payload";
    const retryHash = crypto.createHash("sha256").update(retryBody).digest("hex");
    await processCandidateEvent(
      {
        title: "Geneva Retry Verification Event",
        summary: "Retries 503 fetch and succeeds with 200",
        startDate: "2024-08-20",
        temporalPrecision: "exact-day",
        eventType: "speech-plenary",
        venue: "Palais des Nations",
        city: "Geneva",
        country: "Switzerland",
        participants: [{ name: "Benjamin Netanyahu", role: "principal", presenceMode: "physical" }],
        claims: [],
        quotes: [],
        hasSensitiveLegalMatters: false,
        involvesLivingPersonPrivateMovement: false,
        involvesMinors: false,
      },
      {
        sourceId: retrySrcId,
        sourceTitle: "Retry Official Transcript",
        publisher: "UN",
        sourceType: "official-transcript",
        sourceTier: "tier-a",
        url: "https://example.gov/retry-transcript",
        fetchResult: { url: "https://example.gov/retry-transcript", httpStatus: 503, sha256: retryHash, rawContent: retryBody },
      }
    );
    await processCandidateEvent(
      {
        title: "Geneva Retry Verification Event",
        summary: "Retries 503 fetch and succeeds with 200",
        startDate: "2024-08-20",
        temporalPrecision: "exact-day",
        eventType: "speech-plenary",
        venue: "Palais des Nations",
        city: "Geneva",
        country: "Switzerland",
        participants: [{ name: "Benjamin Netanyahu", role: "principal", presenceMode: "physical" }],
        claims: [],
        quotes: [],
        hasSensitiveLegalMatters: false,
        involvesLivingPersonPrivateMovement: false,
        involvesMinors: false,
      },
      {
        sourceId: retrySrcId,
        sourceTitle: "Retry Official Transcript",
        publisher: "UN",
        sourceType: "official-transcript",
        sourceTier: "tier-a",
        url: "https://example.gov/retry-transcript",
        fetchResult: { url: "https://example.gov/retry-transcript", httpStatus: 200, sha256: retryHash, rawContent: retryBody },
      }
    );
    assert.equal(
      store.sourceFetches.some((f) => f.sourceId === retrySrcId && f.httpStatus === 200 && f.sha256 === retryHash),
      true,
      "Retrying after 503 with HTTP 200 and identical body must persist the HTTP 200 fetch record"
    );

    // 12e. candidateDescribesTargetEvent rejects incompatible event types, ignores mismatched-merge participants, and enforces strictAutoPromotion location checks
    assert.equal(
      evidenceMod.candidateDescribesTargetEvent({
        candidate: {
          suggestedTitle: "Geneva Plenary Session",
          suggestedDate: "2024-08-12",
          suggestedPlace: "Geneva, Switzerland",
          duplicateMatchId: "evt-type-target",
          duplicateSimilarity: 0.95,
        },
        data: { title: "Geneva Plenary Session", startDate: "2024-08-12", eventType: "parliamentary-debate" },
        targetEvent: {
          id: "evt-type-target",
          title: "Geneva Plenary Session",
          summary: "Treaty signing in Geneva",
          startDate: "2024-08-12",
          eventType: "treaty-signing",
        },
        targetCity: "Geneva",
        targetCountry: "Switzerland",
      }),
      false,
      "Incompatible specific event types must reject promotion even with high similarity"
    );
    assert.equal(
      evidenceMod.candidateDescribesTargetEvent({
        candidate: {
          suggestedTitle: "Geneva Diplomatic Remarks",
          suggestedDate: "2024-08-12",
          suggestedPlace: "Palais des Nations, Geneva, Switzerland",
          suggestedParticipants: JSON.stringify([{ name: "Benjamin Netanyahu" }]),
        },
        data: {
          title: "Geneva Diplomatic Remarks",
          startDate: "2024-08-12",
          city: "Geneva",
          country: "Switzerland",
          eventType: "speech-plenary",
        },
        targetEvent: {
          id: "evt-mismatched-participant-target",
          title: "Geneva Diplomatic Remarks",
          summary: "Geneva remarks on regional diplomacy",
          startDate: "2024-08-12",
          eventType: "speech-plenary",
        },
        targetCity: "Geneva",
        targetCountry: "Switzerland",
        targetParticipants: [
          { personId: "yitzhak-rabin", name: "Yitzhak Rabin" },
          { personId: "benjamin-netanyahu", name: "Benjamin Netanyahu", fromMismatchedMerge: true },
        ],
      }),
      false,
      "Participants added via fromMismatchedMerge must be excluded from matching future candidates against established participants"
    );
    assert.equal(
      evidenceMod.candidateDescribesTargetEvent({
        candidate: {
          suggestedTitle: "Geneva Diplomatic Remarks",
          suggestedDate: "2024-08-12",
          suggestedPlace: "Palais des Nations, Geneva, Switzerland",
          suggestedParticipants: JSON.stringify([{ name: "Benjamin Netanyahu" }]),
        },
        data: {
          title: "Geneva Diplomatic Remarks",
          startDate: "2024-08-12",
          city: "Geneva",
          country: "Switzerland",
          eventType: "speech-plenary",
        },
        targetEvent: {
          id: "evt-mismatched-participant-target",
          title: "Geneva Diplomatic Remarks",
          summary: "Geneva remarks on regional diplomacy",
          startDate: "2024-08-12",
          eventType: "speech-plenary",
        },
        targetCity: "Geneva",
        targetCountry: "Switzerland",
        targetParticipants: [
          { personId: "yitzhak-rabin", name: "Yitzhak Rabin" },
          { personId: "benjamin-netanyahu", name: "Benjamin Netanyahu", fromMismatchedMerge: false },
        ],
      }),
      true,
      "Paired control with identical fields must pass once the same participant is not marked fromMismatchedMerge"
    );
    assert.equal(
      evidenceMod.candidateDescribesTargetEvent({
        candidate: {
          suggestedTitle: "Diplomatic Statement on Climate",
          suggestedDate: "2024-08-12",
          suggestedPlace: "Paris, France",
          suggestedParticipants: JSON.stringify([{ name: "Benjamin Netanyahu" }]),
          duplicateMatchId: "evt-strict-loc",
          duplicateSimilarity: 0.85,
        },
        data: {
          title: "Diplomatic Statement on Climate",
          startDate: "2024-08-12",
          city: "Paris",
          country: "France",
          eventType: "speech-plenary",
        },
        targetEvent: {
          id: "evt-strict-loc",
          title: "Diplomatic Statement on Climate",
          summary: "Address on climate action",
          startDate: "2024-08-12",
          eventType: "speech-plenary",
        },
        targetCity: "London",
        targetCountry: "United Kingdom",
        targetParticipants: [{ personId: "benjamin-netanyahu", name: "Benjamin Netanyahu" }],
        strictAutoPromotion: true,
      }),
      false,
      "strictAutoPromotion must reject promotion across conflicting city/country locations"
    );
    assert.equal(
      evidenceMod.candidateDescribesTargetEvent({
        candidate: {
          suggestedTitle: "Diplomatic Statement on Climate",
          suggestedDate: "2024-08-12",
          suggestedParticipants: JSON.stringify([{ name: "Benjamin Netanyahu" }]),
          duplicateMatchId: "evt-missing-city",
          duplicateSimilarity: 0.85,
        },
        data: {
          title: "Diplomatic Statement on Climate",
          startDate: "2024-08-12",
          eventType: "speech-plenary",
        },
        targetEvent: {
          id: "evt-missing-city",
          title: "Diplomatic Statement on Climate",
          summary: "Address on climate action",
          startDate: "2024-08-12",
          eventType: "speech-plenary",
        },
        targetCity: "London",
        targetCountry: "United Kingdom",
        targetParticipants: [{ personId: "benjamin-netanyahu", name: "Benjamin Netanyahu" }],
        strictAutoPromotion: true,
      }),
      false,
      "strictAutoPromotion must reject when candidate city is missing"
    );
    assert.equal(
      evidenceMod.candidateDescribesTargetEvent({
        candidate: {
          suggestedTitle: "Diplomatic Statement on Climate",
          suggestedDate: "2024-08-12",
          suggestedParticipants: JSON.stringify([{ name: "Benjamin Netanyahu" }]),
          duplicateMatchId: "evt-missing-city",
          duplicateSimilarity: 0.85,
        },
        data: {
          title: "Diplomatic Statement on Climate",
          startDate: "2024-08-12",
          eventType: "speech-plenary",
        },
        targetEvent: {
          id: "evt-missing-city",
          title: "Diplomatic Statement on Climate",
          summary: "Address on climate action",
          startDate: "2024-08-12",
          eventType: "speech-plenary",
        },
        targetCity: "London",
        targetCountry: "United Kingdom",
        targetParticipants: [{ personId: "benjamin-netanyahu", name: "Benjamin Netanyahu" }],
        strictAutoPromotion: false,
      }),
      true,
      "Manual merge path (strictAutoPromotion: false) must accept missing-city control with matching title and participant"
    );

    // 12f. Delegation purge confirmation guard & fetch provenance migration default
    assert.ok(
      purgeSrc.includes("--confirm-ids="),
      "Delegation purge script must require explicit --confirm-ids= or --confirm-file= before archiving"
    );
    const fetchProvSql = fs.readFileSync(
      path.join(process.cwd(), "supabase/migrations/20260904130000_source_fetch_provenance.sql"),
      "utf8"
    );
    assert.ok(
      fetchProvSql.includes("DEFAULT 'legacy-unverified'"),
      "source_fetches provenance migration must default existing rows to 'legacy-unverified'"
    );

    // 13. PR #44 round-4 review & architecture regressions
    // 13a. mergeCandidate refreshes stale fromMismatchedMerge when an independently matching candidate arrives
    const refreshTargetEvt = store.events.find((e) => e.id === unrelatedProvEvtId);
    const secondMismatchCandId = `cand-mismatch-2-${Date.now()}`;
    store.candidateEvents.push({
      id: secondMismatchCandId,
      fingerprint: `fp_mismatch_2_${Date.now()}`,
      rawExtraction: JSON.stringify({
        title: "Unrelated Agricultural Fair",
        summary: "Separate provincial fair",
        startDate: "2024-11-11",
        city: "Lyon",
        eventType: "interview",
        sourceId: "src-tier-a-verified-fetch",
        participants: [{ name: "Ariel Sharon", role: "participant" }],
      }),
      suggestedTitle: "Unrelated Agricultural Fair",
      suggestedDate: "2024-11-11",
      suggestedPlace: "Lyon, France",
      suggestedParticipants: JSON.stringify([{ name: "Ariel Sharon" }]),
      primarySourceTier: "tier-a",
      assignedLane: "human-review",
      duplicateMatchId: null,
      duplicateSimilarity: 0,
      status: "pending",
      rejectionReason: null,
      createdAt: new Date(),
    });
    await evidenceMod.mergeCandidate(secondMismatchCandId, unrelatedProvEvtId, "Senior Editor");
    const sharonAfterMismatch = refreshTargetEvt?.participants?.find((p) => p.personId === "ariel-sharon");
    assert.equal(sharonAfterMismatch?.fromMismatchedMerge, true, "First mismatched merge must flag participant as fromMismatchedMerge");

    const matchingRefreshCandId = `cand-refresh-match-${Date.now()}`;
    store.candidateEvents.push({
      id: matchingRefreshCandId,
      fingerprint: `fp_refresh_match_${Date.now()}`,
      rawExtraction: JSON.stringify({
        title: "Oslo Protocol Signing",
        summary: "Bilateral treaty signing ceremony",
        startDate: "2024-09-01",
        city: "Geneva",
        country: "Switzerland",
        eventType: "treaty-signing",
        sourceId: "src-tier-a-verified-fetch",
        participants: [
          { name: "Benjamin Netanyahu", role: "principal" },
          { name: "Ariel Sharon", role: "witness", presenceMode: "remote-live" },
        ],
      }),
      suggestedTitle: "Oslo Protocol Signing",
      suggestedDate: "2024-09-01",
      suggestedPlace: "Palais des Nations, Geneva, Switzerland",
      suggestedParticipants: JSON.stringify([{ name: "Benjamin Netanyahu" }, { name: "Ariel Sharon" }]),
      primarySourceTier: "tier-a",
      assignedLane: "human-review",
      duplicateMatchId: unrelatedProvEvtId,
      duplicateSimilarity: 0.95,
      status: "pending",
      rejectionReason: null,
      createdAt: new Date(),
    });
    const refreshMatchRes = await evidenceMod.mergeCandidate(matchingRefreshCandId, unrelatedProvEvtId, "Senior Editor");
    assert.equal(refreshMatchRes.success, true);
    const refreshedTargetEvt = store.events.find((e) => e.id === unrelatedProvEvtId);
    assert.ok(refreshedTargetEvt, "Target event must still exist in store after refresh merge");
    const sharonAfterMatch = refreshedTargetEvt.participants?.find((p) => p.personId === "ariel-sharon");
    assert.ok(sharonAfterMatch, "Ariel Sharon must remain present on target event after matching merge");
    assert.equal(sharonAfterMatch.role, "witness", "Matching merge must update stale mismatched role");
    assert.equal(sharonAfterMatch.presenceMode, "remote-live", "Matching merge must update stale mismatched attendanceMode");
    assert.equal(
      Boolean(sharonAfterMatch.fromMismatchedMerge),
      false,
      "Independently matching candidate merge must clear stale fromMismatchedMerge marker on existing participant"
    );
    const netanyahuAfterMatch = refreshedTargetEvt.participants?.find((p) => p.personId === "benjamin-netanyahu");
    assert.equal(netanyahuAfterMatch?.role, "principal", "Independently established participant role must stay unchanged");

    // 13b. processCandidateEvent promotes provisional -> verified with distinct verified-promoted audit & classifies non-promoting mismatch
    assert.ok(
      store.auditLog.some(
        (a) => a.action === "verified-promoted" && a.ruleId === "REW-VER-AUTO-PROMOTE" && a.eventId === provDupEvtId
      ),
      "Automatic provisional -> verified promotion must record a distinct verified-promoted audit entry"
    );
    const nonPromotingMismatchSrcId = `src-tier-c-mismatch-${Date.now()}`;
    const autoMismatchTargetId = `evt-auto-mismatch-${Date.now()}`;
    store.events.push({
      id: autoMismatchTargetId,
      slug: autoMismatchTargetId,
      parentId: null,
      eventType: "speech-plenary",
      title: "Geneva Address Mismatch Target",
      summary: "Address on multilateral cooperation in Geneva",
      description: null,
      startDate: "2024-08-25",
      endDate: null,
      temporalPrecision: "exact-day",
      placeId: "plc-geneva-dup-test",
      verificationStatus: "provisional",
      confidenceScore: 0.5,
      publicationStatus: "published",
      publicationLane: "provisional",
      significanceScore: 80,
      sourceIds: ["src-tier-a-verified-fetch"],
      verificationEligibleSourceIds: ["src-tier-a-verified-fetch"],
      participants: [{ personId: "benjamin-netanyahu", name: "Benjamin Netanyahu", role: "principal", presenceMode: "physical" }],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await processCandidateEvent(
      {
        title: "Geneva Address Mismatch Target",
        summary: "Address on multilateral cooperation in Geneva",
        startDate: "2024-08-25",
        temporalPrecision: "exact-day",
        eventType: "signing-ceremony",
        venue: "Palais des Nations",
        city: "Geneva",
        country: "Switzerland",
        participants: [
          { name: "Benjamin Netanyahu", role: "principal", presenceMode: "physical" },
          { name: "Tony Blair", role: "attendee", presenceMode: "physical" },
        ],
        claims: [],
        quotes: [],
        hasSensitiveLegalMatters: false,
        involvesLivingPersonPrivateMovement: false,
        involvesMinors: false,
      },
      {
        sourceId: nonPromotingMismatchSrcId,
        sourceTitle: "Secondary Wire Summary",
        publisher: "Wire",
        sourceType: "wire-report",
        sourceTier: "tier-c",
        url: "https://example.com/wire-mismatch",
      }
    );
    const afterAutoMismatchEvt = store.events.find((e) => e.id === autoMismatchTargetId);
    const blairAfterMismatch = afterAutoMismatchEvt?.participants?.find((p) => p.personId === "tony-blair");
    assert.equal(blairAfterMismatch, undefined, "Hard identity conflict must NOT merge mismatched candidate participant into target event (Thread #32)");
    assert.equal(
      afterAutoMismatchEvt?.verificationEligibleSourceIds?.includes(nonPromotingMismatchSrcId) ?? false,
      false,
      "Identity-rejected automatic merge source must not be marked verification-eligible"
    );

    // 13c. fetchSourceLocator handles binary payloads, deadline timeouts (never-settling body + watchdog), and validated redirect provenance
    const srcVerMod = await vite.ssrLoadModule("/lib/ingestion/source-verification.ts");
    const binaryBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x00, 0xff, 0xfe]);
    const expectedBinaryHash = crypto.createHash("sha256").update(Buffer.from(binaryBytes)).digest("hex");
    const binaryFetchRes = await srcVerMod.fetchSourceLocator("https://example.gov/doc.pdf", async () => ({
      status: 200,
      url: "https://example.gov/doc.pdf",
      headers: { get: () => "application/pdf" },
      arrayBuffer: async () => binaryBytes.buffer,
      text: async () => "should not use text()",
    }));
    assert.equal(binaryFetchRes?.sha256, expectedBinaryHash);
    assert.equal(binaryFetchRes?.rawContent, undefined, "Binary payloads must omit rawContent while preserving byte sha256");

    let watchdogTimer;
    const timeoutFetchRes = await Promise.race([
      srcVerMod.fetchSourceLocator(
        "https://example.gov/hung-body",
        async () => ({
          status: 200,
          url: "https://example.gov/hung-body",
          headers: { get: () => "text/plain" },
          arrayBuffer: () => new Promise(() => {}),
          text: async () => "",
        }),
        25
      ),
      new Promise((_, reject) => {
        watchdogTimer = setTimeout(() => {
          reject(new Error("fetchSourceLocator did not abort within 500ms watchdog"));
        }, 500);
      }),
    ]).finally(() => {
      clearTimeout(watchdogTimer);
    });
    assert.equal(timeoutFetchRes, null, "Hung body read past deadline must return null cleanly without observing abort signal");

    const redirectFetchRes = await srcVerMod.fetchSourceLocator("https://short.gov/speech-1", async () => ({
      status: 200,
      url: "https://archive.gov/transcripts/speech-1-final",
      headers: { get: () => "text/plain; charset=utf-8" },
      arrayBuffer: async () => Buffer.from("Redirected transcript body"),
      text: async () => "Redirected transcript body",
    }));
    assert.equal(redirectFetchRes?.requestedUrl, "https://short.gov/speech-1");
    assert.equal(redirectFetchRes?.url, "https://archive.gov/transcripts/speech-1-final");
    const redirectFetchRecord = {
      sourceId: "src-redirected",
      url: redirectFetchRes.url,
      requestedUrl: redirectFetchRes.requestedUrl,
      sha256: redirectFetchRes.sha256,
      httpStatus: redirectFetchRes.httpStatus,
      fetchProvenance: "verified-http-fetch",
      rawContent: redirectFetchRes.rawContent,
    };
    assert.equal(
      srcVerMod.isQualifyingPrimaryVerificationSource(
        {
          id: "src-redirected",
          tier: "tier-a",
          sourceType: "official-transcript",
          url: "https://short.gov/speech-1",
        },
        [redirectFetchRecord]
      ),
      false,
      "Unmapped cross-locator redirect must not verify without a validated redirect mapping"
    );
    assert.equal(
      srcVerMod.isQualifyingPrimaryVerificationSource(
        {
          id: "src-redirected",
          tier: "tier-a",
          sourceType: "official-transcript",
          url: "https://short.gov/speech-1",
        },
        [
          {
            ...redirectFetchRecord,
            url: "https://short.gov/unrelated-page",
          },
        ]
      ),
      false,
      "Same-host unmapped redirect must not substantiate the registered locator"
    );
    const validatedRedirectMap = new Map([
      ["https://short.gov/speech-1", "https://archive.gov/transcripts/speech-1-final"],
    ]);
    assert.equal(
      srcVerMod.isQualifyingPrimaryVerificationSource(
        {
          id: "src-redirected",
          tier: "tier-a",
          sourceType: "official-transcript",
          url: "https://short.gov/speech-1",
        },
        [redirectFetchRecord],
        validatedRedirectMap
      ),
      true,
      "Validated redirect mapping tying requestedUrl to finalUrl must verify the registered source locator"
    );
    assert.equal(
      srcVerMod.isQualifyingPrimaryVerificationSource(
        {
          id: "src-unrelated",
          tier: "tier-a",
          sourceType: "official-transcript",
          url: "https://unrelated.example/doc",
        },
        [redirectFetchRecord],
        validatedRedirectMap
      ),
      false,
      "Unrelated URL must remain rejected even when validated redirect mappings are supplied"
    );

    // 13d. Stricter venuesMatch (rejects shared single word) & pre-resolved live candidateParticipants IDs with negative control
    assert.equal(
      srcVerMod.candidateDescribesTargetEvent({
        candidate: { suggestedTitle: "Cabinet Press Briefing", suggestedDate: "2024-06-15" },
        data: { title: "Cabinet Press Briefing", startDate: "2024-06-15", venue: "King David Hotel", city: "Jerusalem", eventType: "press-conference" },
        targetEvent: { id: "evt-venue-word", title: "Cabinet Press Briefing", startDate: "2024-06-15", eventType: "press-conference" },
        targetCity: "Jerusalem",
        targetVenue: "Hilton Hotel",
        strictAutoPromotion: true,
      }),
      false,
      "Shared word 'Hotel' alone must not match distinct venues even with exact title"
    );
    assert.equal(
      srcVerMod.candidateDescribesTargetEvent({
        candidate: { suggestedTitle: "White House Briefing", suggestedDate: "2024-06-15" },
        data: { title: "White House Briefing", startDate: "2024-06-15", venue: "White House", city: "Washington", eventType: "press-conference" },
        targetEvent: { id: "evt-venue-alias", title: "White House Briefing", startDate: "2024-06-15", eventType: "press-conference" },
        targetCity: "Washington",
        targetVenue: "The White House",
        strictAutoPromotion: true,
      }),
      true,
      "Canonical venue aliases ('White House' vs 'The White House') must match"
    );
    assert.equal(
      srcVerMod.candidateDescribesTargetEvent({
        candidate: { suggestedTitle: "Special Session", suggestedDate: "2024-06-15" },
        data: { title: "Special Session", startDate: "2024-06-15", city: "Geneva", eventType: "speech-plenary" },
        targetEvent: { id: "evt-live-pid", title: "Special Session", startDate: "2024-06-15", eventType: "speech-plenary" },
        targetCity: "Geneva",
        candidateParticipants: [{ personId: "live-db-person-42", names: ["Custom Alias"] }],
        targetParticipants: [{ personId: "live-db-person-42", names: ["Canonical Name"] }],
      }),
      true,
      "Pre-resolved live candidateParticipants IDs must match targetParticipants without seed lookup"
    );
    assert.equal(
      srcVerMod.candidateDescribesTargetEvent({
        candidate: { suggestedTitle: "Special Session", suggestedDate: "2024-06-15" },
        data: { title: "Special Session", startDate: "2024-06-15", city: "Geneva", eventType: "speech-plenary" },
        targetEvent: { id: "evt-live-pid", title: "Special Session", startDate: "2024-06-15", eventType: "speech-plenary" },
        targetCity: "Geneva",
        candidateParticipants: [{ personId: "live-db-person-99", names: ["Different Person"] }],
        targetParticipants: [{ personId: "live-db-person-42", names: ["Canonical Name"] }],
      }),
      false,
      "Different pre-resolved candidate personId must fail even with identical event title"
    );

    // 13e. Gazetteer jurisdiction for Ma'ale Adumim / Maale Adumim aligns with West Bank / PS
    assert.ok(placesMod.resolveGazetteerCoordinates({ city: "Maale Adumim", country: "West Bank" }));
    assert.ok(placesMod.resolveGazetteerCoordinates({ city: "Ma'ale Adumim", country: "West Bank" }));
    assert.ok(placesMod.resolveGazetteerCoordinates({ city: "Ma'ale Adumim", country: "PS" }));
    assert.equal(placesMod.resolveGazetteerCoordinates({ city: "Maale Adumim", country: "Israel" }), null);
    assert.equal(placesMod.resolveGazetteerCoordinates({ city: "Ma'ale Adumim", country: "Israel" }), null);

    // 13f. Public co-attendance excludes fromMismatchedMerge / merged-candidate-mismatch rows (both DB .or() and JS fallback)
    assert.equal(
      utilsMod.isPhysicalConfirmedParticipant({
        attendanceMode: "physical",
        presenceConfidence: "confirmed",
        fromMismatchedMerge: true,
      }),
      false
    );
    assert.equal(
      utilsMod.isPhysicalConfirmedParticipant({
        attendanceMode: "physical",
        presenceConfidence: "confirmed",
        notes: "merged-candidate-mismatch",
      }),
      false
    );
    const relMod = await vite.ssrLoadModule("/lib/rewind/relationships.ts");
    const origNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "test";
    const evaluatePostgrestNotesPredicate = (expr, row) => {
      if (!expr) return true;
      const clauses = expr.split(",").map((c) => c.trim()).filter(Boolean);
      return clauses.some((clause) => {
        const isNullMatch = clause.match(/^notes\.is\.null$/i);
        if (isNullMatch) return row.notes === null || row.notes === undefined;
        const neqMatch = clause.match(/^notes\.neq\.(.+)$/i);
        if (neqMatch) return row.notes !== null && row.notes !== undefined && String(row.notes) !== neqMatch[1];
        return false;
      });
    };
    const buildRelationshipMockClient = ({ enableNotesOr }) => {
      let sawNotesOrFilter = false;
      let returnedMarkedRowToJs = false;
      return {
        getStats: () => ({ sawNotesOrFilter, returnedMarkedRowToJs }),
        from(table) {
          if (table === "people") {
            let targetPersonSlug = "";
            const peopleData = [
              {
                id: "benjamin-netanyahu",
                slug: "benjamin-netanyahu",
                canonical_name: "Benjamin Netanyahu",
                display_name: "Benjamin Netanyahu",
                publication_status: "published",
              },
              {
                id: "ariel-sharon",
                slug: "ariel-sharon",
                canonical_name: "Ariel Sharon",
                display_name: "Ariel Sharon",
                publication_status: "published",
              },
            ];
            const chain = {
              select: () => chain,
              eq: (col, val) => {
                if (col === "slug" || col === "id") {
                  targetPersonSlug = String(val);
                }
                return chain;
              },
              or: (expr) => {
                const match = String(expr || "").match(/(?:slug|id)\.eq\.([^,]+)/);
                if (match) {
                  targetPersonSlug = match[1];
                }
                return chain;
              },
              in: async (_col, vals) => ({
                data: peopleData.filter((p) => Array.isArray(vals) && (vals.includes(p.id) || vals.includes(p.slug))),
                error: null,
              }),
              maybeSingle: async () => ({
                data: peopleData.find((p) => p.slug === targetPersonSlug || p.id === targetPersonSlug) || null,
                error: null,
              }),
            };
            return chain;
          }
          if (table === "event_people") {
            let personFilter = "";
            let eventIdsFilter = null;
            let notesOrExpr = "";
            const epRows = [
              { event_id: "evt-shared-clean", person_id: "benjamin-netanyahu", attendance_mode: "physical", presence_confidence: "confirmed", notes: null },
              { event_id: "evt-shared-clean", person_id: "ariel-sharon", attendance_mode: "physical", presence_confidence: "confirmed", notes: null },
              { event_id: "evt-shared-mismatch", person_id: "benjamin-netanyahu", attendance_mode: "physical", presence_confidence: "confirmed", notes: null },
              { event_id: "evt-shared-mismatch", person_id: "ariel-sharon", attendance_mode: "physical", presence_confidence: "limited", notes: "merged-candidate-mismatch" },
            ];
            const chain = {
              select: () => chain,
              eq: (col, val) => {
                if (col === "person_id") personFilter = String(val);
                return chain;
              },
              in: (col, vals) => {
                if (col === "event_id" && Array.isArray(vals)) eventIdsFilter = vals;
                return chain;
              },
              neq: () => chain,
              order: () => chain,
              range: async () => {
                const rows = epRows.filter((r) => {
                  if (personFilter && r.person_id !== personFilter) return false;
                  if (eventIdsFilter && !eventIdsFilter.includes(r.event_id)) return false;
                  if (notesOrExpr && !evaluatePostgrestNotesPredicate(notesOrExpr, r)) return false;
                  return true;
                });
                if (rows.some((r) => r.notes === "merged-candidate-mismatch")) {
                  returnedMarkedRowToJs = true;
                }
                return { data: rows, error: null };
              },
            };
            if (enableNotesOr) {
              chain.or = (expr) => {
                notesOrExpr = String(expr || "");
                sawNotesOrFilter = true;
                return chain;
              };
            }
            return chain;
          }
          if (table === "events") {
            let requestedIds = null;
            const allRelEvents = [
              { id: "evt-shared-clean", slug: "evt-shared-clean", title: "Clean Shared Event", start_date: "2024-01-01", publication_status: "published", verification_status: "verified" },
              { id: "evt-shared-mismatch", slug: "evt-shared-mismatch", title: "Mismatched Merge Event", start_date: "2024-01-02", publication_status: "published", verification_status: "verified" },
            ];
            const chain = {
              select: () => chain,
              in: (_col, vals) => {
                if (Array.isArray(vals)) requestedIds = vals;
                return chain;
              },
              eq: () => chain,
              order: () => chain,
              range: async () => ({
                data: requestedIds ? allRelEvents.filter((e) => requestedIds.includes(e.id)) : allRelEvents,
                error: null,
              }),
            };
            return chain;
          }
          const emptyChain = {
            select: () => emptyChain,
            eq: () => emptyChain,
            in: () => emptyChain,
            order: () => emptyChain,
            range: () => emptyChain,
            then: (resolve) => resolve({ data: [], error: null }),
          };
          return emptyChain;
        },
      };
    };
    const dbFilterClient = buildRelationshipMockClient({ enableNotesOr: true });
    const relDbRes = await relMod.getRelationshipBetweenWithStatus("benjamin-netanyahu", "ariel-sharon", dbFilterClient);
    assert.equal(dbFilterClient.getStats().sawNotesOrFilter, true, "Live DB client must apply .or() notes predicate");
    assert.equal(dbFilterClient.getStats().returnedMarkedRowToJs, false, "Live DB SQL predicate must exclude marked row before JS filtering");
    assert.deepEqual(
      relDbRes.data?.sharedEvents.map((e) => e.id),
      ["evt-shared-clean"],
      "DB-side notes filter must exclude merged-candidate-mismatch participations while preserving clean event"
    );

    const jsFallbackClient = buildRelationshipMockClient({ enableNotesOr: false });
    const relJsRes = await relMod.getRelationshipBetweenWithStatus("benjamin-netanyahu", "ariel-sharon", jsFallbackClient);
    process.env.NODE_ENV = origNodeEnv;
    assert.equal(jsFallbackClient.getStats().returnedMarkedRowToJs, true, "Fallback mock must return marked row to JS filter");
    assert.deepEqual(
      relJsRes.data?.sharedEvents.map((e) => e.id),
      ["evt-shared-clean"],
      "JS fallback filter in relationships.ts must exclude merged-candidate-mismatch participations"
    );

    // 13g. approveCandidate returns verificationStatus & verifyEvent enforces verification-eligible associations and state assertions
    assert.equal(unfetchedApprove.verificationStatus, "provisional");
    assert.equal(unfetchedApprove.verificationReason, "missing-verified-fetch");
    const verifyLaterCandId = `cand-verify-later-${Date.now()}`;
    const verifyLaterSrcId = `src-verify-later-${Date.now()}`;
    store.sources.push({
      id: verifyLaterSrcId,
      title: "Delayed Fetch Official Record",
      publisher: "State Archive",
      sourceType: "official-transcript",
      tier: "tier-a",
      url: "https://example.gov/delayed-record",
      classification: "primary",
      trustScore: 1.0,
    });
    store.candidateEvents.push({
      id: verifyLaterCandId,
      fingerprint: `fp_delayed_${Date.now()}`,
      rawExtraction: JSON.stringify({
        title: "Delayed Fetch Event",
        summary: "Approved before fetch arrival",
        startDate: "2024-07-22",
        eventType: "speech-plenary",
        sourceId: verifyLaterSrcId,
      }),
      suggestedTitle: "Delayed Fetch Event",
      suggestedDate: "2024-07-22",
      suggestedPlace: "London, United Kingdom",
      suggestedParticipants: JSON.stringify([]),
      primarySourceTier: "tier-a",
      assignedLane: "human-review",
      duplicateMatchId: null,
      duplicateSimilarity: 0,
      status: "pending",
      rejectionReason: null,
      createdAt: new Date(),
    });
    const delayedApproveRes = await evidenceMod.approveCandidate(verifyLaterCandId, "Senior Editor");
    assert.equal(delayedApproveRes.verificationStatus, "provisional");
    const beforeProofVerify = await evidenceMod.verifyEvent(delayedApproveRes.eventId, "Senior Editor");
    assert.equal(beforeProofVerify.success, false);
    assert.equal(
      store.events.find((e) => e.id === delayedApproveRes.eventId)?.verificationStatus,
      "provisional",
      "Event must remain provisional before fetch proof exists"
    );
    assert.equal(
      store.auditLog.some((a) => a.action === "reviewed-verified" && a.eventId === delayedApproveRes.eventId),
      false,
      "No reviewed-verified audit entry may exist before proof verification"
    );

    // Mismatched merge linking a verified Tier-A source must stay ineligible for verifyEvent
    const ineligibleTargetId = `evt-ineligible-target-${Date.now()}`;
    store.events.push({
      id: ineligibleTargetId,
      slug: ineligibleTargetId,
      parentId: null,
      eventType: "treaty-signing",
      title: "Vienna Accord Signing",
      summary: "Diplomatic treaty signing",
      description: null,
      startDate: "2024-05-10",
      endDate: null,
      temporalPrecision: "exact-day",
      placeId: "plc-geneva-dup-test",
      verificationStatus: "provisional",
      confidenceScore: 0.5,
      publicationStatus: "published",
      publicationLane: "human-review",
      significanceScore: 75,
      sourceIds: [verifyLaterSrcId],
      verificationEligibleSourceIds: [verifyLaterSrcId],
      participants: [{ personId: "benjamin-netanyahu", name: "Benjamin Netanyahu", role: "principal" }],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const mismatchLinkCandId = `cand-mismatch-link-${Date.now()}`;
    store.candidateEvents.push({
      id: mismatchLinkCandId,
      fingerprint: `fp_mismatch_link_${Date.now()}`,
      rawExtraction: JSON.stringify({
        title: "Unrelated Parliamentary Budget Vote",
        summary: "Separate domestic vote",
        startDate: "2024-11-05",
        city: "Ottawa",
        eventType: "parliamentary-debate",
        sourceId: "src-tier-a-verified-fetch",
      }),
      suggestedTitle: "Unrelated Parliamentary Budget Vote",
      suggestedDate: "2024-11-05",
      suggestedPlace: "Ottawa, Canada",
      suggestedParticipants: JSON.stringify([]),
      primarySourceTier: "tier-a",
      assignedLane: "human-review",
      duplicateMatchId: null,
      duplicateSimilarity: 0,
      status: "pending",
      rejectionReason: null,
      createdAt: new Date(),
    });
    await evidenceMod.mergeCandidate(mismatchLinkCandId, ineligibleTargetId, "Senior Editor");
    const ineligibleEvt = store.events.find((e) => e.id === ineligibleTargetId);
    assert.ok(ineligibleEvt?.sourceIds?.includes("src-tier-a-verified-fetch"), "Mismatched source must stay linked for review");
    assert.equal(
      ineligibleEvt?.verificationEligibleSourceIds?.includes("src-tier-a-verified-fetch") ?? false,
      false,
      "Mismatched merge source must not become verification-eligible"
    );
    const verifyIneligibleRes = await evidenceMod.verifyEvent(ineligibleTargetId, "Senior Editor");
    assert.equal(verifyIneligibleRes.success, false, "verifyEvent must not certify using verification-ineligible source links");

    const delayedBody = "2024-07-22 Delayed Fetch Event — London, United Kingdom. Delayed verified official transcript.";
    store.sourceFetches.push({
      id: 9998,
      sourceId: verifyLaterSrcId,
      url: "https://example.gov/delayed-record",
      requestedUrl: "https://example.gov/delayed-record",
      sha256: crypto.createHash("sha256").update(delayedBody).digest("hex"),
      httpStatus: 200,
      rawContent: delayedBody,
      contentType: "text/plain",
      fetchProvenance: "verified-http-fetch",
      fetchedAt: new Date(),
    });
    const afterProofVerify = await evidenceMod.verifyEvent(delayedApproveRes.eventId, "Senior Editor");
    assert.equal(afterProofVerify.success, true);
    assert.notEqual(afterProofVerify.alreadyVerified, true, "verifyEvent must perform a fresh provisional -> verified transition");
    assert.equal(afterProofVerify.verificationStatus, "verified");
    assert.equal(
      store.events.find((e) => e.id === delayedApproveRes.eventId)?.verificationStatus,
      "verified"
    );
    assert.ok(
      store.auditLog.some((a) => a.action === "reviewed-verified" && a.eventId === delayedApproveRes.eventId),
      "verifyEvent must record a reviewed-verified audit entry"
    );

    // 13h. Maintenance writers preserve curated addresses/places, fetch coordinator bounds retries, admin route enforces auth & trims IDs, and gap audit handles missing legacy table
    assert.ok(enrichSql.addressesSql.length > 0, "Enrichment SQL must include generated address upserts");
    assert.ok(
      enrichSql.addressesSql.every(
        (s) =>
          s.includes("COALESCE(public.addresses.street_name, EXCLUDED.street_name)") &&
          /latitude\s*=\s*CASE\s+WHEN public\.addresses\.latitude IS NOT NULL AND public\.addresses\.longitude IS NOT NULL\s+THEN public\.addresses\.latitude\s+ELSE EXCLUDED\.latitude\s+END/.test(s) &&
          /longitude\s*=\s*CASE\s+WHEN public\.addresses\.latitude IS NOT NULL AND public\.addresses\.longitude IS NOT NULL\s+THEN public\.addresses\.longitude\s+ELSE EXCLUDED\.longitude\s+END/.test(s)
      ),
      "Enrichment SQL address upsert must preserve complete stored lat/lng pairs and backfill incomplete pairs"
    );
    assert.ok(
      enrichSql.placesSql.some(
        (s) =>
          s.includes("SELECT 1 FROM public.places WHERE id = 'plc-wolverton-works' OR slug = 'wolverton-works'") &&
          s.includes("ON CONFLICT DO NOTHING")
      ),
      "Prerequisite wolverton-works place insert must tolerate existing slug or ID"
    );
    assert.match(
      syncSrc,
      /COALESCE\(public\.addresses\.street_name,\s*excluded\.street_name\)/,
      "Corpus sync address upsert must preserve existing curated street_name via COALESCE"
    );
    const enrichRunnerSrc = fs.readFileSync(path.join(process.cwd(), "scripts/enrich-database-records.ts"), "utf8");
    assert.match(
      enrichRunnerSrc,
      /await sql\.begin\(async \(tx\) => \{[\s\S]*for \(const stmt of sqls\.addressesSql\)[\s\S]*tx\.unsafe\(stmt\)[\s\S]*for \(const stmt of sqls\.venuesSql\)[\s\S]*tx\.unsafe\(stmt\)[\s\S]*for \(const stmt of sqls\.eventsSql\)[\s\S]*tx\.unsafe\(stmt\)/,
      "enrich-database-records.ts must execute address, venue, and event writes on tx inside one transaction"
    );

    const { createSourceFetchCoordinator } = await vite.ssrLoadModule("/scripts/run-forensic-ingestion.ts");
    let mockHttpCalls = 0;
    const coordinator = createSourceFetchCoordinator(async (url) => {
      mockHttpCalls++;
      if (url.includes("ok-doc")) {
        return { url, requestedUrl: url, httpStatus: 200, sha256: "a".repeat(64) };
      }
      return { url, requestedUrl: url, httpStatus: 503, sha256: "b".repeat(64) };
    }, 2);
    const ok1 = await coordinator.acquire("src-ok-1", "https://example.gov/ok-doc");
    const ok2 = await coordinator.acquire("src-ok-1", "https://example.gov/ok-doc");
    assert.equal(ok1?.httpStatus, 200);
    assert.equal(ok2?.httpStatus, 200);
    const fail1 = await coordinator.acquire("src-fail-1", "https://example.gov/flaky-doc");
    const fail2 = await coordinator.acquire("src-fail-2", "https://example.gov/flaky-doc");
    const fail3 = await coordinator.acquire("src-fail-3", "https://example.gov/flaky-doc");
    const fail4 = await coordinator.acquire("src-fail-4", "https://example.gov/flaky-doc");
    assert.equal(fail1?.httpStatus, 503);
    assert.equal(fail2?.httpStatus, 503);
    assert.equal(fail3?.httpStatus, 503);
    assert.equal(fail4?.httpStatus, 503, "Bounded failure cache must still return non-2xx fetch observation for audit");
    assert.equal(mockHttpCalls, 3, "Coordinator must issue 1 call for cached 2xx and max 2 calls for failing locator");
    const coordStats = coordinator.getStats();
    assert.equal(coordStats.requestsAttempted, 3);
    assert.equal(coordStats.succeededCount, 1);
    assert.equal(coordStats.failedCount, 2);
    assert.equal(coordStats.cacheHits, 3);

    const adminRouteMod = await vite.ssrLoadModule("/app/api/admin/evidence/route.ts");
    const origVercelEnv = process.env.VERCEL_ENV;
    const origSessionSecret = process.env.SESSION_SECRET;
    try {
      process.env.SESSION_SECRET = "test-admin-secret";
      const badSpaceReq = new Request("http://localhost/api/admin/evidence", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer test-admin-secret",
        },
        body: JSON.stringify({ action: "verify_event", eventId: "   " }),
      });
      const badSpaceRes = await adminRouteMod.POST(badSpaceReq);
      assert.equal(badSpaceRes.status, 400, "Whitespace-only eventId must be rejected with 400");

      process.env.VERCEL_ENV = "preview";
      delete process.env.SESSION_SECRET;
      const previewUnauthReq = new Request("http://localhost/api/admin/evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify_event", eventId: "evt-any" }),
      });
      const previewUnauthRes = await adminRouteMod.POST(previewUnauthReq);
      assert.equal(previewUnauthRes.status, 401, "Hosted preview deployments must require admin credentials");

      delete process.env.VERCEL_ENV;
      process.env.DATABASE_URL = "postgresql://user:pass@db.example.com:5432/postgres";
      const remoteDbUnauthRes = await adminRouteMod.POST(previewUnauthReq);
      assert.equal(remoteDbUnauthRes.status, 401, "Non-production runtime with remote DB URL must require admin credentials");
    } finally {
      if (origVercelEnv !== undefined) process.env.VERCEL_ENV = origVercelEnv;
      else delete process.env.VERCEL_ENV;
      if (origSessionSecret !== undefined) process.env.SESSION_SECRET = origSessionSecret;
      else delete process.env.SESSION_SECRET;
      delete process.env.DATABASE_URL;
    }

    const mdCli2Config = JSON.parse(fs.readFileSync(path.join(process.cwd(), ".markdownlint-cli2.jsonc"), "utf8"));
    assert.ok(Array.isArray(mdCli2Config.ignores) && mdCli2Config.ignores.includes(".agents/skills/supabase/**"));
    assert.equal(fs.existsSync(path.join(process.cwd(), ".markdownlintignore")), false);
    const auditScriptSrc = fs.readFileSync(path.join(process.cwd(), "scripts/audit-database-gaps.ts"), "utf8");
    assert.ok(
      auditScriptSrc.includes("to_regclass('public.event_participants')"),
      "audit-database-gaps.ts must guard optional legacy event_participants table queries"
    );
  });

  await t.test("regression checks for PR #44 review findings (regnal ordinals, sub-units, awards, display location, source verification, schema defaults)", async () => {
    const utilsMod = await vite.ssrLoadModule("/lib/rewind/utils.ts");
    const verifMod = await vite.ssrLoadModule("/lib/ingestion/source-verification.ts");

    // 1. REGNAL_ORDINAL_REGEX: Pope John XXIII preserves "John" rather than treating "XXIII" as surname
    const popeParts = utilsMod.extractPersonNameParts({ displayName: "Pope John XXIII" });
    assert.equal(popeParts.lastName, "John", `Expected lastName "John" for Pope John XXIII, got "${popeParts.lastName}"`);

    // 2. SUB_UNIT_DESIGNATOR_RE: Flat Alpha vs Flat Beta stay distinct; Tower Hamlets is not treated as a sub-unit
    assert.equal(
      utilsMod.matchesStreetAddressIdentity("10 High St, Flat Alpha", "10 High St, Flat Beta"),
      false,
      "Flat Alpha and Flat Beta at the same street address must remain distinct"
    );
    assert.equal(
      utilsMod.matchesStreetAddressIdentity("10 High St, Tower Hamlets", "10 High St"),
      true,
      "Borough name Tower Hamlets must not be stripped/matched as a building sub-unit"
    );

    // 3. filterDistinctAwards: distinct British/European orders sharing two tokens stay distinct
    const distinctAwards = utilsMod.filterDistinctAwards(
      [{ title: "Order of Saint George", year: 1990 }],
      [
        { title: "Order of Saint George", yearReceived: "1990" },
        { title: "Order of Saint Michael and Saint George", yearReceived: "1990" },
      ]
    );
    assert.equal(
      distinctAwards.length,
      1,
      "Order of Saint George collapses with its matching milestone while Order of Saint Michael and Saint George stays distinct"
    );
    assert.equal(distinctAwards[0].title, "Order of Saint Michael and Saint George");

    // 4. resolveEventDisplayLocation separates distinct explicit addresses from linked venues
    const divergedLoc = utilsMod.resolveEventDisplayLocation({
      venueName: "Central Convention Hall",
      address: "14 Downing Street, London",
      city: "London",
      country: "United Kingdom",
      locationIsFallback: false,
    });
    assert.equal(divergedLoc.primaryVenueLabel, "14 Downing Street, London");
    assert.equal(divergedLoc.linkedVenueLabel, "Central Convention Hall");

    const fallbackLoc = utilsMod.resolveEventDisplayLocation({
      venueName: "Central Convention Hall",
      address: "14 Downing Street, London",
      city: "London",
      country: "United Kingdom",
      locationIsFallback: true,
    });
    assert.equal(fallbackLoc.primaryVenueLabel, "Central Convention Hall");
    assert.equal(fallbackLoc.linkedVenueLabel, null);

    const matchingLoc = utilsMod.resolveEventDisplayLocation({
      venueName: "10 Downing Street",
      address: "10 Downing Street, London",
      city: "London",
      country: "United Kingdom",
      locationIsFallback: false,
    });
    assert.equal(matchingLoc.linkedVenueLabel, null);

    // 5. source-verification: strip URL fragment, reject HTTP 204 & empty body, reject subvenue & exact-time conflicts, reject uncorroborated body
    assert.equal(
      verifMod.normalizeHttpResourceLocator("https://hansard.parliament.uk/debates/2024#section-3"),
      "https://hansard.parliament.uk/debates/2024",
      "normalizeHttpResourceLocator must strip URL fragments"
    );

    const sampleSource = {
      id: "src-pr44-reg",
      tier: "tier-a",
      sourceType: "official-transcript",
      url: "https://example.gov/record",
    };
    const emptySha = crypto.createHash("sha256").update("").digest("hex");
    const nonEmpty204Body = "Official transcript content for 204 status rule isolation";
    const nonEmpty204Sha = crypto.createHash("sha256").update(nonEmpty204Body).digest("hex");
    assert.equal(
      verifMod.isQualifyingPrimaryVerificationSource(sampleSource, [
        {
          sourceId: "src-pr44-reg",
          fetchProvenance: "verified-http-fetch",
          url: "https://example.gov/record",
          httpStatus: 204,
          sha256: nonEmpty204Sha,
          rawContent: nonEmpty204Body,
        },
      ]),
      false,
      "HTTP 204 must not qualify as primary verification evidence even with a non-empty digest-valid body"
    );
    assert.equal(
      verifMod.isQualifyingPrimaryVerificationSource(sampleSource, [
        {
          sourceId: "src-pr44-reg",
          fetchProvenance: "verified-http-fetch",
          url: "https://example.gov/record",
          httpStatus: 200,
          sha256: emptySha,
          rawContent: "",
        },
      ]),
      false,
      "HTTP 200 with empty-body digest and no stored text must not qualify as primary verification evidence"
    );
    assert.equal(
      verifMod.isQualifyingPrimaryVerificationSource(sampleSource, [
        {
          sourceId: "src-pr44-reg",
          fetchProvenance: "verified-http-fetch",
          url: "https://example.gov/record",
          httpStatus: 200,
          sha256: nonEmpty204Sha,
          rawContent: nonEmpty204Body,
        },
      ]),
      true,
      "Positive control: valid HTTP 200 verified-http-fetch with matching non-empty digest must qualify"
    );

    const subvenueConflict = verifMod.candidateDescribesTargetEvent({
      candidate: {
        suggestedTitle: "Annual Bilateral Press Conference",
        suggestedDate: "2024-05-10",
        suggestedPlace: "The White House",
        duplicateMatchId: "evt-wh-1",
        duplicateSimilarity: 0.9,
      },
      data: {
        subvenue: "Rose Garden",
      },
      targetEvent: {
        id: "evt-wh-1",
        title: "Annual Bilateral Press Conference",
        startDate: "2024-05-10",
        subvenue: "East Room",
      },
      targetVenue: "The White House",
      targetSubvenue: "East Room",
    });
    assert.equal(subvenueConflict, false, "Distinct subvenues must prevent automatic duplicate merge promotion");

    const timeConflict = verifMod.candidateDescribesTargetEvent({
      candidate: {
        suggestedTitle: "Parliamentary Question Time",
        suggestedDate: "2024-05-10",
        suggestedPlace: "Palace of Westminster",
        duplicateMatchId: "evt-uk-1",
        duplicateSimilarity: 0.92,
      },
      data: {
        utcStartTime: "2024-05-10T10:00:00Z",
        utcEndTime: "2024-05-10T11:00:00Z",
      },
      targetEvent: {
        id: "evt-uk-1",
        title: "Parliamentary Question Time",
        startDate: "2024-05-10",
        utcStartTime: "2024-05-10T16:00:00Z",
        utcEndTime: "2024-05-10T17:00:00Z",
      },
      targetVenue: "Palace of Westminster",
    });
    assert.equal(timeConflict, false, "Non-overlapping exact UTC timestamps must prevent duplicate merge promotion");

    assert.equal(
      verifMod.fetchedDocumentCorroboratesCandidate(
        {
          sourceId: "src-mismatch",
          fetchProvenance: "verified-http-fetch",
          url: "https://example.gov/hansard",
          httpStatus: 200,
          sha256: crypto.createHash("sha256").update("Unrelated fisheries quota debate from 2019").digest("hex"),
          rawContent: "Unrelated fisheries quota debate from 2019",
        },
        {
          title: "Geneva Middle East Peace Summit",
          startDate: "2024-08-12",
          venue: "Palais des Nations",
          city: "Geneva",
          participants: [{ name: "António Guterres" }],
        }
      ),
      false,
      "Unrelated fetched document body must not corroborate candidate metadata"
    );

    // 6. event_sources.verification_eligible defaults to false in both schema.ts and migration SQL
    const schemaSrc = fs.readFileSync(path.join(process.cwd(), "db/schema.ts"), "utf8");
    assert.match(
      schemaSrc,
      /verificationEligible:\s*boolean\("verification_eligible"\)\.default\(false\)\.notNull\(\)/,
      "db/schema.ts must default verification_eligible to false"
    );
    const migSrc = fs.readFileSync(
      path.join(process.cwd(), "supabase/migrations/20260904150000_event_sources_verification_eligible.sql"),
      "utf8"
    );
    assert.match(
      migSrc,
      /verification_eligible\s+boolean\s+not\s+null\s+default\s+false/i,
      "verification_eligible migration must default to false"
    );
  });
});
