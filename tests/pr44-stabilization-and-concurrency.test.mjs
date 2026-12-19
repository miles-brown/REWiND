import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createServer } from "vite";

const root = process.cwd();

let vite;

test.before(async () => {
  vite = await createServer({
    appType: "custom",
    configFile: false,
    root,
    logLevel: "error",
    server: { middlewareMode: true, hmr: false },
    resolve: {
      alias: {
        "@": root,
      },
    },
  });
});

test.after(async () => {
  if (vite) await vite.close();
});

function sha256Hex(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

test("fetchedDocumentCorroboratesCandidate rejects same-speaker different-occurrence and date conflicts", async () => {
  const { fetchedDocumentCorroboratesCandidate } = await vite.ssrLoadModule(
    "/lib/ingestion/source-verification.ts"
  );

  const candidate = {
    title: "Geneva Climate Finance Ministerial Address",
    startDate: "2024-09-15",
    venue: "Palais des Nations",
    city: "Geneva",
    participants: [{ name: "Benjamin Netanyahu" }],
  };

  // Same speaker in the same year, different occurrence/title/date -> must reject
  const wrongOccurrenceBody =
    "2024-02-04 Tel Aviv Defense Press Briefing. Benjamin Netanyahu spoke about regional security.";
  assert.equal(
    fetchedDocumentCorroboratesCandidate(
      {
        fetchProvenance: "verified-http-fetch",
        httpStatus: 200,
        sha256: sha256Hex(wrongOccurrenceBody),
        rawContent: wrongOccurrenceBody,
      },
      candidate
    ),
    false
  );

  // Matching title tokens, conflicting date (2023 vs 2024) -> must reject
  const wrongYearBody =
    "2023-09-15 Geneva Climate Finance Ministerial Address at Palais des Nations by Benjamin Netanyahu.";
  assert.equal(
    fetchedDocumentCorroboratesCandidate(
      {
        fetchProvenance: "verified-http-fetch",
        httpStatus: 200,
        sha256: sha256Hex(wrongYearBody),
        rawContent: wrongYearBody,
      },
      candidate
    ),
    false
  );

  // Occurrence-specific transcript matching date, title, venue, and speaker -> must accept
  const validBody =
    "Official Record, 2024-09-15. Geneva Climate Finance Ministerial Address at Palais des Nations, Geneva. Remarks by Benjamin Netanyahu.";
  assert.equal(
    fetchedDocumentCorroboratesCandidate(
      {
        fetchProvenance: "verified-http-fetch",
        httpStatus: 200,
        sha256: sha256Hex(validBody),
        rawContent: validBody,
      },
      candidate
    ),
    true
  );
});

test("verifyEvent rejects uncorroborated previously-eligible links and promotes corroborated links", async () => {
  const { getRelationalStore } = await vite.ssrLoadModule("/lib/db/client.ts");
  const { verifyEvent } = await vite.ssrLoadModule("/lib/evidence-service.ts");
  const store = getRelationalStore();

  const badEventId = "evt-pr44-uncorroborated-link";
  const badSourceId = "src-pr44-wrong-doc";
  const badBody = "1999-03-01 Completely unrelated municipal zoning hearing in Oslo.";
  store.events.push({
    id: badEventId,
    slug: `${badEventId}-slug`,
    parentId: null,
    eventType: "speech-plenary",
    title: "Vienna Nuclear Accord Signing",
    summary: "Accord signing",
    description: null,
    startDate: "2024-11-05",
    endDate: null,
    temporalPrecision: "exact-day",
    placeId: null,
    subvenue: null,
    latitude: null,
    longitude: null,
    verificationStatus: "provisional",
    publicationStatus: "published",
    confidenceScore: 0.5,
    sourceIds: [badSourceId],
    verificationEligibleSourceIds: [badSourceId],
    participants: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  store.sources.push({
    id: badSourceId,
    title: "Official Vienna Record",
    publisher: "IAEA",
    sourceType: "official-transcript",
    tier: "tier-a",
    url: "https://iaea.org/record/1",
    archiveUrl: null,
    author: null,
    publicationDate: null,
    trustScore: 1.0,
    sourceLevel: null,
    independenceStatus: null,
    derivedFromSourceId: null,
    sourceQuality: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  store.sourceFetches.push({
    sourceId: badSourceId,
    url: "https://iaea.org/record/1",
    httpStatus: 200,
    sha256: sha256Hex(badBody),
    rawContent: badBody,
    fetchProvenance: "verified-http-fetch",
    fetchedAt: new Date().toISOString(),
  });

  const rejectedRes = await verifyEvent(badEventId, "Editor A");
  assert.equal(rejectedRes.success, false);
  assert.equal(rejectedRes.verificationStatus, "provisional");

  // Positive case: corroborating fetch promotes even when source wasn't pre-marked eligible
  const goodEventId = "evt-pr44-corroborated-link";
  const goodSourceId = "src-pr44-good-doc";
  const goodBody =
    "2024-11-06 Vienna Energy Verification Summit formal statement in Vienna.";
  store.events.push({
    id: goodEventId,
    slug: `${goodEventId}-slug`,
    parentId: null,
    eventType: "speech-plenary",
    title: "Vienna Energy Verification Summit",
    summary: "Summit statement",
    description: null,
    startDate: "2024-11-06",
    endDate: null,
    temporalPrecision: "exact-day",
    placeId: null,
    subvenue: null,
    latitude: null,
    longitude: null,
    verificationStatus: "provisional",
    publicationStatus: "published",
    confidenceScore: 0.5,
    sourceIds: [goodSourceId],
    verificationEligibleSourceIds: [],
    participants: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  store.sources.push({
    id: goodSourceId,
    title: "Official Vienna Summit Record",
    publisher: "IAEA",
    sourceType: "official-transcript",
    tier: "tier-a",
    url: "https://iaea.org/record/2",
    archiveUrl: null,
    author: null,
    publicationDate: null,
    trustScore: 1.0,
    sourceLevel: null,
    independenceStatus: null,
    derivedFromSourceId: null,
    sourceQuality: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  store.sourceFetches.push({
    sourceId: goodSourceId,
    url: "https://iaea.org/record/2",
    httpStatus: 200,
    sha256: sha256Hex(goodBody),
    rawContent: goodBody,
    fetchProvenance: "verified-http-fetch",
    fetchedAt: new Date().toISOString(),
  });

  // Concurrent verifyEvent calls must settle cleanly: one transitions, the other reports alreadyVerified
  const [res1, res2] = await Promise.all([
    verifyEvent(goodEventId, "Editor A"),
    verifyEvent(goodEventId, "Editor B"),
  ]);
  assert.equal(res1.success, true);
  assert.equal(res2.success, true);
  assert.equal(res1.eventSlug, `${goodEventId}-slug`);
  assert.equal(res2.eventSlug, `${goodEventId}-slug`);
  const alreadyCount = [res1, res2].filter((r) => r.alreadyVerified === true).length;
  assert.ok(alreadyCount >= 0 && alreadyCount <= 1);
  assert.equal(
    store.events.find((e) => e.id === goodEventId)?.verificationStatus,
    "verified"
  );
});

test("resolveEntityAsync returns unresolved on live DB ambiguity instead of seed fallback", async () => {
  const { resolveEntityAsync } = await vite.ssrLoadModule("/lib/ingestion/resolve.ts");

  const ambiguousRows = [
    {
      id: "p-bn-1",
      slug: "benjamin-netanyahu-1",
      canonicalName: "Benjamin Netanyahu",
      displayName: "Benjamin Netanyahu",
      publicationStatus: "published",
    },
    {
      id: "p-bn-2",
      slug: "benjamin-netanyahu-2",
      canonicalName: "Benjamin Netanyahu",
      displayName: "Benjamin Netanyahu",
      publicationStatus: "published",
    },
  ];
  let selectCall = 0;
  const mockDb = {
    select: () => {
      const idx = ++selectCall;
      return {
        from: () => ({
          where: async () => (idx === 1 ? ambiguousRows : []),
          innerJoin: () => ({
            where: async () => [],
          }),
        }),
      };
    },
  };

  const result = await resolveEntityAsync("Benjamin Netanyahu", mockDb);
  assert.equal(result.personId, null);
  assert.equal(result.matchType, "none");
});

test("admin evidence API enforces CSRF origin check, Bearer auth, no-store cache, and provisional pagination", async () => {
  const origSecret = process.env.SESSION_SECRET;
  const origDbUrl = process.env.DATABASE_URL;
  const origPgUrl = process.env.POSTGRES_URL;
  const origNodeEnv = process.env.NODE_ENV;
  process.env.SESSION_SECRET = "pr44-test-session-secret-key-0123456789";
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;
  process.env.NODE_ENV = "test";

  try {
    const routeMod = await vite.ssrLoadModule("/app/api/admin/evidence/route.ts");
    const sig = crypto
      .createHmac("sha256", process.env.SESSION_SECRET)
      .update("editor-tester")
      .digest("hex");
    const cookieVal = `editor-tester:${sig}`;

    // 1. GET sets Cache-Control: no-store and returns provisionalPagination
    const getReq = new Request("http://localhost:3000/api/admin/evidence?provisionalPage=1&provisionalPageSize=10", {
      method: "GET",
      headers: {
        authorization: `Bearer ${process.env.SESSION_SECRET}`,
      },
    });
    const getRes = await routeMod.GET(getReq);
    assert.equal(getRes.status, 200);
    assert.match(getRes.headers.get("cache-control") || "", /no-store/i);
    const getJson = await getRes.json();
    assert.ok(getJson.provisionalPagination);
    assert.equal(getJson.provisionalPagination.page, 1);

    // 2. Cookie POST without Origin/Referer -> 403 CSRF rejection
    const noOriginReq = new Request("http://localhost:3000/api/admin/evidence", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `admin_session=${cookieVal}`,
      },
      body: JSON.stringify({ action: "verify_event", eventId: "evt-missing" }),
    });
    const noOriginRes = await routeMod.POST(noOriginReq);
    assert.equal(noOriginRes.status, 403);

    // 3. Cookie POST with cross-site Origin -> 403 CSRF rejection
    const crossSiteReq = new Request("http://localhost:3000/api/admin/evidence", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://attacker.example",
        "sec-fetch-site": "cross-site",
        cookie: `admin_session=${cookieVal}`,
      },
      body: JSON.stringify({ action: "verify_event", eventId: "evt-missing" }),
    });
    const crossSiteRes = await routeMod.POST(crossSiteReq);
    assert.equal(crossSiteRes.status, 403);

    // 4. Same-origin cookie POST passes CSRF guard (reaches handler -> 404 for nonexistent event)
    const sameOriginReq = new Request("http://localhost:3000/api/admin/evidence", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        cookie: `admin_session=${cookieVal}`,
      },
      body: JSON.stringify({ action: "verify_event", eventId: "evt-does-not-exist" }),
    });
    const sameOriginRes = await routeMod.POST(sameOriginReq);
    assert.notEqual(sameOriginRes.status, 403);
    assert.notEqual(sameOriginRes.status, 401);

    // 5. Bearer token POST bypasses cookie CSRF check
    const bearerReq = new Request("http://localhost:3000/api/admin/evidence", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.SESSION_SECRET}`,
      },
      body: JSON.stringify({ action: "verify_event", eventId: "evt-does-not-exist" }),
    });
    const bearerRes = await routeMod.POST(bearerReq);
    assert.notEqual(bearerRes.status, 403);
    assert.notEqual(bearerRes.status, 401);
  } finally {
    if (origSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = origSecret;
    if (origDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = origDbUrl;
    if (origPgUrl === undefined) delete process.env.POSTGRES_URL;
    else process.env.POSTGRES_URL = origPgUrl;
    process.env.NODE_ENV = origNodeEnv;
  }
});

test("getEvents fails closed on empty year, preserves single-source coordinates, and uses keyset cursor scan", async () => {
  const { getEvents, getFallbackEventsResult } = await vite.ssrLoadModule("/lib/rewind/events.ts");

  // 1. Seed fallback path rejects explicitly empty year
  const seedEmptyYear = getFallbackEventsResult({ year: "" });
  assert.deepEqual(seedEmptyYear.data, []);
  assert.equal(seedEmptyYear.count, 0);

  // 2. DB path rejects explicitly empty year before executing any query
  let dbQueried = false;
  const mockNoQueryDb = {
    from: () => {
      dbQueried = true;
      throw new Error("Should not query DB on empty year filter");
    },
  };
  const dbEmptyYear = await getEvents({ year: "" }, mockNoQueryDb);
  assert.equal(dbQueried, false);
  assert.deepEqual(dbEmptyYear.data, []);
  assert.equal(dbEmptyYear.count, 0);

  // 3. Keyset pagination over (start_date DESC, id ASC) does not skip published rows when an earlier row is withdrawn mid-scan
  const totalRows = 505;
  let rows = Array.from({ length: totalRows }, (_, i) => ({
    id: `evt-keyset-${String(i).padStart(4, "0")}`,
    slug: `evt-keyset-${String(i).padStart(4, "0")}`,
    title: `Keyset Event ${i}`,
    summary: "Keyset scan event",
    start_date: "2024-01-01",
    publication_status: "published",
    verification_status: "verified",
    city: "London",
    country: "United Kingdom",
    address: "10 Downing Street",
    address_id: null,
  }));
  let callNum = 0;

  const makeKeysetBuilder = (table) => {
    let cursorFilter = null;
    let limitVal = 1000;
    const builder = {
      select: () => builder,
      eq: () => builder,
      ilike: () => builder,
      like: () => builder,
      in: () => builder,
      order: () => builder,
      range: () => builder,
      maybeSingle: async () => ({ data: null, error: null }),
      or: (expr) => {
        cursorFilter = expr;
        return builder;
      },
      limit: (n) => {
        limitVal = n;
        return builder;
      },
      then: (resolve) => {
        if (table !== "events") return resolve({ data: [], error: null });
        callNum++;
        // Simulate withdrawal of the very first row between batch 1 and batch 2
        if (callNum === 2) {
          rows = rows.filter((r) => r.id !== "evt-keyset-0000");
        }
        let subset = rows.slice();
        if (cursorFilter) {
          const m = cursorFilter.match(/id\.gt\.([^)]+)\)/);
          if (m) {
            const afterId = m[1];
            subset = subset.filter((r) => r.id > afterId);
          }
        }
        const sliced = subset.slice(0, limitVal);
        resolve({ data: sliced, count: rows.length, error: null });
      },
    };
    return builder;
  };

  const keysetRes = await getEvents(
    {
      legacyAddressQuery: {
        streetAddress: "10 Downing Street",
        city: "London",
        country: "United Kingdom",
      },
      page: 1,
      limit: 50,
    },
    { from: (table) => makeKeysetBuilder(table) }
  );
  assert.equal(keysetRes.error, null);
  assert.equal(keysetRes.count, 505, "Keyset cursor scan must not skip still-published events after mid-scan withdrawal");
});

test("resolveEventDisplayLocation and matchesStreetAddressIdentity handle address-only, street numbers, and Flat Rock localities", async () => {
  const { resolveEventDisplayLocation, matchesStreetAddressIdentity } = await vite.ssrLoadModule(
    "/lib/rewind/utils.ts"
  );

  // Address-only event without venueName promotes explicit address
  const addrOnly = resolveEventDisplayLocation({
    venueName: null,
    address: "10 High Street",
    city: "London",
    country: "United Kingdom",
    locationIsFallback: false,
  });
  assert.equal(addrOnly.primaryVenueLabel, "10 High Street");
  assert.equal(addrOnly.linkedVenueLabel, null);
  assert.equal(addrOnly.fullLocationLabel, "10 High Street, London, United Kingdom");

  // Street numbers 10 vs 110 must stay distinct
  const distinctNum = resolveEventDisplayLocation({
    venueName: "10 Downing Street",
    address: "110 Downing Street, London",
    city: "London",
    country: "United Kingdom",
  });
  assert.equal(distinctNum.primaryVenueLabel, "110 Downing Street, London");
  assert.equal(distinctNum.linkedVenueLabel, "10 Downing Street");

  // Street name containing city name ("1 London Road" in "London") must keep city component
  const londonRoad = resolveEventDisplayLocation({
    venueName: "Town Hall",
    address: "1 London Road",
    city: "London",
    country: "United Kingdom",
  });
  assert.equal(londonRoad.fullLocationLabel, "1 London Road, London, United Kingdom");

  // Known locality "Flat Rock" excluded from sub-unit detection while Flat Alpha vs Flat Beta stay distinct
  assert.equal(
    matchesStreetAddressIdentity("10 High Street, Flat Rock", "10 High Street", ["Flat Rock", "United States"]),
    true
  );
  assert.equal(
    matchesStreetAddressIdentity("10 High Street, Flat Alpha", "10 High Street, Flat Beta", ["London"]),
    false
  );
});

test("concurrent same-day distinct-venue ingestion produces deterministic collision suffixes without merging", async () => {
  const { processCandidateEvent } = await vite.ssrLoadModule("/lib/ingestion/pipeline.ts");
  const { getRelationalStore } = await vite.ssrLoadModule("/lib/db/client.ts");
  const store = getRelationalStore();

  const makeSrc = (id) => ({
    sourceId: id,
    sourceTitle: `Official Record ${id}`,
    publisher: "United Nations Digital Library",
    sourceType: "official-transcript",
    sourceTier: "tier-a",
    url: `https://digitallibrary.un.org/record/${id}`,
    rawText: `Transcript ${id}`,
    fetchedAt: "2026-12-19T00:00:00.000Z",
  });

  const [r1, r2] = await Promise.all([
    Promise.resolve().then(() =>
      processCandidateEvent(
        {
          title: "Press Remarks on Regional Diplomacy",
          eventType: "press-conference",
          summary: "Morning remarks at Venue A",
          startDate: "2024-12-01",
          venue: "Palais des Nations",
          city: "Geneva",
          country: "Switzerland",
          temporalPrecision: "exact-day",
          participants: [{ name: "Benjamin Netanyahu", role: "principal" }],
          claims: [],
        },
        makeSrc("src-pr44-conc-1")
      )
    ),
    Promise.resolve().then(() =>
      processCandidateEvent(
        {
          title: "Press Remarks on Regional Diplomacy",
          eventType: "press-conference",
          summary: "Evening remarks at Venue B",
          startDate: "2024-12-01",
          venue: "International Conference Centre Geneva",
          city: "Geneva",
          country: "Switzerland",
          temporalPrecision: "exact-day",
          participants: [{ name: "Benjamin Netanyahu", role: "principal" }],
          claims: [],
        },
        makeSrc("src-pr44-conc-2")
      )
    ),
  ]);

  assert.ok(r1.publishedEventId && r2.publishedEventId);
  assert.notEqual(
    r1.publishedEventId,
    r2.publishedEventId,
    "Distinct same-day venues must not merge into the same event ID"
  );
  assert.ok(store.events.some((e) => e.id === r1.publishedEventId));
  assert.ok(store.events.some((e) => e.id === r2.publishedEventId));
});

test("gemini-pr-review.mjs fails closed in CI, rejects CHANGES REQUESTED, and never fakes [x] checks", async () => {
  const { runAutomatedReview, parseReviewVerdict } = await import("../scripts/gemini-pr-review.mjs");

  assert.equal(parseReviewVerdict("**Review Verdict**: ❌ **CHANGES REQUESTED**").blocking, true);
  assert.equal(parseReviewVerdict("**Review Verdict**: ✅ **APPROVED**").blocking, false);

  const failedOutcome = await runAutomatedReview({
    diff: "+ const x = 1;",
    changedFiles: ["M\tapp/page.tsx"],
    env: {
      CI: "true",
      GEMINI_API_KEY: "test-key",
      GITHUB_TOKEN: "test-gh-token",
      GITHUB_MODELS_FALLBACK: "true",
    },
    fetchImpl: async () => ({
      ok: false,
      status: 402,
      statusText: "Payment Required",
      text: async () => JSON.stringify({ error: { message: "Your prepayment credits are depleted" } }),
    }),
  });
  assert.equal(failedOutcome.exitCode, 1);
  assert.equal(failedOutcome.ok, false);
  assert.ok(!failedOutcome.reviewBody.includes("[x]"), "Failure report must never fabricate passing [x] checkboxes");
  assert.match(failedOutcome.reviewBody, /402/);

  const offlineOutcome = await runAutomatedReview({
    diff: "+ const x = 1;",
    changedFiles: ["M\tapp/page.tsx"],
    env: { CI: "false" },
    offline: true,
  });
  assert.equal(offlineOutcome.exitCode, 0);
  assert.ok(!offlineOutcome.reviewBody.includes("[x]"), "Offline pre-check must never emit [x] approvals");
  assert.match(offlineOutcome.reviewBody, /Offline Static Diff Pre-Check/i);
});

test("documentation paths exist and Drizzle schemas align with reconciliation migration", () => {
  const stalePaths = [
    "data/rewind.ts",
    "data/people-master-seed.ts",
    "data/roles-seed.ts",
    "lib/ingestion/policy.ts",
    "lib/rewind/format.ts",
    "scripts/ingest-event.ts",
    "tests/evidence-ingestion-pipeline.test.mjs",
    "tests/git-workflow-and-branch-safety.test.mjs",
    "tests/people-directory-views-and-bio-audit.test.mjs",
    "tests/supabase-architecture.test.mjs",
  ];
  const docsToCheck = [
    "AGENTS.md",
    "docs/ARCHITECTURE.md",
    "docs/CONTRIBUTING.md",
    "docs/architecture/EVENT_MODEL_V2.md",
    "docs/architecture/REPO_GROWTH_AND_ROADMAP.md",
    "docs/standards/TAXONOMY_AND_SYSTEM_FUNCTIONS.md",
  ];
  for (const rel of docsToCheck) {
    const content = fs.readFileSync(path.join(root, rel), "utf-8");
    for (const stale of stalePaths) {
      assert.equal(content.includes(stale), false, `${rel} must not contain stale path ${stale}`);
    }
  }

  const migrationSql = fs.readFileSync(
    path.join(root, "supabase/migrations/20260904180000_reconcile_live_schema_rls_and_indexes.sql"),
    "utf-8"
  );
  assert.match(migrationSql, /SET search_path = ''/);
  assert.match(migrationSql, /idx_people_pub_status/);
  assert.match(migrationSql, /event_person_location_sources/);
  assert.match(migrationSql, /DEFAULT 'limited'/);
});
