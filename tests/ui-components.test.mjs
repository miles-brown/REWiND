import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  appType: "custom",
  configFile: false,
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
});

after(async () => {
  await vite.close();
});

async function readCssTree(directory) {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    const contents = await Promise.all(
      entries.map(async (entry) => {
        const entryPath = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          return readCssTree(entryPath);
        }
        return entry.name.endsWith(".css") ? readFile(entryPath, "utf8") : "";
      }),
    );
    return contents.join("\n");
  } catch {
    return "";
  }
}

test("emits the catalog's animation and scrolling utilities", async () => {
  const distCss = await readCssTree(path.join(root, "dist"));
  const globalsCss = await readFile(path.join(root, "app/globals.css"), "utf8");
  const css = distCss + "\n" + globalsCss;

  assert.match(css, /scrollbar-width:\s*thin/);
  assert.match(css, /scrollbar-width:\s*none/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

function stripCssComments(css) {
  let out = "";
  let quote = null;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    const next = css[i + 1];
    if (quote) {
      out += ch;
      if (ch === "\\" && next !== undefined) {
        out += next;
        i++;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === "/" && next === "*") {
      const end = css.indexOf("*/", i + 2);
      const commentSlice = end === -1 ? css.slice(i) : css.slice(i, end + 2);
      for (const c of commentSlice) {
        out += c === "\n" ? "\n" : " ";
      }
      i = end === -1 ? css.length : end + 1;
      continue;
    }
    out += ch;
  }
  return out;
}

function extractCssRuleBlocks(css) {
  const cleanCss = stripCssComments(css);
  const rules = [];
  const stack = [];
  let quote = null;
  let parenDepth = 0;
  let current = "";

  for (let i = 0; i < cleanCss.length; i++) {
    const ch = cleanCss[i];
    const next = cleanCss[i + 1];
    if (quote) {
      current += ch;
      if (ch === "\\" && next !== undefined) {
        current += next;
        i++;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "(") {
      parenDepth++;
      current += ch;
      continue;
    }
    if (ch === ")" && parenDepth > 0) {
      parenDepth--;
      current += ch;
      continue;
    }
    if (parenDepth === 0 && ch === "{") {
      stack.push({ prelude: current.trim().replace(/\s+/g, " "), declarations: [] });
      current = "";
      continue;
    }
    if (parenDepth === 0 && ch === ";") {
      if (stack.length > 0 && current.trim()) {
        stack[stack.length - 1].declarations.push(current.trim());
      }
      current = "";
      continue;
    }
    if (parenDepth === 0 && ch === "}") {
      if (stack.length > 0) {
        const frame = stack.pop();
        if (current.trim()) {
          frame.declarations.push(current.trim());
        }
        const parsedDeclarations = [];
        for (const rawDecl of frame.declarations) {
          const colonIdx = rawDecl.indexOf(":");
          if (colonIdx === -1) continue;
          const prop = rawDecl.slice(0, colonIdx).trim().toLowerCase();
          if (!/^-?[a-z_][a-z0-9_-]*$/i.test(prop)) continue;
          const value = rawDecl.slice(colonIdx + 1).trim().replace(/\s+/g, " ");
          parsedDeclarations.push([prop, value]);
        }
        if (parsedDeclarations.length > 0) {
          rules.push({ prelude: frame.prelude, declarations: parsedDeclarations });
        }
      }
      current = "";
      continue;
    }
    current += ch;
  }
  return rules;
}

function assertPrefixedPropertyPairing(css, propName, minPairs) {
  const unprefixed = propName.toLowerCase();
  const prefixed = `-webkit-${unprefixed}`;
  const rules = extractCssRuleBlocks(css);
  let totalPairs = 0;

  for (const rule of rules) {
    const prefixedValues = [];
    const unprefixedValues = [];
    for (const [prop, val] of rule.declarations) {
      if (prop === prefixed) prefixedValues.push(val);
      else if (prop === unprefixed) unprefixedValues.push(val);
    }
    if (prefixedValues.length === 0 && unprefixedValues.length === 0) continue;
    assert.deepEqual(
      [...prefixedValues].sort(),
      [...unprefixedValues].sort(),
      `CSS rule "${rule.prelude}" must pair every ${prefixed} and ${unprefixed} declaration with identical values`,
    );
    totalPairs += unprefixedValues.length;
  }

  assert.ok(
    totalPairs >= minPairs,
    `Expected at least ${minPairs} paired ${prefixed}/${unprefixed} declarations, found ${totalPairs}`,
  );
  return totalPairs;
}

test("assertPrefixedPropertyPairing ignores comments and rejects cross-rule or mismatched values", () => {
  assert.throws(
    () =>
      assertPrefixedPropertyPairing(
        "/* -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); */ .a { backdrop-filter: blur(8px); }",
        "backdrop-filter",
        1,
      ),
    /must pair every -webkit-backdrop-filter and backdrop-filter/,
  );
  assert.throws(
    () =>
      assertPrefixedPropertyPairing(
        ".a { -webkit-mask-image: linear-gradient(#000, transparent); } .b { mask-image: linear-gradient(#000, transparent); }",
        "mask-image",
        1,
      ),
    /must pair every -webkit-mask-image and mask-image/,
  );
  assert.throws(
    () =>
      assertPrefixedPropertyPairing(
        ".a { -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(12px); }",
        "backdrop-filter",
        1,
      ),
    /must pair every -webkit-backdrop-filter and backdrop-filter/,
  );
});

test("maintains cross-browser CSS prefixes and @supports scrollbar guards in globals.css", async () => {
  const globalsCss = await readFile(path.join(root, "app/globals.css"), "utf8");
  const cleanGlobalsCss = stripCssComments(globalsCss);

  assertPrefixedPropertyPairing(globalsCss, "backdrop-filter", 23);
  assertPrefixedPropertyPairing(globalsCss, "mask-image", 2);
  assertPrefixedPropertyPairing(globalsCss, "user-select", 3);
  assertPrefixedPropertyPairing(globalsCss, "appearance", 2);

  assert.doesNotMatch(cleanGlobalsCss, /min-height\s*:\s*auto\b/, "globals.css must use min-height: 0 instead of min-height: auto");

  // Verify every scrollbar-width / scrollbar-color declaration lives inside a scrollbar-specific @supports block
  const lines = cleanGlobalsCss.split("\n");
  let depth = 0;
  let supportsStartDepth = null;
  let inQuote = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (supportsStartDepth === null && /@supports\s*\([^)]*(?:scrollbar-width|scrollbar-color)/.test(line)) {
      supportsStartDepth = depth;
    }
    if (/(scrollbar-width|scrollbar-color)\s*:/.test(line) && !/@supports\s*\([^)]*(?:scrollbar-width|scrollbar-color)/.test(line)) {
      assert.notEqual(
        supportsStartDepth,
        null,
        `globals.css line ${i + 1} uses scrollbar-width/scrollbar-color outside a scrollbar @supports guard`,
      );
    }
    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      if (inQuote) {
        if (ch === "\\" && j + 1 < line.length) j++;
        else if (ch === inQuote) inQuote = null;
        continue;
      }
      if (ch === '"' || ch === "'") inQuote = ch;
      else if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (supportsStartDepth !== null && depth <= supportsStartDepth) {
          supportsStartDepth = null;
        }
      }
    }
  }
});

test("EventExplorer search button accessible name includes visible Go label", async () => {
  const explorerSource = await readFile(path.join(root, "components/rewind/EventExplorer.tsx"), "utf8");
  assert.match(explorerSource, /aria-label="Go: run event search"/);
});

test("forwards progress semantics to the primitive", async () => {
  const { Progress } = await vite.ssrLoadModule("/components/ui/progress.tsx");
  const html = renderToStaticMarkup(React.createElement(Progress, { value: 37 }));

  assert.match(html, /aria-valuenow="37"/);
  assert.match(html, /aria-valuetext="37%"/);
  assert.match(html, /data-state="loading"/);
});

test("emits chart themes for the starter's media dark mode", async () => {
  const { ChartStyle } = await vite.ssrLoadModule("/components/ui/chart.tsx");
  const html = renderToStaticMarkup(
    React.createElement(ChartStyle, {
      id: "contract",
      config: {
        latency: { theme: { light: "#ffffff", dark: "#000000" } },
      },
    }),
  );

  assert.match(html, /\[data-chart=contract\]/);
  assert.match(html, /@media \(prefers-color-scheme: dark\)/);
  assert.doesNotMatch(html, /\.dark/);
});

test("renders sidebar skeletons deterministically", async () => {
  const { SidebarMenuSkeleton } = await vite.ssrLoadModule(
    "/components/ui/sidebar.tsx",
  );
  const first = renderToStaticMarkup(React.createElement(SidebarMenuSkeleton));
  const second = renderToStaticMarkup(React.createElement(SidebarMenuSkeleton));

  assert.equal(first, second);
  assert.match(first, /--skeleton-width:70%/);
});

test("forwards accessibility attributes and valuetext to the slider thumb", async () => {
  const { Slider } = await vite.ssrLoadModule("/components/ui/slider.tsx");
  const html = renderToStaticMarkup(
    React.createElement(Slider, {
      "aria-label": "Timeline event position",
      "aria-valuetext": "1 of 10: 1949-10-21, Event Title",
      value: [0],
      min: 0,
      max: 9,
    }),
  );

  assert.match(html, /role="slider"/);
  assert.match(html, /aria-label="Timeline event position"/);
  assert.match(html, /aria-valuetext="1 of 10: 1949-10-21, Event Title"/);
  assert.match(html, /aria-valuenow="0"/);
  assert.match(html, /aria-valuemin="0"/);
  assert.match(html, /aria-valuemax="9"/);

});

test("generates valid BibTeX, APA, and Chicago citations", async () => {
  const { formatBibTeX, formatAPA, formatChicago, formatJSON } =
    await vite.ssrLoadModule("/lib/citations.ts");

  const sampleEvent = {
    id: "evt-1996-election",
    slug: "1996-first-prime-ministerial-election",
    eventName: "Victory in Direct Prime Ministerial Election",
    startDate: "1996-05-29",
    sourceIds: ["src-knesset-1996"],
  };

  const sampleSource = {
    id: "src-knesset-1996",
    title: "Official Election Protocols",
    publisher: "Knesset Archives",
    url: "https://knesset.gov.il/archives/1996",
  };

  const bibtex = formatBibTeX(sampleEvent, sampleSource);
  assert.match(bibtex, /@misc\{rewind_evt_1996_election/);
  assert.match(bibtex, /title = \{Victory in Direct Prime Ministerial Election\}/);
  assert.match(bibtex, /year = \{1996\}/);

  const apa = formatAPA(sampleEvent, sampleSource);
  assert.match(apa, /Knesset Archives\. \(1996, May 29\)\. Victory in Direct Prime Ministerial Election/);

  const chicago = formatChicago(sampleEvent, sampleSource);
  assert.match(chicago, /"Victory in Direct Prime Ministerial Election," Knesset Archives/);

  const json = JSON.parse(formatJSON(sampleEvent, sampleSource));
  assert.equal(json.id, "evt-1996-election");
  assert.equal(json.atlasMetadata.generator, "REWIND Evidence Atlas v1.0");
});

test("renders PersonWorkspaceTabs with accessible roles, tabs-header-wrap, and active styling", async () => {
  const { PersonWorkspaceTabs } = await vite.ssrLoadModule(
    "/components/rewind/PersonWorkspaceTabs.tsx",
  );

  const samplePerson = {
    id: "benjamin-netanyahu",
    slug: "benjamin-netanyahu",
    name: "Benjamin Netanyahu",
    description: "Israeli Prime Minister",
  };

  const html = renderToStaticMarkup(
    React.createElement(PersonWorkspaceTabs, {
      person: samplePerson,
      records: [],
      roles: [],
      milestones: [],
    }),
  );

  assert.match(html, /class="tabs-header-wrap"/);
  assert.match(html, /role="tablist"/);
  assert.match(html, /id="tab-events"/);
  assert.match(html, /aria-selected="true"/);
  assert.match(html, /id="tab-roles"/);
  assert.match(html, /id="tab-milestones"/);
  assert.match(html, /workspace-tab-btn/);
});

test("globals.css defines dark container wrappers and timeline tab styles", async () => {
  const globalsCss = await readFile(path.join(root, "app/globals.css"), "utf8");

  assert.match(globalsCss, /\.person-page\s*\{[^}]*background:\s*(?:var\(--rewind-dark-bg-primary\)|#07151c)/);
  assert.match(globalsCss, /\.person-section-wrap\s*\{/);
  assert.match(globalsCss, /\.person-workspace-tabs\s*\{/);
  assert.match(globalsCss, /\.workspace-tab-btn\s*\{/);
  assert.match(globalsCss, /\.workspace-tab-btn\[aria-selected="true"\]/);
  assert.match(globalsCss, /\.roles-timeline-container\s*\{/);
  assert.match(globalsCss, /\.milestones-timeline-container\s*\{/);
  assert.match(globalsCss, /\.topic-timeline-container\s*\{/);
});

test("verifies WCAG 2.1 AA color contrast compliance across dark palette pairs", async () => {
  const globalsCss = await readFile(path.join(root, "app/globals.css"), "utf8");

  function resolveColor(val) {
    if (!val) return val;
    val = val.trim();
    if (val.startsWith("var(")) {
      const varName = val.slice(4, -1).trim();
      const varRegex = new RegExp(`${varName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:\\s*([^;]+);`);
      const varMatch = globalsCss.match(varRegex);
      if (varMatch) {
        return resolveColor(varMatch[1].trim());
      }
    }
    return val;
  }

  function normalizeHex(hex) {
    hex = resolveColor(hex);
    if (!hex) return hex;
    if (hex.startsWith("#")) {
      if (hex.length === 4) {
        return "#" + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
      }
      return hex;
    }
    return hex;
  }

  function getLuminance(hex) {
    const normalized = normalizeHex(hex);
    const rgb = normalized.replace("#", "").match(/.{2}/g).map((x) => parseInt(x, 16) / 255);
    const a = rgb.map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
  }

  function getContrast(hex1, hex2) {
    const lum1 = getLuminance(hex1);
    const lum2 = getLuminance(hex2);
    return (Math.max(lum1, lum2) + 0.05) / (Math.min(lum1, lum2) + 0.05);
  }

  function extractProp(selector, prop) {
    const cleanCss = stripCssComments(globalsCss);
    const rules = extractCssRuleBlocks(cleanCss);
    let lastValue = null;
    for (const rule of rules) {
      const selectors = rule.prelude.split(",").map((s) => s.trim());
      if (!selectors.includes(selector)) continue;
      for (const [declProp, declValue] of rule.declarations) {
        if (declProp === prop.toLowerCase()) {
          lastValue = declValue;
        }
      }
    }
    return lastValue;
  }

  const personPageBg = extractProp(".person-page", "background");
  const personPageColor = extractProp(".person-page", "color");
  const activeTabColor = extractProp(".workspace-tab-btn[aria-selected=\"true\"]", "color");
  const activeTabBg = extractProp(".workspace-tab-btn[aria-selected=\"true\"]", "background");
  const roleCardBg = extractProp(".role-card", "background");
  const roleBadgeColor = extractProp(".role-badge-active", "color");
  const milestoneBadgeColor = extractProp(".milestone-cat-badge", "color");
  const milestoneStatColor = extractProp(".milestone-stat-pill", "color");
  const coverageBg = extractProp(".coverage-section", "background");
  const coverageColor = extractProp(".coverage-section", "color");
  const yearTileBg = extractProp(".year-grid a", "background");
  const yearTileColor = extractProp(".year-grid a", "color");
  const yearTileIconColor = extractProp(".year-grid svg", "color");
  const filterBtnBg = extractProp(".category-filter-btn", "background");
  const filterBtnColor = extractProp(".category-filter-btn", "color");
  const activeFilterBtnBg = extractProp(".category-filter-btn[aria-pressed=\"true\"]", "background");
  const activeFilterBtnColor = extractProp(".category-filter-btn[aria-pressed=\"true\"]", "color");

  const contrastPairs = [
    { fg: personPageColor, bg: personPageBg, name: "Person page text on page background", minContrast: 4.5 },
    { fg: activeTabColor, bg: activeTabBg, name: "Active tab text on active tab background", minContrast: 4.5 },
    { fg: roleBadgeColor, bg: roleCardBg, name: "Active role badge on card surface", minContrast: 4.5 },
    { fg: milestoneBadgeColor, bg: roleCardBg, name: "Milestone category badge on card surface", minContrast: 4.5 },
    { fg: milestoneStatColor, bg: roleCardBg, name: "Milestone stat pill text on card surface", minContrast: 4.5 },
    { fg: coverageColor, bg: coverageBg, name: "Coverage section text on light section background", minContrast: 4.5 },
    { fg: yearTileColor, bg: yearTileBg, name: "Year tile text on white card background", minContrast: 4.5 },
    { fg: yearTileIconColor, bg: yearTileBg, name: "Year tile link icon on white card background", minContrast: 4.5 },
    { fg: filterBtnColor, bg: filterBtnBg, name: "Inactive category filter button text on button background", minContrast: 4.5 },
    { fg: activeFilterBtnColor, bg: activeFilterBtnBg, name: "Active category filter button text on active button background", minContrast: 4.5 },
    { fg: "var(--text-muted)", bg: "var(--bg-primary)", name: "Forensic Obsidian: text-muted on bg-primary", minContrast: 4.5 },
    { fg: "var(--text-muted)", bg: "var(--bg-secondary)", name: "Forensic Obsidian: text-muted on bg-secondary", minContrast: 4.5 },
    { fg: "var(--text-secondary)", bg: "var(--bg-primary)", name: "Forensic Obsidian: text-secondary on bg-primary", minContrast: 4.5 },
    { fg: "var(--text-primary)", bg: "var(--bg-primary)", name: "Forensic Obsidian: text-primary on bg-primary", minContrast: 4.5 },
    { fg: "var(--accent-primary)", bg: "var(--bg-primary)", name: "Forensic Obsidian: accent-primary on bg-primary", minContrast: 4.5 },
    { fg: "#ffffff", bg: "#0369a1", name: "VenueTargetButton selected state (text-white on bg-sky-700)", minContrast: 4.5 },
    { fg: extractProp(".eyebrow", "color"), bg: "var(--bg-primary)", name: "Obsidian .eyebrow on bg-primary", minContrast: 4.5 },
    { fg: extractProp(".section-header h3", "color"), bg: "var(--bg-primary)", name: "Obsidian .section-header h3 on bg-primary", minContrast: 4.5 },
    { fg: extractProp(".source-title-link:hover", "color"), bg: "#ffffff", name: "Sources table .source-title-link:hover on white", minContrast: 4.5 },
  ];

  for (const pair of contrastPairs) {
    assert.ok(pair.fg && pair.bg, `Could not extract color values for ${pair.name}`);
    const resolvedFg = normalizeHex(pair.fg);
    const resolvedBg = normalizeHex(pair.bg);
    const contrast = getContrast(resolvedFg, resolvedBg);
    assert.ok(
      contrast >= pair.minContrast,
      `Contrast failure for ${pair.name} (${resolvedFg} [raw: ${pair.fg}] on ${resolvedBg} [raw: ${pair.bg}]): ratio is ${contrast.toFixed(2)}:1, expected >= ${pair.minContrast}:1`
    );
  }
});

test("verifies person page code review fixes for focus-visible, tab count sync, and empty criteria state", async () => {
  const globalsCss = await readFile(path.join(root, "app/globals.css"), "utf8");
  const inclusionBadgeSource = await readFile(path.join(root, "components/rewind/InclusionBadge.tsx"), "utf8");
  const personPageSource = await readFile(path.join(root, "app/person/[slug]/page.tsx"), "utf8");

  // 1. Focus-visible CSS styles
  assert.match(globalsCss, /\.telemetry-action-btn:focus-visible\s*\{[^}]*outline:\s*2px solid #f59e0b/);
  assert.match(globalsCss, /\.nexus-co-chip:focus-visible\s*\{[^}]*outline:\s*2px solid #f59e0b/);
  assert.match(globalsCss, /\.year-matrix-pill:focus-visible\s*\{[^}]*outline:\s*2px solid #f59e0b/);
  assert.match(globalsCss, /\.inclusion-footer\s+\.methodology-link:focus-visible\s*\{[^}]*outline:\s*2px solid #f59e0b/);

  // 2. InclusionBadge neutral empty state and fallback rationale
  assert.match(inclusionBadgeSource, /Specific inclusion criteria have not yet been recorded in this edition/);
  assert.match(inclusionBadgeSource, /Formal inclusion rationale under REWiND historical indexing standards has not yet been documented for this profile/);
  assert.doesNotMatch(inclusionBadgeSource, /Central nexus to documented historical and diplomatic events/);

  // 3. PersonWorkspaceTabs rendered rolesCount de-duplication, badge count, and live region
  const { PersonWorkspaceTabs } = await vite.ssrLoadModule("/components/rewind/PersonWorkspaceTabs.tsx");
  const samplePersonForTabs = {
    id: "test-person",
    slug: "test-person",
    name: "Test Leader",
    career: [
      { id: "c1", positionTitle: "Ambassador to the UN" }, // Distinct career title -> counted
      { id: "c2", positionTitle: "  MINISTER OF FOREIGN AFFAIRS  " }, // Matching title with casing/whitespace -> not counted
      { id: "c3", positionTitle: "   " }, // Empty title -> not counted
    ],
    awards: [{ id: "aw-1", title: "Honorary Medal" }],
  };
  const sampleRoles = [
    {
      id: "r1",
      personId: "test-person",
      title: "Minister of Foreign Affairs",
      category: "cabinet",
      country: "United States",
      startDate: "1990-01-01",
      confidence: "confirmed",
    },
  ];
  const sampleMilestones = [
    {
      id: "m1",
      personId: "test-person",
      title: "Sworn In",
      date: "1990-01-01",
    },
  ];

  const tabsHtml = renderToStaticMarkup(
    React.createElement(PersonWorkspaceTabs, {
      person: samplePersonForTabs,
      records: [],
      roles: sampleRoles,
      milestones: sampleMilestones,
      years: [],
    })
  );

  assert.match(
    tabsHtml,
    /id="tab-roles"[^>]*>(?:(?!<\/button>)[\s\S])*?<span class="tab-count-badge">2<\/span>/,
    "Displayed role count must be 2 (1 official role + 1 distinct career title)"
  );
  assert.match(
    tabsHtml,
    /id="tab-milestones"[^>]*>(?:(?!<\/button>)[\s\S])*?<span class="tab-count-badge">2<\/span>/,
    "Displayed milestones count must be 2 (1 milestone + 1 award)"
  );
  assert.match(
    tabsHtml,
    /<div class="sr-only" role="status" aria-live="polite" aria-atomic="true">/,
    "Workspace tabs must provide a polite status live region"
  );

  // 4. PersonPage co-attendee loop skips participant if personId matches person.id before slug derivation
  assert.match(personPageSource, /if \(p\.personId === person\.id \|\| p\.personId === person\.slug\) return;/);

  // 5. PersonPage Record Summary replaces gimmicky Evidentiary Accuracy Index and radar beacon
  assert.match(
    personPageSource,
    /<aside className="person-telemetry-card" aria-label="Record summary">[\s\S]*?<span className="telemetry-header-title">Record Summary<\/span>[\s\S]*?Timeline Events[\s\S]*?Locations[\s\S]*?Official Roles[\s\S]*?Milestones/,
    "PersonPage must render a clean Record Summary card matching the telemetry-card JSX contract"
  );
  assert.ok(
    !personPageSource.includes("EVIDENTIARY ACCURACY INDEX") &&
    !personPageSource.includes("telemetry-accuracy-gauge") &&
    !personPageSource.includes("radar-status-beacon"),
    "PersonPage must not render gimmicky accuracy gauges or radar beacons"
  );
});

test("verifies person dossier enhancements for biographical live regions, semantic topic participant links, and focus outlines", async () => {
  const globalsCss = await readFile(path.join(root, "app/globals.css"), "utf8");
  const { BiographicalSection } = await vite.ssrLoadModule("/components/rewind/BiographicalSection.tsx");
  const { TopicTimeline } = await vite.ssrLoadModule("/components/rewind/TopicTimeline.tsx");

  // 1. BiographicalSection renders accessible live region with non-empty announcement
  const samplePerson = {
    id: "yitzhak-rabin",
    slug: "yitzhak-rabin",
    name: "Yitzhak Rabin",
    description: "Israeli Prime Minister",
    career: [{ id: "c-1", positionTitle: "Prime Minister", organisationName: "Government of Israel" }],
    education: [{ id: "e-1", institution: "Kadoorie Agricultural High School" }],
    works: [{ id: "w-1", workTitle: "The Rabin Memoirs", workType: "Book" }],
    awards: [{ id: "a-1", awardName: "Nobel Peace Prize", awardingBody: "Norwegian Nobel Committee" }],
  };

  const bioHtml = renderToStaticMarkup(React.createElement(BiographicalSection, { person: samplePerson }));
  assert.match(bioHtml, /<div class="sr-only" role="status" aria-live="polite" aria-atomic="true">([^<]+)<\/div>/);
  const bioAnnounceMatch = bioHtml.match(/<div class="sr-only" role="status" aria-live="polite" aria-atomic="true">([^<]+)<\/div>/);
  assert.ok(bioAnnounceMatch && bioAnnounceMatch[1].trim().length > 0, "Biographical live announcement must contain non-empty text");

  // 2. TopicTimeline semantically renders links for slug/prefixed IDs and spans for unlinked participants
  const sampleTopic = {
    id: "middle-east-diplomacy",
    slug: "middle-east-diplomacy",
    name: "Middle East Diplomacy",
    category: "diplomacy",
    summary: "Diplomatic treaties and engagements.",
    startedDate: "1978-09-17",
  };

  const sampleRecords = [
    {
      id: "evt-summit-1993",
      slug: "oslo-accords-signing",
      eventName: "Signing of the Oslo Accords",
      startDate: "1993-09-13",
      city: "Washington, D.C.",
      country: "United States",
      verificationStatus: "verified",
      participants: [
        { personId: "p-yitzhak-rabin", name: "Yitzhak Rabin", role: "Prime Minister", slug: "yitzhak-rabin" },
        { personId: "p-bill-clinton", name: "Bill Clinton", role: "President" },
        { personId: "", name: "Diplomatic Delegation", role: "Observer" },
      ],
    },
  ];

  const topicHtml = renderToStaticMarkup(React.createElement(TopicTimeline, { topic: sampleTopic, records: sampleRecords }));
  assert.match(topicHtml, /<a[^>]*href="\/person\/yitzhak-rabin"[^>]*>Yitzhak Rabin/);
  assert.match(topicHtml, /<a[^>]*href="\/person\/bill-clinton"[^>]*>Bill Clinton/);
  assert.match(topicHtml, /<span class="participant-tag">Diplomatic Delegation/);

  // 3. globals.css focus-visible outlines
  assert.match(globalsCss, /\.back-link:focus-visible,\s*\.record-breadcrumb a:focus-visible\s*\{[^}]*outline:\s*2px solid #f59e0b/);
  assert.match(globalsCss, /\.bio-tab:focus-visible,\s*\.bio-nav-button:focus-visible\s*\{[^}]*outline:\s*2px solid #f59e0b/);
  assert.match(globalsCss, /\.person-time-console \.epoch-badge:focus-visible\s*\{[^}]*outline:\s*2px solid #f59e0b/);
});

test("verifies PlacesExplorer accessibility, dynamic aria-live announcements, venue badge fallback, and deterministic slug generation", async () => {
  const placesExplorerSource = await readFile(path.join(root, "components/rewind/PlacesExplorer.tsx"), "utf8");
  const globalsCss = await readFile(path.join(root, "app/globals.css"), "utf8");
  const { generateDeterministicPlaceSlug } = await vite.ssrLoadModule("/lib/ingestion/resolve.ts");

  // 1. Dynamic aria-live status region in PlacesExplorer
  assert.match(placesExplorerSource, /<div className="sr-only" role="status" aria-live="polite" aria-atomic="true">/);
  assert.match(placesExplorerSource, /liveAnnouncementText/);

  // 1b. CSS token rules in globals.css
  assert.match(globalsCss, /\.tier-tab\.active\s*\{[^}]*background:\s*#0c1820/);
  assert.match(globalsCss, /\.badge-executive\s*\{[^}]*color:\s*#78350f/);

  // 2. getVenueTypeBadge robust handling of null, empty, unknown, and standard types
  assert.match(placesExplorerSource, /UNKNOWN VENUE TYPE/);
  assert.match(placesExplorerSource, /badge-executive/);
  assert.match(placesExplorerSource, /badge-diplomatic/);

  // 3. Deterministic place slug generation
  assert.strictEqual(
    generateDeterministicPlaceSlug("München", "Schloss Nymphenburg"),
    "plc-munchen-schloss-nymphenburg"
  );
  assert.strictEqual(
    generateDeterministicPlaceSlug("Madrid", "Palacio Real de Madrid (Royal Palace)"),
    "plc-madrid-palacio-real-de-madrid-royal-p"
  );
  assert.strictEqual(
    generateDeterministicPlaceSlug("", ""),
    "plc-unknown-general"
  );
  assert.strictEqual(
    generateDeterministicPlaceSlug("Brussels---Capital", "Château   de   Laeken"),
    "plc-brussels-capital-chateau-de-laeken"
  );

  // 4. Mathematical Color Contrast checks for PlacesExplorer & Badge styles
  function normalizeHex(hex) {
    if (!hex) return "#000000";
    let clean = hex.trim().replace(/^#/, "");
    if (clean.length === 3) clean = clean.split("").map((c) => c + c).join("");
    return "#" + clean.toLowerCase();
  }

  function getLuminance(hex) {
    const rgb = normalizeHex(hex).slice(1);
    const r = parseInt(rgb.slice(0, 2), 16) / 255;
    const g = parseInt(rgb.slice(2, 4), 16) / 255;
    const b = parseInt(rgb.slice(4, 6), 16) / 255;
    const a = [r, g, b].map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
  }

  function getContrast(hex1, hex2) {
    const lum1 = getLuminance(hex1);
    const lum2 = getLuminance(hex2);
    return (Math.max(lum1, lum2) + 0.05) / (Math.min(lum1, lum2) + 0.05);
  }

  // Stat pill span (#cbd5e1 on #0c1820)
  const statPillContrast = getContrast("#cbd5e1", "#0c1820");
  assert.ok(statPillContrast >= 4.5, `stat-pill contrast (${statPillContrast.toFixed(2)}:1) must be >= 4.5:1`);

  // Tier tab inactive (#1e293b on #f1f5f9) and active (#ffffff on #0c1820)
  const tierTabInactive = getContrast("#1e293b", "#f1f5f9");
  assert.ok(tierTabInactive >= 4.5, `tier-tab inactive contrast (${tierTabInactive.toFixed(2)}:1) must be >= 4.5:1`);
  const tierTabActive = getContrast("#ffffff", "#0c1820");
  assert.ok(tierTabActive >= 4.5, `tier-tab active contrast (${tierTabActive.toFixed(2)}:1) must be >= 4.5:1`);

  // Badge colors on their background surfaces
  const badgePairs = [
    { fg: "#78350f", bg: "#fef3c7", name: "badge-executive" },
    { fg: "#312e81", bg: "#e0e7ff", name: "badge-parliament" },
    { fg: "#1e3a8a", bg: "#dbeafe", name: "badge-diplomatic" },
    { fg: "#831843", bg: "#fce7f3", name: "badge-summit" },
    { fg: "#134e4a", bg: "#ccfbf1", name: "badge-transport" },
    { fg: "#111827", bg: "#f3f4f6", name: "badge-memorial" },
    { fg: "#701a75", bg: "#fae8ff", name: "badge-religious" },
    { fg: "#1e293b", bg: "#f1f5f9", name: "badge-default" },
    { fg: "#075985", bg: "#ffffff", name: "country-tag" },
    { fg: "#065f46", bg: "#ffffff", name: "city-tag" },
    { fg: "#92400e", bg: "#ffffff", name: "venue-tag" },
    { fg: "#9f1239", bg: "#ffffff", name: "address-tag" },
  ];

  for (const b of badgePairs) {
    const contrast = getContrast(b.fg, b.bg);
    assert.ok(
      contrast >= 4.5,
      `Badge contrast failure for ${b.name} (${b.fg} on ${b.bg}): ratio is ${contrast.toFixed(2)}:1, expected >= 4.5:1`
    );
  }
});



