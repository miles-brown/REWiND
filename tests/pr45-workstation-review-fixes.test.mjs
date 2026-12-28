import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf-8");

test("PlacesExplorer renders venue-only map mode without fabricating event chronology", () => {
  const src = read("components/rewind/PlacesExplorer.tsx");

  assert.doesNotMatch(src, /startDate:\s*["']2024-01-01["']/);
  assert.doesNotMatch(src, /as unknown as EventRecord/);
  assert.match(src, /mode="venues"/);
  assert.match(src, /venues=\{mapVenues\}/);
  assert.doesNotMatch(src, /allEvents=\{mapVenuePoints\}/);
  assert.match(src, /collapsed=\{mapCollapsed\}/);
  assert.doesNotMatch(src, /defaultCollapsed=\{mapCollapsed\}/);
});

test("MapGraphic supports venue-only mode with chronology and transit inference disabled", () => {
  const src = read("components/rewind/MapGraphic.tsx");

  assert.match(src, /export interface MapVenuePoint/);
  assert.match(src, /mode\?:\s*"chronology"\s*\|\s*"venues"/);
  assert.match(src, /const isVenueMode = mode === "venues"/);
  assert.match(src, /isVenueMode\s*\?\s*resolveJourneyTransport\(null,\s*null\)/);
  assert.match(src, /if \(isVenueMode \|\| coords\.length < 2\) return \{ pastArcs: "", futureArcs: "" \}/);
  assert.match(src, /if \(isVenueMode \|\| coords\.length < 2\) return ""/);
  assert.match(src, /isVenueMode\s*\?\s*\[\]\s*:\s*points/);
  assert.match(src, /Selected venue:/);
  assert.match(src, /Geospatial map showing \$\{renderPoints\.length\} documented venues/);
  assert.match(src, /key=\{\`\$\{c\.x\}-\$\{c\.y\}-\$\{c\.event\.id\}\`\}/);
});

test("PersonTimeline delegates M shortcut solely to controlled CollapsibleMapRail", () => {
  const timeline = read("components/rewind/PersonTimeline.tsx");
  const rail = read("components/rewind/CollapsibleMapRail.tsx");

  assert.doesNotMatch(timeline, /e\.key === "m" \|\| e\.key === "M"/);
  assert.match(timeline, /e\.key === "t" \|\| e\.key === "T"/);
  assert.match(timeline, /isContentEditable/);
  assert.match(timeline, /collapsed=\{mapCollapsed\}/);
  assert.doesNotMatch(timeline, /defaultCollapsed=\{mapCollapsed\}/);

  assert.match(rail, /collapsed\?:\s*boolean/);
  assert.match(rail, /const isControlled = collapsed !== undefined/);
  assert.match(rail, /const isCollapsed = isControlled \? collapsed : uncontrolledCollapsed/);
  assert.match(rail, /isContentEditable/);
  assert.match(rail, /allEvents=\{isVenueMode \? undefined : allEvents\}/);
  assert.match(rail, /venues=\{isVenueMode \? venues : undefined\}/);

  // onCollapseChange must not be invoked inside a setState updater callback
  const toggleFnMatch = rail.match(/const toggleCollapse = useCallback\(([\s\S]*?)\n  \},/);
  assert.ok(toggleFnMatch, "toggleCollapse callback must exist in CollapsibleMapRail");
  assert.doesNotMatch(toggleFnMatch[1], /setUncontrolledCollapsed\(\([\s\S]*onCollapseChange/);
});

test("RewindExplorer exposes Hotkey T for console collapse parity", () => {
  const src = read("components/rewind/RewindExplorer.tsx");

  assert.match(src, /e\.key === "t" \|\| e\.key === "T"/);
  assert.match(src, /setConsoleCollapsed\(\(prev\) => !prev\)/);
  assert.match(src, /isContentEditable/);
  assert.match(src, /Hotkey: T/);
});

test("globals.css keeps collapsed console micro-bar and rail responsive with focus-visible rings", () => {
  const css = read("app/globals.css");

  assert.match(css, /\.console-expand-toggle-btn:focus-visible/);
  assert.match(css, /\.rail-toggle-btn:focus-visible/);
  assert.match(css, /env\(safe-area-inset-bottom/);

  const mobile780Blocks = [...css.matchAll(/@media \(max-width: 780px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]);
  assert.ok(mobile780Blocks.length > 0, "@media (max-width: 780px) block must exist");
  const mobile780Combined = mobile780Blocks.join("\n");
  assert.match(mobile780Combined, /\.person-time-console\.is-collapsed,\s*\.rewind-console\.is-collapsed/);
  assert.match(mobile780Combined, /\.micro-event-title \{ display: none; \}/);

  const mobile540Blocks = [...css.matchAll(/@media \(max-width: 540px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]);
  assert.ok(mobile540Blocks.length > 0, "@media (max-width: 540px) block must exist");
  const mobile540Combined = mobile540Blocks.join("\n");
  assert.match(mobile540Combined, /\.micro-counter \{ display: none; \}/);
  assert.match(mobile540Combined, /\.console-expand-toggle-btn span \{ display: none; \}/);

  const railMobileBlocks = [...css.matchAll(/@media \(max-width: 1023px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]);
  assert.ok(railMobileBlocks.length > 0, "@media (max-width: 1023px) block must exist");
  const railMobileCombined = railMobileBlocks.join("\n");
  assert.match(railMobileCombined, /writing-mode:\s*horizontal-tb/);
});

test("AddParticipantModal normalizes participant slugs and guards uniqueness", () => {
  const src = read("components/rewind/AddParticipantModal.tsx");

  assert.match(src, /existingPersonIds\?:\s*string\[\]/);
  assert.match(src, /\.replace\(\/\[\^a-z0-9\]\+\/g,\s*"-"\)\s*\.replace\(\/\^-\+\|-\+\$\/g,\s*""\)/);
  assert.match(src, /if \(!slug\)/);
  assert.match(src, /p\.slug === slug/);
  assert.match(src, /existingPersonIds\.includes\(slug\)/);
});
