import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf-8");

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

test("PlacesExplorer renders venue-only map mode without fabricating event chronology", () => {
  const src = read("components/rewind/PlacesExplorer.tsx");

  assert.doesNotMatch(src, /startDate:\s*["'](?:1970|2024)-01-01["']/);
  assert.doesNotMatch(src, /as unknown as EventRecord/);
  assert.match(src, /mode="venues"/);
  assert.match(src, /venues=\{mapVenues\}/);
  assert.match(src, /disableJourneys=\{true\}/);
  assert.doesNotMatch(src, /mapEvents/);
  // Preserves origin/main's split | map | list layout toggle
  assert.match(src, /export type PlacesMapLayout = "split" \| "map" \| "list"/);
});

test("MapGraphic supports venue-only mode with stable empty defaults and resize on reveal", () => {
  const src = read("components/rewind/MapGraphic.tsx");

  assert.match(src, /export interface MapVenuePoint/);
  assert.match(src, /const EMPTY_EVENTS:\s*EventRecord\[\]\s*=\s*\[\]/);
  assert.match(src, /const EMPTY_VENUES:\s*MapVenuePoint\[\]\s*=\s*\[\]/);
  assert.match(src, /events\s*=\s*EMPTY_EVENTS/);
  assert.match(src, /venues\s*=\s*EMPTY_VENUES/);
  assert.match(src, /mode\?:\s*"chronology"\s*\|\s*"venues"/);
  assert.match(src, /const isVenueMode = mode === "venues"/);
  assert.match(src, /const disableJourneys = disableJourneysProp \|\| isVenueMode/);
  assert.match(src, /onExpandedChange\?:\s*\(expanded:\s*boolean\)\s*=>\s*void/);
  assert.match(src, /visible\?:\s*boolean/);
  assert.match(src, /Selected venue:/);
  assert.match(src, /Geospatial map showing \$\{points\.length\} documented venues/);
  assert.match(src, /disableJourneys \|\| coords\.length < 2/);
});

test("CollapsibleMapRail keeps MapGraphic mounted, preserves focus, and elevates fullscreen z-index", () => {
  const rail = read("components/rewind/CollapsibleMapRail.tsx");

  assert.match(rail, /collapsed\?:\s*boolean/);
  assert.match(rail, /const isControlled = collapsed !== undefined/);
  assert.match(rail, /const isCollapsed = isControlled \? collapsed : uncontrolledCollapsed/);
  assert.match(rail, /isContentEditable/);
  assert.match(rail, /hidden=\{isCollapsed\}/);
  assert.match(rail, /aria-hidden=\{isCollapsed\}/);
  assert.match(rail, /visible=\{!isCollapsed\}/);
  assert.match(rail, /onExpandedChange=\{setIsMapFullscreen\}/);
  assert.match(rail, /has-expanded-map/);
  assert.match(rail, /expandBtnRef/);
  assert.match(rail, /collapseBtnRef/);
  assert.match(rail, /pendingFocusRef/);
  assert.doesNotMatch(rail, /radar-pulse-dot/);
  // Finding 1: Collapsed city/latitude exposed to screen readers; only decorative Compass is aria-hidden
  assert.match(rail, /<div className="rail-minimized-indicators">/);
  assert.doesNotMatch(rail, /className="rail-minimized-indicators"\s+aria-hidden="true"/);
  assert.match(rail, /<Compass[^>]*aria-hidden="true"/);
  // Finding 2: Component-scoped shortcut handler (WCAG 2.1.4)
  assert.doesNotMatch(rail, /window\.addEventListener\("keydown"/);
  assert.match(rail, /onKeyDown=\{handleRailKeyDown\}/);

  // onCollapseChange must not be invoked inside a setState updater callback
  const toggleFnMatch = rail.match(/const toggleCollapse = useCallback\(([\s\S]*?)\n  \},/);
  assert.ok(toggleFnMatch, "toggleCollapse callback must exist in CollapsibleMapRail");
  assert.doesNotMatch(toggleFnMatch[1], /setUncontrolledCollapsed\(\([\s\S]*onCollapseChange/);
});

test("PersonTimeline delegates M to CollapsibleMapRail, lets Space activate buttons, and preserves console toggle focus", () => {
  const timeline = read("components/rewind/PersonTimeline.tsx");

  assert.doesNotMatch(timeline, /e\.key === "m" \|\| e\.key === "M"/);
  assert.match(timeline, /lowerKey === "t"/);
  assert.match(timeline, /isContentEditable/);
  assert.match(timeline, /targetEl instanceof HTMLButtonElement/);
  assert.match(timeline, /closest\?\.\("button, a, \[role='button'\], \[role='link'\]"\)/);
  assert.match(timeline, /collapsed=\{mapCollapsed\}/);
  assert.doesNotMatch(timeline, /defaultCollapsed=\{mapCollapsed\}/);
  assert.match(timeline, /expandConsoleBtnRef/);
  assert.match(timeline, /minimizeConsoleBtnRef/);
  assert.match(timeline, /pendingConsoleFocusRef/);
  // Finding 2: Component-scoped & switchable single-key shortcuts (WCAG 2.1.4)
  assert.doesNotMatch(timeline, /window\.addEventListener\("keydown"/);
  assert.match(timeline, /onKeyDown=\{handleTimelineKeyDown\}/);
  assert.match(timeline, /aria-pressed=\{shortcutsEnabled\}/);
  assert.match(timeline, /enableHotkey=\{shortcutsEnabled\}/);
});

test("RewindExplorer shows 0 / 0 when empty, supports Hotkey T, and preserves console toggle focus", () => {
  const src = read("components/rewind/RewindExplorer.tsx");

  assert.match(src, /e\.key === "t" \|\| e\.key === "T"/);
  assert.match(src, /setConsoleCollapsed\(\(prev\) => !prev\)/);
  assert.match(src, /isContentEditable/);
  assert.match(src, /Hotkey: T/);
  assert.match(src, /\{hasEvents \? safeIndex \+ 1 : 0\}/);
  assert.match(src, /expandConsoleBtnRef/);
  assert.match(src, /minimizeConsoleBtnRef/);
  assert.match(src, /pendingConsoleFocusRef/);
  // Finding 2: Component-scoped & switchable single-key shortcuts (WCAG 2.1.4)
  assert.doesNotMatch(src, /window\.addEventListener\("keydown"/);
  assert.match(src, /onKeyDown=\{handleWorkspaceKeyDown\}/);
  assert.match(src, /aria-pressed=\{shortcutsEnabled\}/);
});

test("globals.css preserves Forensic Obsidian contrast, tablet workstation grid override, and fullscreen stacking escape", () => {
  const css = read("app/globals.css");

  // Issues #1–#3: Light muted token, readable white skip-link, dark hero event title
  assert.match(css, /--muted:\s*#64747a;/);
  assert.match(css, /--text-muted:\s*#94a3b8;/);
  assert.match(css, /\.skip-link\s*\{[^}]*color:\s*var\(--ink\);/);
  assert.match(css, /\.event-page \.page-hero h1\s*\{[^}]*color:\s*#f8fafc;/);

  // Issue #4: Tablet single-column override beats .person-time-main below 1024px
  const railMobileBlocks = [...css.matchAll(/@media \(max-width: 1023px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]);
  assert.ok(railMobileBlocks.length > 0, "@media (max-width: 1023px) block must exist");
  const railMobileCombined = railMobileBlocks.join("\n");
  assert.match(railMobileCombined, /\.person-time-main\.workstation-split-stage\.map-expanded/);
  assert.match(railMobileCombined, /\.person-time-main\.workstation-split-stage\.map-minimized/);
  assert.match(railMobileCombined, /grid-template-columns:\s*1fr;/);
  assert.match(railMobileCombined, /writing-mode:\s*horizontal-tb/);

  // Issue #5: Fullscreen map escapes rail stacking context
  assert.match(css, /\.workstation-map-rail:has\(\.evidence-map-wrapper\.expanded-view\)/);
  assert.match(css, /\.workstation-map-rail\.has-expanded-map/);
  assert.match(css, /z-index:\s*1100;/);

  // Issue #12: Hidden expanded container when collapsed
  assert.match(css, /\.workstation-map-rail\.is-collapsed \.rail-expanded-container\s*\{\s*display:\s*none;\s*\}/);

  // Focus-visible rings and responsive micro-bar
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
});

test("AddParticipantModal validates remote origin & coords, manages focus/Escape, associates labels, and uses canonical enums", () => {
  const src = read("components/rewind/AddParticipantModal.tsx");

  // Existing uniqueness & slug normalization invariants
  assert.match(src, /existingPersonIds\?:\s*string\[\]/);
  assert.match(src, /\.replace\(\/\[\^a-z0-9\]\+\/g,\s*"-"\)\s*\.replace\(\/\^-\+\|-\+\$\/g,\s*""\)/);
  assert.match(src, /if \(!slug\)/);
  assert.match(src, /p\.slug === slug/);
  assert.match(src, /existingPersonIds\.includes\(slug\)/);

  // Issues #6 & #7: Remote origin city, country, latitude, longitude validation & payload
  assert.match(src, /if \(!trimmedRemoteCity \|\| !trimmedRemoteCountry\)/);
  assert.match(src, /parsedLat < -90 \|\|\s*parsedLat > 90/);
  assert.match(src, /parsedLng < -180 \|\|\s*parsedLng > 180/);
  assert.match(src, /latitude:\s*parsedLat/);
  assert.match(src, /longitude:\s*parsedLng/);

  // Issue #8: Focus lifecycle, Escape dismissal, and focus restoration
  assert.match(src, /previousFocusRef/);
  assert.match(src, /e\.key === "Escape"/);
  assert.match(src, /e\.key === "Tab"/);
  assert.match(src, /previousFocusRef\.current\?\.focus\(\)/);

  // Issue #9: Every label uses htmlFor bound to useId()-scoped control id
  assert.match(src, /const idPrefix = useId\(\)/);
  const labels = [...src.matchAll(/<label\b([^>]*)>/g)];
  assert.ok(labels.length >= 15, `Expected at least 15 labeled controls, found ${labels.length}`);
  for (const [, attrs] of labels) {
    assert.match(attrs, /htmlFor=/, `Every <label> must specify htmlFor (missing on: ${attrs})`);
  }

  // Issue #10: Only declared ParticipantProminence values
  for (const invalid of ['value="principal"', 'value="host"', 'value="keynote"', 'value="remote-contributor"']) {
    if (invalid === 'value="host"') {
      // 'host' is valid in association select, check prominence block specifically
      const promMatch = src.match(/id=\{prominenceId\}[\s\S]*?<\/select>/);
      assert.ok(promMatch, "Prominence select must exist");
      assert.doesNotMatch(promMatch[0], /value="host"/);
    } else {
      assert.ok(!src.includes(invalid), `AddParticipantModal must not emit invalid prominence ${invalid}`);
    }
  }
  const promBlock = src.match(/id=\{prominenceId\}[\s\S]*?<\/select>/);
  assert.ok(promBlock);
  for (const valid of ["central", "featured", "panelist", "participant", "observer"]) {
    assert.match(promBlock[0], new RegExp(`value="${valid}"`));
  }

  // Issue #11: Only supported RemoteConnectionType values
  for (const invalid of ['value="fiber-optic"', 'value="microwave-relay"', 'value="isdn-audio"', 'value="digital-stream"']) {
    assert.ok(!src.includes(invalid), `AddParticipantModal must not emit unsupported connection type ${invalid}`);
  }
  const connBlock = src.match(/id=\{remoteConnectionTypeId\}[\s\S]*?<\/select>/);
  assert.ok(connBlock);
  for (const valid of ["satellite-feed", "broadcast-link", "video-link", "zoom", "skype", "telephone"]) {
    assert.match(connBlock[0], new RegExp(`value="${valid}"`));
  }
});

test("deduplication engine enforces stub completeness bounds, geographic/venue/time conflict guards, and order-independent ranking", async () => {
  const {
    evaluateEventStubCompleteness,
    evaluateCandidateDuplicateOrStub,
  } = await vite.ssrLoadModule("/lib/rewind/deduplication.ts");

  const makeEvent = (overrides = {}) => ({
    id: "evt-base",
    slug: "evt-base",
    eventName: "Bilateral Summit Talks",
    startDate: "2026-06-01T09:00:00Z",
    city: "London",
    country: "United Kingdom",
    venueName: "Lancaster House",
    latitude: 51.504,
    longitude: -0.139,
    summary: "A".repeat(90),
    verificationStatus: "verified",
    confidence: "strong",
    sourceIds: ["src-1"],
    participants: [
      { personId: "p-1", slug: "alice-smith", name: "Alice Smith", association: "head-of-state" },
      { personId: "p-2", slug: "bob-jones", name: "Bob Jones", association: "foreign-minister" },
    ],
    ...overrides,
  });

  // Issue #17: Exactly 20-char summary earns 0.15 tier
  const twentyChar = evaluateEventStubCompleteness(
    makeEvent({
      summary: "Delegates met today.", // exact length 20
      sourceIds: [],
      participants: [{ personId: "p-1", name: "Alice Smith" }],
    })
  );
  assert.equal("Delegates met today.".length, 20);
  assert.equal(twentyChar.completenessScore, 0.55); // 0.15 summary + 0.25 venue w/ coords + 0.15 roster
  assert.equal(twentyChar.isStub, false);

  // Issue #18: Venue without valid coordinates earns 0.00
  const noCoords = evaluateEventStubCompleteness(
    makeEvent({
      latitude: null,
      longitude: null,
      sourceIds: [],
      participants: [{ personId: "p-1", name: "Alice Smith" }],
    })
  );
  assert.equal(noCoords.completenessScore, 0.40); // 0.25 summary + 0.00 venue + 0.15 roster
  assert.equal(noCoords.isStub, true);

  // Issue #19: Two participants without distinct documented capacities earn 0.15, not 0.25
  const noCaps = evaluateEventStubCompleteness(
    makeEvent({
      venueName: "",
      latitude: null,
      longitude: null,
      sourceIds: [],
      participants: [
        { personId: "p-1", name: "Alice Smith" },
        { personId: "p-2", name: "Bob Jones" },
      ],
    })
  );
  assert.equal(noCaps.completenessScore, 0.40); // 0.25 summary + 0.15 roster
  assert.equal(noCaps.isStub, true);
  assert.ok(noCaps.missingFields.includes("participant-capacities"));

  // Issue #20: Date collision scoped to candidate's participants
  const onlyBob = makeEvent({
    id: "evt-bob",
    participants: [{ personId: "p-bob", slug: "bob-only", name: "Bob Only" }],
  });
  const aliceNoCollision = evaluateCandidateDuplicateOrStub(
    {
      personSlug: "alice-smith",
      startDate: "2026-06-01T09:00:00Z",
      title: "Bilateral Summit Talks",
      city: "London",
      country: "United Kingdom",
    },
    [onlyBob]
  );
  assert.equal(aliceNoCollision.classification, "new-independent-record");

  // Issue #21: Same city in different country must not match as exact duplicate
  const londonCanada = evaluateCandidateDuplicateOrStub(
    {
      personSlug: "alice-smith",
      startDate: "2026-06-01T09:00:00Z",
      title: "Bilateral Summit Talks",
      city: "London",
      country: "Canada",
      venueName: "Lancaster House",
    },
    [makeEvent()]
  );
  assert.equal(londonCanada.classification, "distinct-same-day");

  // Issue #22: Empty unrelated stub must not outrank an actual exact duplicate
  const emptyUnrelatedStub = makeEvent({
    id: "evt-empty-stub",
    slug: "evt-empty-stub",
    eventName: "Completely Unrelated Ceremony",
    city: "Paris",
    country: "France",
    venueName: "",
    latitude: null,
    longitude: null,
    summary: "",
    sourceIds: [],
    participants: [{ personId: "p-1", slug: "alice-smith", name: "Alice Smith" }],
  });
  const exactDup = makeEvent({ id: "evt-real-dup", slug: "evt-real-dup" });
  const stubRankResult = evaluateCandidateDuplicateOrStub(
    {
      personSlug: "alice-smith",
      startDate: "2026-06-01T09:00:00Z",
      title: "Bilateral Summit Talks",
      city: "London",
      country: "United Kingdom",
      venueName: "Lancaster House",
    },
    [emptyUnrelatedStub, exactDup]
  );
  assert.equal(stubRankResult.classification, "exact-duplicate");
  assert.equal(stubRankResult.matchedEventId, "evt-real-dup");

  // Issue #23: Retains BOTH personId and slug on DB-backed participants
  const slugMatch = evaluateCandidateDuplicateOrStub(
    {
      personSlug: "alice-smith",
      startDate: "2026-06-01T09:00:00Z",
      title: "Bilateral Summit Talks",
      city: "London",
      country: "United Kingdom",
      venueName: "Lancaster House",
    },
    [makeEvent()]
  );
  assert.equal(slugMatch.classification, "exact-duplicate");

  // Issue #24: Equivalent timestamps in different timezones match
  const tzMatch = evaluateCandidateDuplicateOrStub(
    {
      personSlug: "alice-smith",
      startDate: "2026-06-01T10:00:00+01:00",
      title: "Bilateral Summit Talks",
      city: "London",
      country: "United Kingdom",
      venueName: "Lancaster House",
    },
    [makeEvent({ startDate: "2026-06-01T09:00:00Z" })]
  );
  assert.equal(tzMatch.classification, "exact-duplicate");

  // Issue #25: Conflicting venues within same city prevent exact-duplicate and stub enrichment
  const eastHall = makeEvent({ id: "evt-east", venueName: "East Hall" });
  const westHallCandidate = {
    personSlug: "alice-smith",
    startDate: "2026-06-01T09:00:00Z",
    title: "Bilateral Summit Talks",
    city: "London",
    country: "United Kingdom",
    venueName: "West Hall",
  };
  assert.equal(
    evaluateCandidateDuplicateOrStub(westHallCandidate, [eastHall]).classification,
    "distinct-same-day"
  );
  const sparseEastHall = makeEvent({
    id: "evt-east-stub",
    venueName: "East Hall",
    latitude: null,
    longitude: null,
    summary: "",
    sourceIds: [],
  });
  assert.equal(
    evaluateCandidateDuplicateOrStub(westHallCandidate, [sparseEastHall]).classification,
    "distinct-same-day"
  );

  // Issue #26: Conflicting start times prevent stub enrichment
  const sparseAfternoon = makeEvent({
    id: "evt-pm-stub",
    startDate: "2026-06-01T15:00:00Z",
    summary: "",
    sourceIds: [],
    latitude: null,
    longitude: null,
  });
  const morningCand = {
    personSlug: "alice-smith",
    startDate: "2026-06-01T09:00:00Z",
    title: "Bilateral Summit Talks",
    city: "London",
    country: "United Kingdom",
    venueName: "Lancaster House",
  };
  assert.equal(
    evaluateCandidateDuplicateOrStub(morningCand, [sparseAfternoon]).classification,
    "distinct-same-day"
  );

  // Issue #27: Order-independent selection between duplicate and conflicting same-day event
  const afternoonEvent = makeEvent({
    id: "evt-afternoon",
    slug: "evt-afternoon",
    startDate: "2026-06-01T15:00:00Z",
  });
  const morningEvent = makeEvent({
    id: "evt-morning",
    slug: "evt-morning",
    startDate: "2026-06-01T09:00:00Z",
  });
  const resA = evaluateCandidateDuplicateOrStub(morningCand, [afternoonEvent, morningEvent]);
  const resB = evaluateCandidateDuplicateOrStub(morningCand, [morningEvent, afternoonEvent]);
  assert.equal(resA.classification, "exact-duplicate");
  assert.equal(resB.classification, "exact-duplicate");
  assert.equal(resA.matchedEventId, "evt-morning");
  assert.equal(resB.matchedEventId, "evt-morning");
});

test("deduplication engine preserves Unicode scripts, resolves cross-date UTC instants, separate time fields, and candidate timeOfDay", async () => {
  const {
    calculateTokenSimilarity,
    evaluateCandidateDuplicateOrStub,
  } = await vite.ssrLoadModule("/lib/rewind/deduplication.ts");

  const makeEvent = (overrides = {}) => ({
    id: "evt-base",
    slug: "evt-base",
    eventName: "Bilateral Summit Talks",
    startDate: "2026-06-01",
    city: "London",
    country: "United Kingdom",
    venueName: "Lancaster House",
    latitude: 51.504,
    longitude: -0.139,
    summary: "A".repeat(90),
    verificationStatus: "verified",
    confidence: "strong",
    sourceIds: ["src-1"],
    participants: [
      { personId: "p-1", slug: "alice-smith", name: "Alice Smith", association: "head-of-state" },
    ],
    ...overrides,
  });

  // Finding 3: Unicode letters and numbers preserved in titles, cities, and countries
  assert.equal(calculateTokenSimilarity("東京サミット会議", "東京サミット会議"), 1);
  assert.equal(calculateTokenSimilarity("פסגת ירושלים 2026", "פסגת ירושלים 2026"), 1);
  const tokyoEvent = makeEvent({
    id: "evt-tokyo",
    eventName: "東京サミット会議",
    city: "東京",
    country: "日本",
    venueName: "官邸",
    summary: "",
  });
  assert.equal(
    evaluateCandidateDuplicateOrStub(
      {
        personSlug: "alice-smith",
        startDate: "2026-06-01",
        title: "東京サミット会議",
        city: "東京",
        country: "日本",
        venueName: "官邸",
      },
      [tokyoEvent]
    ).classification,
    "exact-duplicate"
  );
  // Different non-Latin countries must NOT normalize to empty/unknown and falsely match
  assert.equal(
    evaluateCandidateDuplicateOrStub(
      {
        personSlug: "alice-smith",
        startDate: "2026-06-01",
        title: "東京サミット会議",
        city: "東京",
        country: "ישראל",
        venueName: "官邸",
      },
      [tokyoEvent]
    ).classification,
    "distinct-same-day"
  );

  // Finding 4: Cross-calendar-date same UTC instant enters collision set
  const lateUtcEvent = makeEvent({
    id: "evt-midnight",
    startDate: "2026-06-01T23:30:00Z",
  });
  assert.equal(
    evaluateCandidateDuplicateOrStub(
      {
        personSlug: "alice-smith",
        startDate: "2026-06-02T01:30:00+02:00",
        title: "Bilateral Summit Talks",
        city: "London",
        country: "United Kingdom",
        venueName: "Lancaster House",
      },
      [lateUtcEvent]
    ).classification,
    "exact-duplicate"
  );
  // Date-only entries on adjacent calendar days remain independent
  assert.equal(
    evaluateCandidateDuplicateOrStub(
      {
        personSlug: "alice-smith",
        startDate: "2026-06-02",
        title: "Bilateral Summit Talks",
        city: "London",
        country: "United Kingdom",
        venueName: "Lancaster House",
      },
      [makeEvent({ startDate: "2026-06-01" })]
    ).classification,
    "new-independent-record"
  );

  // Finding 5: Separate utcStartTime and localStartTime fields disambiguate same-day sessions
  const utcFieldEvent = makeEvent({
    id: "evt-utc-field",
    startDate: "2026-06-01",
    utcStartTime: "2026-06-01T09:00:00Z",
  });
  assert.equal(
    evaluateCandidateDuplicateOrStub(
      {
        personSlug: "alice-smith",
        startDate: "2026-06-01T15:00:00Z",
        title: "Bilateral Summit Talks",
        city: "London",
        country: "United Kingdom",
        venueName: "Lancaster House",
      },
      [utcFieldEvent]
    ).classification,
    "distinct-same-day"
  );
  const localFieldEvent = makeEvent({
    id: "evt-local-field",
    startDate: "2026-06-01",
    localStartTime: "09:00",
  });
  assert.equal(
    evaluateCandidateDuplicateOrStub(
      {
        personSlug: "alice-smith",
        startDate: "2026-06-01T15:00",
        title: "Bilateral Summit Talks",
        city: "London",
        country: "United Kingdom",
        venueName: "Lancaster House",
      },
      [localFieldEvent]
    ).classification,
    "distinct-same-day"
  );

  // Finding 6: candidate.timeOfDay conflicts with local session evidence; all-day & omitted stay non-conflicting
  const morningLocalEvent = makeEvent({
    id: "evt-morning-local",
    startDate: "2026-06-01",
    localStartTime: "09:00",
  });
  assert.equal(
    evaluateCandidateDuplicateOrStub(
      {
        personSlug: "alice-smith",
        startDate: "2026-06-01",
        timeOfDay: "afternoon",
        title: "Bilateral Summit Talks",
        city: "London",
        country: "United Kingdom",
        venueName: "Lancaster House",
      },
      [morningLocalEvent]
    ).classification,
    "distinct-same-day"
  );
  for (const nonConflicting of ["morning", "all-day", undefined]) {
    assert.equal(
      evaluateCandidateDuplicateOrStub(
        {
          personSlug: "alice-smith",
          startDate: "2026-06-01",
          ...(nonConflicting ? { timeOfDay: nonConflicting } : {}),
          title: "Bilateral Summit Talks",
          city: "London",
          country: "United Kingdom",
          venueName: "Lancaster House",
        },
        [morningLocalEvent]
      ).classification,
      "exact-duplicate"
    );
  }
});
