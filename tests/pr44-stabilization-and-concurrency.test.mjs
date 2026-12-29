import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createServer } from "vite";

// Isolate from any live database: these suites exercise the in-memory store
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;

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
  assert.equal(alreadyCount, 1, "Exactly one concurrent verifyEvent call must report alreadyVerified");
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

    // 4. Same-origin cookie POST passes CSRF guard and reaches verifyEvent (400 Event not found)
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
    assert.equal(sameOriginRes.status, 400);
    const sameOriginBody = await sameOriginRes.json();
    assert.match(String(sameOriginBody.error || ""), /Event not found/i);

    // 5. Bearer token POST bypasses cookie CSRF check and reaches verifyEvent (400 Event not found)
    const bearerReq = new Request("http://localhost:3000/api/admin/evidence", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.SESSION_SECRET}`,
      },
      body: JSON.stringify({ action: "verify_event", eventId: "evt-does-not-exist" }),
    });
    const bearerRes = await routeMod.POST(bearerReq);
    assert.equal(bearerRes.status, 400);
    const bearerBody = await bearerRes.json();
    assert.match(String(bearerBody.error || ""), /Event not found/i);

    // 6. Malformed pagination parameters are rejected with HTTP 400
    const badPageReq = new Request("http://localhost:3000/api/admin/evidence?provisionalPage=2junk&provisionalPageSize=10", {
      method: "GET",
      headers: {
        authorization: `Bearer ${process.env.SESSION_SECRET}`,
      },
    });
    const badPageRes = await routeMod.GET(badPageReq);
    assert.equal(badPageRes.status, 400);

    const badSizeReq = new Request("http://localhost:3000/api/admin/evidence?provisionalPage=1&provisionalPageSize=10abc", {
      method: "GET",
      headers: {
        authorization: `Bearer ${process.env.SESSION_SECRET}`,
      },
    });
    const badSizeRes = await routeMod.GET(badSizeReq);
    assert.equal(badSizeRes.status, 400);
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
  const observedCursors = [];

  const makeKeysetBuilder = (table) => {
    let cursorFilter = null;
    let limitVal = 1000;
    let rangeWindow = null;
    const builder = {
      select: () => builder,
      eq: () => builder,
      ilike: () => builder,
      like: () => builder,
      in: () => builder,
      order: () => builder,
      range: (from, to) => {
        rangeWindow = { from, to };
        return builder;
      },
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
        observedCursors.push(cursorFilter);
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
        const sliced = rangeWindow
          ? subset.slice(rangeWindow.from, rangeWindow.to + 1)
          : subset.slice(0, limitVal);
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
  assert.ok(callNum >= 2, "Keyset scan must issue a second batch for 505 rows");
  assert.match(String(observedCursors[1] || ""), /id\.gt\.evt-keyset-0499\)/, "Second batch must use cursor from last row of batch 1");

  // 4. Complete single-batch response (count === returned rows) stops without issuing a second request
  let singleBatchCalls = 0;
  const singleBatchRow = [
    {
      id: "evt-single-0001",
      slug: "evt-single-0001",
      title: "Single Row Event",
      summary: "Single row exact count test",
      start_date: "2024-02-01",
      publication_status: "published",
      verification_status: "verified",
      city: "London",
      country: "United Kingdom",
      address: "10 Downing Street",
      address_id: null,
    },
  ];
  const makeSingleBuilder = (table) => {
    const builder = {
      select: () => builder,
      eq: () => builder,
      ilike: () => builder,
      like: () => builder,
      in: () => builder,
      order: () => builder,
      range: () => builder,
      or: () => builder,
      limit: () => builder,
      maybeSingle: async () => ({ data: null, error: null }),
      then: (resolve) => {
        if (table !== "events") return resolve({ data: [], error: null });
        singleBatchCalls++;
        resolve({ data: singleBatchCalls === 1 ? singleBatchRow : [], count: 1, error: null });
      },
    };
    return builder;
  };
  const singleRes = await getEvents(
    {
      legacyAddressQuery: {
        streetAddress: "10 Downing Street",
        city: "London",
        country: "United Kingdom",
      },
      page: 1,
      limit: 50,
    },
    { from: (table) => makeSingleBuilder(table) }
  );
  assert.equal(singleRes.error, null);
  assert.equal(singleRes.count, 1);
  assert.equal(singleBatchCalls, 1, "Complete single-batch exact-count response must not trigger a redundant second request");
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
  // Conflicting localities must stay distinct while bare street matches locality-suffixed form
  assert.equal(
    matchesStreetAddressIdentity("10 High Street, Oxford", "10 High Street, London", ["Oxford", "London"]),
    false
  );
  assert.equal(
    matchesStreetAddressIdentity("10 High Street", "10 High Street, London", ["London"]),
    true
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
  const { runAutomatedReview, parseReviewVerdict, DEFAULT_MAX_DIFF_CHARS } = await import("../scripts/gemini-pr-review.mjs");

  assert.equal(DEFAULT_MAX_DIFF_CHARS, 300000);
  assert.equal(parseReviewVerdict("**Review Verdict**: ❌ **CHANGES REQUESTED**").blocking, true);
  assert.equal(parseReviewVerdict("**Review Verdict**: ✅ **APPROVED**").blocking, false);
  assert.deepEqual(
    parseReviewVerdict("**Review Verdict**: ⚠️ **APPROVED WITH NITS**"),
    { status: "APPROVED WITH NITS", blocking: false },
  );
  const notApproved = parseReviewVerdict("**Review Verdict**: ❌ **NOT APPROVED**");
  assert.equal(notApproved.blocking, true);
  assert.notEqual(notApproved.status, "APPROVED");
  const conditionallyApproved = parseReviewVerdict("**Review Verdict**: ⚠️ **CONDITIONALLY APPROVED**");
  assert.equal(conditionallyApproved.blocking, true);
  assert.notEqual(conditionallyApproved.status, "APPROVED");
  const proseApproved = parseReviewVerdict("The proposal was approved earlier.");
  assert.equal(proseApproved.blocking, true);
  assert.equal(proseApproved.status, "UNKNOWN");
  assert.equal(parseReviewVerdict("Review incomplete").blocking, true);
  assert.equal(parseReviewVerdict("Review incomplete").status, "UNKNOWN");

  const truncatedOutcome = await runAutomatedReview({
    diff: "+ const x = 123456789012345678901234567890;",
    changedFiles: ["M\tapp/page.tsx"],
    maxDiffChars: 20,
    env: { CI: "true", GEMINI_API_KEY: "test-key" },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: "**Review Verdict**: ✅ **APPROVED**" }] } }],
      }),
    }),
  });
  assert.equal(truncatedOutcome.truncated, true);
  assert.equal(truncatedOutcome.ok, false);
  assert.equal(truncatedOutcome.exitCode, 1);
  assert.equal(truncatedOutcome.verdict.blocking, true);
  assert.match(truncatedOutcome.reviewBody, /Partial Coverage \(Blocking\)/);

  const completeOutcome = await runAutomatedReview({
    diff: "+ const x = 1;",
    changedFiles: ["M\tapp/page.tsx"],
    maxDiffChars: 100,
    env: { CI: "true", GEMINI_API_KEY: "test-key" },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: "**Review Verdict**: ✅ **APPROVED**" }] } }],
      }),
    }),
  });
  assert.equal(completeOutcome.truncated, false);
  assert.equal(completeOutcome.ok, true);
  assert.equal(completeOutcome.exitCode, 0);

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

test("round-2 regressions: incidental dates, 503 vs contradiction, approve corroboration, and rejected merge persistence", async () => {
  const {
    fetchedDocumentCorroboratesCandidate,
    fetchedDocumentPositivelyContradictsCandidate,
  } = await vite.ssrLoadModule("/lib/ingestion/source-verification.ts");
  const { processCandidateEvent } = await vite.ssrLoadModule("/lib/ingestion/pipeline.ts");
  const { approveCandidate, mergeCandidate, verifyEvent } = await vite.ssrLoadModule("/lib/evidence-service.ts");
  const { getRelationalStore } = await vite.ssrLoadModule("/lib/db/client.ts");
  const store = getRelationalStore();

  // 1. Incidental date reference inside aligned transcript must not reject a month-headed sitting
  const juneTranscriptBody =
    "Official Hansard Sitting — June 2024. Debate on Foreign Affairs by Benjamin Netanyahu regarding the 14 June 2024 vote in parliament.";
  assert.equal(
    fetchedDocumentCorroboratesCandidate(
      {
        sourceId: "src-r2-incidental",
        url: "https://hansard.parliament.uk/2024-06-15",
        httpStatus: 200,
        sha256: sha256Hex(juneTranscriptBody),
        rawContent: juneTranscriptBody,
        fetchProvenance: "verified-http-fetch",
      },
      {
        title: "Debate on Foreign Affairs",
        startDate: "2024-06-15",
        city: "London",
        participants: [{ name: "Benjamin Netanyahu" }],
      },
      "Debate on Foreign Affairs by Benjamin Netanyahu regarding the 14 June 2024 vote"
    ),
    true
  );

  // Explicit occurrence date header on wrong day still conflicts
  const wrongHeaderBody =
    "14 June 2024 — Debate on Foreign Affairs. Benjamin Netanyahu addressed the House in London.";
  assert.equal(
    fetchedDocumentPositivelyContradictsCandidate(
      {
        sourceId: "src-r2-wrong-header",
        url: "https://hansard.parliament.uk/2024-06-14",
        httpStatus: 200,
        sha256: sha256Hex(wrongHeaderBody),
        rawContent: wrongHeaderBody,
        fetchProvenance: "verified-http-fetch",
      },
      {
        title: "Debate on Foreign Affairs",
        startDate: "2024-06-15",
        city: "London",
      }
    ),
    true
  );

  // 2. 503 maintenance response is unavailable evidence, NOT REW-POL-EVIDENCE-CONFLICT
  const maintBody = "503 Service Unavailable — scheduled maintenance window.";
  const maintRes = await processCandidateEvent(
    {
      title: "Maintenance Window Resilient Session 2024",
      eventType: "official-visit",
      summary: "Diplomatic visit unaffected by transient 503 maintenance page.",
      startDate: "2024-09-10",
      venue: "Palais des Nations",
      city: "Geneva",
      country: "Switzerland",
      temporalPrecision: "exact-day",
      participants: [{ name: "Benjamin Netanyahu", role: "principal" }],
      claims: [],
    },
    {
      sourceId: "src-r2-503",
      sourceTitle: "UN Maintenance Fetch",
      publisher: "UN",
      sourceType: "official-transcript",
      sourceTier: "tier-a",
      url: "https://digitallibrary.un.org/record/503001",
      rawText: "Diplomatic visit transcript.",
      fetchedAt: "2026-12-19T00:00:00.000Z",
      fetchResult: {
        url: "https://digitallibrary.un.org/record/503001",
        requestedUrl: "https://digitallibrary.un.org/record/503001",
        httpStatus: 503,
        contentType: "text/plain",
        sha256: sha256Hex(maintBody),
        rawContent: maintBody,
        fetchedAt: "2026-12-19T00:00:00.000Z",
        fetchProvenance: "verified-http-fetch",
      },
    }
  );
  assert.notEqual(maintRes.policy.ruleId, "REW-POL-EVIDENCE-CONFLICT");
  assert.equal(maintRes.lane, "auto-publish");
  const maintEvt = store.events.find((e) => e.id === maintRes.publishedEventId);
  assert.ok(maintEvt);
  assert.equal(maintEvt.verificationStatus, "provisional");

  // 3. approveCandidate keeps candidate with contradicting-year fetch provisional (not verified/0.98)
  const conflictSrcId = "src-r2-appr-conflict";
  const conflictBody = "2021-05-05 Archival record from a completely different year for Geneva Briefing.";
  store.sources.push({
    id: conflictSrcId,
    title: "UN Record Conflict",
    publisher: "UN",
    sourceType: "official-transcript",
    tier: "tier-a",
    url: "https://digitallibrary.un.org/record/r2-appr-conflict",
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
    id: store.sourceFetches.length + 1,
    sourceId: conflictSrcId,
    url: "https://digitallibrary.un.org/record/r2-appr-conflict",
    requestedUrl: "https://digitallibrary.un.org/record/r2-appr-conflict",
    httpStatus: 200,
    sha256: sha256Hex(conflictBody),
    rawContent: conflictBody,
    contentType: "text/plain",
    fetchProvenance: "verified-http-fetch",
    fetchedAt: new Date(),
  });
  const apprCandId = "cand-r2-appr-conflict";
  store.candidateEvents.push({
    id: apprCandId,
    fingerprint: "fp-r2-appr-conflict",
    rawExtraction: JSON.stringify({
      sourceId: conflictSrcId,
      eventType: "press-conference",
      summary: "Geneva Briefing 2024",
      venue: "Palais des Nations",
      city: "Geneva",
      country: "Switzerland",
      participants: [{ name: "Benjamin Netanyahu", role: "principal" }],
    }),
    suggestedTitle: "Geneva Briefing 2024",
    suggestedDate: "2024-05-05",
    suggestedPlace: "Palais des Nations, Geneva, Switzerland",
    suggestedParticipants: JSON.stringify([{ name: "Benjamin Netanyahu", role: "principal" }]),
    primarySourceTier: "tier-a",
    assignedLane: "human-review",
    duplicateMatchId: null,
    duplicateSimilarity: 0,
    status: "pending",
    rejectionReason: null,
    createdAt: new Date(),
  });
  const apprRes = await approveCandidate(apprCandId, "Editor R2");
  assert.equal(apprRes.success, true);
  assert.equal(apprRes.verificationStatus, "provisional");
  const apprEvt = store.events.find((e) => e.id === apprRes.eventSlug);
  assert.ok(apprEvt);
  assert.equal(apprEvt.verificationStatus, "provisional");
  assert.equal(apprEvt.verificationEligibleSourceIds?.includes(conflictSrcId), false);

  // 4. Merging Room B into Room A marks Room B source rejected so verifyEvent cannot promote Room A from it
  const roomAEventId = "evt-r2-room-a";
  const roomBSrcId = "src-r2-room-b";
  const roomBBody = "2024-11-12 Diplomatic Briefing in Room B at Palais des Nations, Geneva. Benjamin Netanyahu spoke.";
  store.events.push({
    id: roomAEventId,
    slug: `${roomAEventId}-slug`,
    parentId: null,
    eventType: "press-conference",
    title: "Diplomatic Briefing",
    summary: "Briefing in Room A",
    description: null,
    startDate: "2024-11-12",
    endDate: null,
    temporalPrecision: "exact-day",
    placeId: "plc-geneva-palais-des-nations",
    subvenue: "Room A",
    verificationStatus: "provisional",
    confidenceScore: 0.5,
    publicationStatus: "published",
    publicationLane: "provisional",
    significanceScore: 70,
    sourceIds: [],
    verificationEligibleSourceIds: [],
    verificationRejectedSourceIds: [],
    participants: [{ personId: "benjamin-netanyahu", name: "Benjamin Netanyahu", role: "principal" }],
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  store.sources.push({
    id: roomBSrcId,
    title: "Room B Transcript",
    publisher: "UN",
    sourceType: "official-transcript",
    tier: "tier-a",
    url: "https://digitallibrary.un.org/record/r2-room-b",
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
    id: store.sourceFetches.length + 1,
    sourceId: roomBSrcId,
    url: "https://digitallibrary.un.org/record/r2-room-b",
    requestedUrl: "https://digitallibrary.un.org/record/r2-room-b",
    httpStatus: 200,
    sha256: sha256Hex(roomBBody),
    rawContent: roomBBody,
    contentType: "text/plain",
    fetchProvenance: "verified-http-fetch",
    fetchedAt: new Date(),
  });
  const roomBCandId = "cand-r2-room-b";
  store.candidateEvents.push({
    id: roomBCandId,
    fingerprint: "fp-r2-room-b",
    rawExtraction: JSON.stringify({
      sourceId: roomBSrcId,
      eventType: "press-conference",
      summary: "Briefing in Room B",
      venue: "Palais des Nations",
      subvenue: "Room B",
      city: "Geneva",
      country: "Switzerland",
      participants: [{ name: "Benjamin Netanyahu", role: "principal" }],
    }),
    suggestedTitle: "Diplomatic Briefing",
    suggestedDate: "2024-11-12",
    suggestedPlace: "Palais des Nations, Geneva, Switzerland",
    suggestedParticipants: JSON.stringify([{ name: "Benjamin Netanyahu", role: "principal" }]),
    primarySourceTier: "tier-a",
    assignedLane: "human-review",
    duplicateMatchId: roomAEventId,
    duplicateSimilarity: 0.9,
    status: "pending",
    rejectionReason: null,
    createdAt: new Date(),
  });
  const mergeRes = await mergeCandidate(roomBCandId, roomAEventId, "Editor R2");
  assert.equal(mergeRes.success, true);
  assert.equal(mergeRes.promotionSkippedReason, "candidate-target-mismatch");
  const roomAEafterMerge = store.events.find((e) => e.id === roomAEventId);
  assert.ok(roomAEafterMerge?.verificationRejectedSourceIds?.includes(roomBSrcId));

  const recheckRes = await verifyEvent(roomAEventId, "Editor R2");
  assert.equal(recheckRes.success, false, "Recheck must not certify Room A from rejected Room B source");
  assert.equal(roomAEafterMerge?.verificationStatus, "provisional");
});

test("round-3 regressions: PR_NUMBER dispatch binding, room prose vs designator, excerpt header dates, substring place match, stale keyset count, locality aliases, and role snapshot", async () => {
  // 1. resolveDispatchedPullRequest resolves target PR base/head diff and fails closed on API error
  const { resolveDispatchedPullRequest } = await import("../scripts/gemini-pr-review.mjs");
  const baseSha = "1111111111111111111111111111111111111111";
  const headSha = "2222222222222222222222222222222222222222";
  const gitCalls = [];
  const gitOpts = [];
  const dispatched = await resolveDispatchedPullRequest({
    prNumber: "44",
    repo: "miles-brown/REWiND",
    token: "tok",
    env: {},
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        number: 44,
        title: "Stabilize PR 44",
        base: { ref: "main", sha: baseSha },
        head: { ref: "feature/test", sha: headSha },
      }),
    }),
    execFileImpl: (cmd, args, opts) => {
      gitCalls.push([cmd, ...args]);
      gitOpts.push({ args, opts });
      if (args[0] === "diff" && args[1] === "--name-status") return "M\tapp/page.tsx\n";
      if (args[0] === "diff") return "+ const ok = true;\n";
      return "";
    },
  });
  assert.equal(dispatched.eventData.number, 44);
  assert.equal(dispatched.diff, "+ const ok = true;\n");
  assert.deepEqual(dispatched.changedFiles, ["M\tapp/page.tsx"]);
  assert.ok(gitCalls.some((c) => c[1] === "diff" && c[2] === `${baseSha}...${headSha}`));
  const fetchCall = gitOpts.find((c) => c.args[0] === "fetch");
  assert.ok(fetchCall, "Must invoke git fetch");
  assert.equal(fetchCall.opts?.env?.GIT_TERMINAL_PROMPT, "0");
  assert.equal(fetchCall.opts?.env?.GIT_CONFIG_COUNT, "2");
  assert.equal(fetchCall.opts?.env?.GIT_CONFIG_KEY_0, "http.https://github.com/.extraheader");
  assert.equal(fetchCall.opts?.env?.GIT_CONFIG_VALUE_0, "");
  assert.equal(fetchCall.opts?.env?.GIT_CONFIG_KEY_1, "http.https://github.com/.extraheader");
  assert.equal(
    fetchCall.opts?.env?.GIT_CONFIG_VALUE_1,
    `AUTHORIZATION: basic ${Buffer.from("x-access-token:tok").toString("base64")}`
  );
  assert.ok(!fetchCall.args.some((a) => String(a).includes("tok")), "Token must not appear in git argv");
  for (const diffCall of gitOpts.filter((c) => c.args[0] === "diff")) {
    assert.equal(diffCall.opts?.env, undefined, "git diff calls must not receive fetch auth env");
  }

  await assert.rejects(
    () =>
      resolveDispatchedPullRequest({
        prNumber: "44",
        repo: "miles-brown/REWiND",
        token: "tok",
        fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }),
        execFileImpl: () => "",
      }),
    /Failed to fetch PR #44 metadata/
  );

  const {
    fetchedDocumentCorroboratesCandidate,
    fetchedDocumentPositivelyContradictsCandidate,
  } = await vite.ssrLoadModule("/lib/ingestion/source-verification.ts");

  // 2. Ordinary prose "The room was full" must NOT conflict with subvenue "Room A", while "Room B" and capitalization variants MUST conflict
  const proseRoomBody = "Official Transcript 2024-06-15. The room was full during remarks by Benjamin Netanyahu in Geneva.";
  assert.equal(
    fetchedDocumentCorroboratesCandidate(
      {
        sourceId: "src-r3-prose-room",
        url: "https://digitallibrary.un.org/record/r3-prose-room",
        httpStatus: 200,
        sha256: sha256Hex(proseRoomBody),
        rawContent: proseRoomBody,
        fetchProvenance: "verified-http-fetch",
      },
      {
        title: "Geneva Remarks",
        startDate: "2024-06-15",
        subvenue: "Room A",
        city: "Geneva",
        participants: [{ name: "Benjamin Netanyahu" }],
      }
    ),
    true
  );
  const proseRoomABody = "Official Transcript 2024-06-15. The room a moment later was quiet during remarks by Benjamin Netanyahu in Geneva.";
  assert.equal(
    fetchedDocumentCorroboratesCandidate(
      {
        sourceId: "src-r3-prose-room-a",
        url: "https://digitallibrary.un.org/record/r3-prose-room-a",
        httpStatus: 200,
        sha256: sha256Hex(proseRoomABody),
        rawContent: proseRoomABody,
        fetchProvenance: "verified-http-fetch",
      },
      {
        title: "Geneva Remarks",
        startDate: "2024-06-15",
        subvenue: "Room B",
        city: "Geneva",
        participants: [{ name: "Benjamin Netanyahu" }],
      }
    ),
    true
  );
  const roomBBody = "Official Transcript 2024-06-15. Press Briefing in Room B. Benjamin Netanyahu spoke in Geneva.";
  assert.equal(
    fetchedDocumentPositivelyContradictsCandidate(
      {
        sourceId: "src-r3-room-b",
        url: "https://digitallibrary.un.org/record/r3-room-b",
        httpStatus: 200,
        sha256: sha256Hex(roomBBody),
        rawContent: roomBBody,
        fetchProvenance: "verified-http-fetch",
      },
      {
        title: "Geneva Remarks",
        startDate: "2024-06-15",
        subvenue: "Room A",
        city: "Geneva",
      }
    ),
    true
  );
  for (const [label, body, subvenue] of [
    ["upper-room-b", "Official Transcript 2024-06-15. Press Briefing in ROOM B. Benjamin Netanyahu spoke in Geneva.", "Room A"],
    ["lower-room-b", "Official Transcript 2024-06-15. Press Briefing in room B. Benjamin Netanyahu spoke in Geneva.", "Room A"],
    ["committee-room-b", "Official Transcript 2024-06-15. Session in COMMITTEE ROOM B. Benjamin Netanyahu spoke in Geneva.", "Committee Room A"],
    ["lower-room-4b", "Official Transcript 2024-06-15. Session in room 4b. Benjamin Netanyahu spoke in Geneva.", "Room 4A"],
  ]) {
    assert.equal(
      fetchedDocumentPositivelyContradictsCandidate(
        {
          sourceId: `src-r3-${label}`,
          url: `https://digitallibrary.un.org/record/r3-${label}`,
          httpStatus: 200,
          sha256: sha256Hex(body),
          rawContent: body,
          fetchProvenance: "verified-http-fetch",
        },
        {
          title: "Geneva Remarks",
          startDate: "2024-06-15",
          subvenue,
          city: "Geneva",
        }
      ),
      true,
      `Expected room conflict for ${label}`,
    );
  }

  // 3. Occurrence header date inside aligned excerpt MUST still reject mismatched sitting date
  const excerptHeaderBody = "14 June 2024 — Geneva address by Benjamin Netanyahu.";
  assert.equal(
    fetchedDocumentCorroboratesCandidate(
      {
        sourceId: "src-r3-excerpt-header",
        url: "https://digitallibrary.un.org/record/r3-excerpt-header",
        httpStatus: 200,
        sha256: sha256Hex(excerptHeaderBody),
        rawContent: excerptHeaderBody,
        fetchProvenance: "verified-http-fetch",
      },
      {
        title: "Geneva address",
        startDate: "2024-06-15",
        city: "Geneva",
        participants: [{ name: "Benjamin Netanyahu" }],
      },
      excerptHeaderBody
    ),
    false
  );
  assert.equal(
    fetchedDocumentPositivelyContradictsCandidate(
      {
        sourceId: "src-r3-excerpt-header-contra",
        url: "https://digitallibrary.un.org/record/r3-excerpt-header",
        httpStatus: 200,
        sha256: sha256Hex(excerptHeaderBody),
        rawContent: excerptHeaderBody,
        fetchProvenance: "verified-http-fetch",
      },
      {
        title: "Geneva address",
        startDate: "2024-06-15",
        city: "Geneva",
      },
      excerptHeaderBody
    ),
    true
  );

  // 4. In-memory substring place match ("Wellington Hall Annex" -> "Wellington Hall") must NOT bypass venue conflict
  const { resolvePlace, isAuthoritativeVenuePlaceMatch } = await vite.ssrLoadModule("/lib/ingestion/resolve.ts");
  const { findDuplicateEvent } = await vite.ssrLoadModule("/lib/ingestion/deduplicate.ts");
  const { getRelationalStore } = await vite.ssrLoadModule("/lib/db/client.ts");
  const store = getRelationalStore();
  store.places.push({
    id: "plc-r3-wellington-hall",
    slug: "wellington-hall-r3",
    venue: "Wellington Hall",
    city: "Bridgetown",
    country: "Barbados",
    placeType: "venue",
    latitude: null,
    longitude: null,
  });
  const subPlaceRes = resolvePlace("Wellington Hall Annex", "Bridgetown", "Barbados");
  assert.equal(subPlaceRes.placeMatchType, "substring");
  assert.equal(isAuthoritativeVenuePlaceMatch(subPlaceRes), false);
  store.events.push({
    id: "evt-r3-wellington-main",
    slug: "evt-r3-wellington-main",
    parentId: null,
    eventType: "press-conference",
    title: "Caribbean Trade Forum",
    summary: "Remarks at Wellington Hall",
    description: null,
    startDate: "2024-10-20",
    endDate: null,
    temporalPrecision: "exact-day",
    placeId: "plc-r3-wellington-hall",
    verificationStatus: "verified",
    confidenceScore: 0.98,
    publicationStatus: "published",
    publicationLane: "auto-publish",
    significanceScore: 70,
    sourceIds: [],
    participants: [{ personId: "benjamin-netanyahu", name: "Benjamin Netanyahu", role: "principal" }],
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const subDupMatch = findDuplicateEvent({
    title: "Caribbean Trade Forum",
    summary: "Remarks at Wellington Hall Annex",
    startDate: "2024-10-20",
    temporalPrecision: "exact-day",
    eventType: "press-conference",
    venue: "Wellington Hall Annex",
    city: "Bridgetown",
    country: "Barbados",
    participants: [{ name: "Benjamin Netanyahu", role: "principal" }],
    claims: [],
  });
  assert.equal(subDupMatch.isDuplicate, false, "Substring place match must not collapse distinct venue annexes");

  // 5. Keyset scan must NOT stop early against batch 1's stale reportedTotal when a new row appears before batch 2
  const { getEvents } = await vite.ssrLoadModule("/lib/rewind/events.ts");
  let ksRows = Array.from({ length: 1000 }, (_, i) => ({
    id: `evt-stale-${String(i).padStart(4, "0")}`,
    slug: `evt-stale-${String(i).padStart(4, "0")}`,
    title: `Stale Count Event ${i}`,
    summary: "Stale count regression",
    start_date: "2024-03-01",
    publication_status: "published",
    verification_status: "verified",
    city: "London",
    country: "United Kingdom",
    address: "12 Downing Street",
    address_id: null,
  }));
  let ksCalls = 0;
  const makeStaleBuilder = (table) => {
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
        ksCalls++;
        if (ksCalls === 2) {
          // Insert a new row between batch 1 cursor (0499) and final original row (0999)
          ksRows.push({
            id: "evt-stale-0600b",
            slug: "evt-stale-0600b",
            title: "Newly Published Event",
            summary: "Inserted mid-scan",
            start_date: "2024-03-01",
            publication_status: "published",
            verification_status: "verified",
            city: "London",
            country: "United Kingdom",
            address: "12 Downing Street",
            address_id: null,
          });
          ksRows.sort((a, b) => a.id.localeCompare(b.id));
        }
        let subset = ksRows.slice();
        if (cursorFilter) {
          const m = cursorFilter.match(/id\.gt\.([^)]+)\)/);
          if (m) subset = subset.filter((r) => r.id > m[1]);
        }
        resolve({ data: subset.slice(0, limitVal), count: ksRows.length, error: null });
      },
    };
    return builder;
  };
  const ksRes = await getEvents(
    {
      legacyAddressQuery: {
        streetAddress: "12 Downing Street",
        city: "London",
        country: "United Kingdom",
      },
      page: 1,
      limit: 50,
    },
    { from: (table) => makeStaleBuilder(table) }
  );
  assert.equal(ksRes.error, null);
  assert.equal(ksRes.count, 1001, "Keyset scan must continue past batch 1's reportedTotal and retrieve evt-stale-0999");

  // 6. Locality alias normalization in matchesStreetAddressIdentity ("NYC" === "New York", "Oxford" !== "London", US/UK aliases, and non-Latin distinctness)
  const { matchesStreetAddressIdentity } = await vite.ssrLoadModule("/lib/rewind/utils.ts");
  assert.equal(
    matchesStreetAddressIdentity(
      "10 High Street, NYC",
      "10 High Street, New York, United States",
      ["New York", "United States"]
    ),
    true
  );
  assert.equal(
    matchesStreetAddressIdentity("10 High Street, Oxford", "10 High Street, London", ["Oxford", "London"]),
    false
  );
  assert.equal(
    matchesStreetAddressIdentity("10 High Street, US", "10 High Street, United States"),
    true
  );
  assert.equal(
    matchesStreetAddressIdentity("10 Downing Street, UK", "10 Downing Street, United Kingdom"),
    true
  );
  assert.equal(
    matchesStreetAddressIdentity("10 Downing Street, Great Britain", "10 Downing Street, United Kingdom"),
    true
  );
  assert.equal(
    matchesStreetAddressIdentity("1-1-1, 東京", "1-1-1, 大阪"),
    false
  );
  assert.equal(
    matchesStreetAddressIdentity("1-1-1, 東京", "1-1-1, 東京"),
    true
  );
  assert.equal(
    matchesStreetAddressIdentity("1-1-1, 東京 1", "1-1-1, 大阪 1"),
    false
  );
  assert.equal(
    matchesStreetAddressIdentity("10 Lenina, Москва", "10 Lenina, Казань"),
    false
  );

  // 7. person_roles migration records full pre-consolidation rows in audit_log before DELETE
  const rolesMigSql = fs.readFileSync(
    path.join(root, "supabase/migrations/20260904170000_person_roles_natural_identity.sql"),
    "utf-8"
  );
  assert.match(rolesMigSql, /'consolidated_rows',\s*v_prior_rows/);
  assert.match(rolesMigSql, /'end_date',\s*end_date/);
  assert.match(rolesMigSql, /'is_current',\s*is_current/);
  assert.match(rolesMigSql, /'organisation_id',\s*organisation_id/);
});

test("hasSubvenueRoomConflict compares base room kinds when only one label has a modifier", async () => {
  const {
    fetchedDocumentCorroboratesCandidate,
    fetchedDocumentPositivelyContradictsCandidate,
  } = await vite.ssrLoadModule("/lib/ingestion/source-verification.ts");

  const makeFetch = (id, body) => ({
    sourceId: id,
    url: `https://digitallibrary.un.org/record/${id}`,
    httpStatus: 200,
    sha256: sha256Hex(body),
    rawContent: body,
    fetchProvenance: "verified-http-fetch",
  });

  // Candidate "Room A" vs source "committee Room B" -> conflict, must NOT corroborate
  const committeeRoomBBody = "Official Transcript 2024-06-15. Session in committee Room B. Benjamin Netanyahu spoke in Geneva.";
  const roomACandidate = {
    title: "Geneva Remarks",
    startDate: "2024-06-15",
    subvenue: "Room A",
    city: "Geneva",
    participants: [{ name: "Benjamin Netanyahu" }],
  };
  assert.equal(fetchedDocumentPositivelyContradictsCandidate(makeFetch("src-mod-1", committeeRoomBBody), roomACandidate), true);
  assert.equal(fetchedDocumentCorroboratesCandidate(makeFetch("src-mod-1", committeeRoomBBody), roomACandidate), false);

  // Candidate "Committee Room A" vs source "room B" -> conflict, must NOT corroborate
  const plainRoomBBody = "Official Transcript 2024-06-15. Session in room B. Benjamin Netanyahu spoke in Geneva.";
  const committeeRoomACandidate = {
    title: "Geneva Remarks",
    startDate: "2024-06-15",
    subvenue: "Committee Room A",
    city: "Geneva",
    participants: [{ name: "Benjamin Netanyahu" }],
  };
  assert.equal(fetchedDocumentPositivelyContradictsCandidate(makeFetch("src-mod-2", plainRoomBBody), committeeRoomACandidate), true);
  assert.equal(fetchedDocumentCorroboratesCandidate(makeFetch("src-mod-2", plainRoomBBody), committeeRoomACandidate), false);

  // Candidate "Committee Room A" vs source "Room A" -> same base kind and code, must corroborate
  const plainRoomABody = "Official Transcript 2024-06-15. Remarks in Room A. Benjamin Netanyahu spoke in Geneva.";
  assert.equal(fetchedDocumentPositivelyContradictsCandidate(makeFetch("src-mod-3", plainRoomABody), committeeRoomACandidate), false);
  assert.equal(fetchedDocumentCorroboratesCandidate(makeFetch("src-mod-3", plainRoomABody), committeeRoomACandidate), true);

  // Mixed-reference transcript: generic "Room A" must NOT suppress explicit "Committee Room B" conflict
  const mixedRoomBody =
    "Official Transcript 2024-06-15. Delegates passed Room A before remarks in Committee Room B. Benjamin Netanyahu spoke in Geneva.";
  assert.equal(fetchedDocumentPositivelyContradictsCandidate(makeFetch("src-mod-mixed", mixedRoomBody), committeeRoomACandidate), true);
  assert.equal(fetchedDocumentCorroboratesCandidate(makeFetch("src-mod-mixed", mixedRoomBody), committeeRoomACandidate), false);

  // Confirm verifyEvent rejects the mixed-reference conflict while promoting the generic-room-only control
  const { getRelationalStore } = await vite.ssrLoadModule("/lib/db/client.ts");
  const { verifyEvent } = await vite.ssrLoadModule("/lib/evidence-service.ts");
  const store = getRelationalStore();
  store.places.push({
    id: "plc-mod-geneva",
    slug: "plc-mod-geneva",
    venue: "Palais des Nations",
    city: "Geneva",
    country: "Switzerland",
    placeType: "venue",
    latitude: null,
    longitude: null,
  });

  const makeSourceAndEvent = (suffix, body) => {
    const srcId = `src-mod-ve-${suffix}`;
    const evtId = `evt-mod-ve-${suffix}`;
    store.sources.push({
      id: srcId,
      title: `UN Transcript ${suffix}`,
      publisher: "UN",
      sourceType: "official-transcript",
      tier: "tier-a",
      url: `https://digitallibrary.un.org/record/${srcId}`,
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
      sourceId: srcId,
      url: `https://digitallibrary.un.org/record/${srcId}`,
      httpStatus: 200,
      sha256: sha256Hex(body),
      rawContent: body,
      fetchProvenance: "verified-http-fetch",
      fetchedAt: new Date().toISOString(),
    });
    store.events.push({
      id: evtId,
      slug: `${evtId}-slug`,
      parentId: null,
      eventType: "speech-plenary",
      title: "Geneva Remarks",
      summary: "Remarks in Committee Room A",
      description: null,
      startDate: "2024-06-15",
      endDate: null,
      temporalPrecision: "exact-day",
      placeId: "plc-mod-geneva",
      subvenue: "Committee Room A",
      latitude: null,
      longitude: null,
      verificationStatus: "provisional",
      publicationStatus: "published",
      confidenceScore: 0.5,
      sourceIds: [srcId],
      verificationEligibleSourceIds: [],
      participants: [{ personId: "benjamin-netanyahu", name: "Benjamin Netanyahu", role: "principal" }],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return { srcId, evtId };
  };

  const mixedPair = makeSourceAndEvent("mixed", mixedRoomBody);
  const mixedVerifyRes = await verifyEvent(mixedPair.evtId, "Editor Room");
  assert.equal(mixedVerifyRes.success, false, "Mixed-reference transcript with explicit Committee Room B conflict must block promotion");
  assert.equal(store.events.find((e) => e.id === mixedPair.evtId)?.verificationStatus, "provisional");

  const controlPair = makeSourceAndEvent("control", plainRoomABody);
  const controlVerifyRes = await verifyEvent(controlPair.evtId, "Editor Room");
  assert.equal(controlVerifyRes.success, true, "Generic-room-only control matching base kind and code must still promote");
  assert.equal(store.events.find((e) => e.id === controlPair.evtId)?.verificationStatus, "verified");

  // Candidate "Committee Room A" vs source "Press Room B" -> distinct explicit modifiers, no conflict
  const pressRoomBBody = "Official Transcript 2024-06-15. Session in Press Room B. Benjamin Netanyahu spoke in Geneva.";
  assert.equal(fetchedDocumentPositivelyContradictsCandidate(makeFetch("src-mod-4", pressRoomBBody), committeeRoomACandidate), false);
});

test("parseReviewVerdict inspects verdict fields without letting quoted blocking examples override approvals", async () => {
  const { parseReviewVerdict } = await import("../scripts/gemini-pr-review.mjs");

  const quotedExamples = [
    "### Audit Summary",
    "Confirmed the parser rejects `❌ CHANGES REQUESTED` and \"Verdict: BLOCKED\".",
    "> **Verdict**: ❌ **CHANGES REQUESTED**",
    "```md",
    "**Review Verdict**: ❌ **CHANGES REQUESTED**",
    "```",
  ].join("\n");

  assert.deepEqual(
    parseReviewVerdict(`${quotedExamples}\n- **Review Verdict**: ✅ **APPROVED**`),
    { status: "APPROVED", blocking: false }
  );
  assert.deepEqual(
    parseReviewVerdict(`${quotedExamples}\n- **Review Verdict**: ⚠️ **APPROVED WITH NITS**`),
    { status: "APPROVED WITH NITS", blocking: false }
  );

  // Actual blocking verdict fields remain blocking
  assert.deepEqual(
    parseReviewVerdict("**Verdict**: ❌ **CHANGES REQUESTED**"),
    { status: "CHANGES REQUESTED", blocking: true }
  );
  assert.deepEqual(
    parseReviewVerdict("### Review Verdict\n\n❌ **BLOCKED**"),
    { status: "CHANGES REQUESTED", blocking: true }
  );
  assert.deepEqual(
    parseReviewVerdict("❌ **CHANGES REQUESTED**"),
    { status: "CHANGES REQUESTED", blocking: true }
  );

  // Unknown verdicts and unlabelled blocking prose stay blocking (fail-closed)
  assert.deepEqual(
    parseReviewVerdict("**Review Verdict**: 🤔 **NEEDS DISCUSSION**"),
    { status: "UNKNOWN", blocking: true }
  );
  assert.deepEqual(
    parseReviewVerdict("Prose mentioning ❌ CHANGES REQUESTED with no verdict field."),
    { status: "UNKNOWN", blocking: true }
  );

  // Independent verdict fields: a later blocking or empty verdict must NOT be swallowed by a prior field
  assert.deepEqual(
    parseReviewVerdict("- **Verdict**: ✅ **APPROVED**\n- **Review Verdict**: ❌ **CHANGES REQUESTED**"),
    { status: "CHANGES REQUESTED", blocking: true }
  );
  assert.deepEqual(
    parseReviewVerdict("**Verdict**: ✅ **APPROVED**\n\n**Review Verdict**: ❌ **BLOCKED**"),
    { status: "CHANGES REQUESTED", blocking: true }
  );
  assert.deepEqual(
    parseReviewVerdict("**Verdict**:\n  **Review Verdict**: ❌ **CHANGES REQUESTED**"),
    { status: "CHANGES REQUESTED", blocking: true }
  );
  assert.deepEqual(
    parseReviewVerdict("**Verdict**: ✅ **APPROVED**\n**Review Verdict**:"),
    { status: "UNKNOWN", blocking: true }
  );

  // Closing bold formatting after colon (`**Review Verdict:**`) must fall through to the next line
  assert.deepEqual(
    parseReviewVerdict("**Review Verdict:**\n✅ **APPROVED**"),
    { status: "APPROVED", blocking: false }
  );
  assert.deepEqual(
    parseReviewVerdict("**Review Verdict:**\n\n❌ **CHANGES REQUESTED**"),
    { status: "CHANGES REQUESTED", blocking: true }
  );
  assert.deepEqual(
    parseReviewVerdict("**Review Verdict:** **APPROVED**"),
    { status: "APPROVED", blocking: false }
  );
  assert.deepEqual(
    parseReviewVerdict("**Verdict:**\n**Review Verdict:** ❌ **CHANGES REQUESTED**"),
    { status: "CHANGES REQUESTED", blocking: true }
  );
  assert.deepEqual(
    parseReviewVerdict("**Verdict:** ✅ **APPROVED**\n**Review Verdict:**"),
    { status: "UNKNOWN", blocking: true }
  );
});

test("verifyEvent and sync-corpus serialize revisions and prevent stale event_sources or audit writes", async () => {
  const syncSrc = fs.readFileSync(path.join(root, "scripts/sync-corpus-to-supabase.ts"), "utf-8");
  const evidenceSrc = fs.readFileSync(path.join(root, "lib/evidence-service.ts"), "utf-8");

  // Source-level concurrency invariants
  const syncTxIdx = syncSrc.indexOf("await db.transaction(async (tx) => {");
  const syncLockIdx = syncSrc.indexOf("await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${evt.id}))`);", syncTxIdx);
  const syncInsertIdx = syncSrc.indexOf("await tx\n        .insert(schema.events)", syncTxIdx);
  assert.ok(syncTxIdx > 0 && syncLockIdx > syncTxIdx && syncInsertIdx > syncLockIdx, "sync-corpus must acquire pg_advisory_xact_lock before upserting schema.events");

  const verifyFnStart = evidenceSrc.indexOf("export async function verifyEvent(");
  const verifyFnSrc = evidenceSrc.slice(verifyFnStart);
  assert.ok(verifyFnSrc.includes('.for("update")'), "verifyEvent must lock the event row with FOR UPDATE");
  assert.ok(verifyFnSrc.includes("::text = ${evt.updatedAtText}"), "verifyEvent update guard must compare updated_at text to preserve microseconds");
  assert.ok(verifyFnSrc.includes("EXISTS (SELECT 1 FROM public.event_sources es"), "verifyEvent update guard must verify qualifying source remains linked and unrejected");

  // Runtime mock DB checks for verifyEvent revision drift vs matching revision
  const schema = await vite.ssrLoadModule("/db/schema.ts");
  const { verifyEvent } = await vite.ssrLoadModule("/lib/evidence-service.ts");

  const eventId = "evt-pr44-rev-check";
  const sourceId = "src-pr44-rev-check";
  const body = "2024-07-04 Geneva Peace Verification Forum formal transcript in Geneva by Benjamin Netanyahu.";

  const createMockDb = ({
    returningRows,
    verificationRejectionReason = null,
    eventOverrides = {},
    fetchBody = body,
  }) => {
    const calls = {
      advisoryLock: false,
      forUpdate: false,
      eventSourcesUpdates: 0,
      eventSourcesSets: [],
      auditInserts: [],
    };
    const tx = {
      execute: async (query) => {
        const chunks = Array.isArray(query?.queryChunks) ? query.queryChunks.map((c) => (typeof c === "string" ? c : c?.value?.join?.("") || "")).join("") : "";
        if (chunks.includes("pg_advisory_xact_lock")) {
          calls.advisoryLock = true;
        }
        return [];
      },
      select: () => ({
        from: (table) => {
          const resolveRows = () => {
            if (table === schema.events) {
              return [{
                id: eventId,
                slug: `${eventId}-slug`,
                title: "Geneva Peace Verification Forum",
                startDate: "2024-07-04",
                endDate: null,
                temporalPrecision: null,
                localStartTime: null,
                localEndTime: null,
                utcStartTime: null,
                utcEndTime: null,
                utcOffsetSeconds: null,
                placeId: "plc-geneva",
                venueId: null,
                subvenue: null,
                verificationStatus: "provisional",
                confidenceScore: 0.5,
                updatedAtText: "2024-07-04 12:00:00.123456",
                ...eventOverrides,
              }];
            }
            if (table === schema.places) {
              return [{ venue: "Palais des Nations", city: "Geneva" }];
            }
            if (table === schema.eventPeople) {
              return [{ notes: null, displayName: "Benjamin Netanyahu", canonicalName: "Benjamin Netanyahu" }];
            }
            if (table === schema.eventSources) {
              return [{
                id: sourceId,
                tier: "tier-a",
                sourceType: "official-transcript",
                url: "https://digitallibrary.un.org/record/rev-check",
                archiveUrl: null,
                verificationEligible: false,
                verificationRejectionReason,
              }];
            }
            if (table === schema.sourceFetches) {
              return [{
                sourceId,
                url: "https://digitallibrary.un.org/record/rev-check",
                requestedUrl: "https://digitallibrary.un.org/record/rev-check",
                sha256: sha256Hex(fetchBody),
                httpStatus: 200,
                fetchProvenance: "verified-http-fetch",
                rawContent: fetchBody,
              }];
            }
            return [];
          };
          const chain = {
            leftJoin: () => chain,
            innerJoin: () => chain,
            where: () => {
              const p = Promise.resolve(resolveRows());
              p.for = (strength) => {
                if (strength === "update" && table === schema.events) {
                  calls.forUpdate = true;
                }
                return Promise.resolve(resolveRows());
              };
              return p;
            },
          };
          return chain;
        },
      }),
      update: (table) => ({
        set: (setValues) => ({
          where: () => {
            if (table === schema.eventSources) {
              calls.eventSourcesUpdates++;
              calls.eventSourcesSets.push(setValues);
              return Promise.resolve([]);
            }
            return {
              returning: async () => returningRows,
            };
          },
        }),
      }),
      insert: (table) => ({
        values: async (vals) => {
          if (table === schema.auditLog) {
            calls.auditInserts.push(vals);
          }
          return [];
        },
      }),
    };
    return {
      calls,
      transaction: async (fn) => fn(tx),
    };
  };

  // Case A: concurrent revision drift -> returning() yields []
  const driftDb = createMockDb({ returningRows: [] });
  const driftRes = await verifyEvent(eventId, "Editor Rev", driftDb);
  assert.equal(driftDb.calls.advisoryLock, true);
  assert.equal(driftDb.calls.forUpdate, true);
  assert.equal(driftRes.success, false);
  assert.equal(driftRes.error, "Event verification state changed concurrently");
  assert.equal(driftDb.calls.eventSourcesUpdates, 0, "Must not mark event_sources eligible when revision guard fails");
  assert.equal(driftDb.calls.auditInserts.length, 0, "Must not write audit record when revision guard fails");

  // Case B: matching revision -> returning() yields [{ id: eventId }]
  const okDb = createMockDb({ returningRows: [{ id: eventId }] });
  const okRes = await verifyEvent(eventId, "Editor Rev", okDb);
  assert.equal(okDb.calls.advisoryLock, true);
  assert.equal(okDb.calls.forUpdate, true);
  assert.equal(okRes.success, true);
  assert.equal(okRes.verificationStatus, "verified");
  assert.equal(okRes.verifiedBySourceId, sourceId);
  assert.equal(okDb.calls.eventSourcesUpdates, 1, "Must mark event_sources eligible after revision-guarded event update succeeds");
  assert.equal(okDb.calls.auditInserts.length, 1, "Must write reviewed-verified audit record");
  assert.equal(okDb.calls.auditInserts[0].action, "reviewed-verified");

  // Case C: soft occurrence-changed marker can be cleared and verified by corroborating Tier-A fetch
  const invalidatedDb = createMockDb({
    returningRows: [{ id: eventId }],
    verificationRejectionReason: "occurrence-changed",
  });
  const invalidatedRes = await verifyEvent(eventId, "Editor Rev", invalidatedDb);
  assert.equal(invalidatedRes.success, true);
  assert.equal(invalidatedRes.verificationStatus, "verified");
  assert.equal(invalidatedDb.calls.eventSourcesUpdates, 1);
  assert.deepEqual(invalidatedDb.calls.eventSourcesSets[0], {
    verificationEligible: true,
    verificationRejectionReason: null,
  });

  // Case D: hard candidate-target-mismatch rejection remains blocked
  const hardRejectedDb = createMockDb({
    returningRows: [{ id: eventId }],
    verificationRejectionReason: "candidate-target-mismatch",
  });
  const hardRejectedRes = await verifyEvent(eventId, "Editor Rev", hardRejectedDb);
  assert.equal(hardRejectedRes.success, false);
  assert.equal(hardRejectedDb.calls.eventSourcesUpdates, 0);
  assert.equal(hardRejectedDb.calls.auditInserts.length, 0);

  // Case E: occurrence-changed with changed clocks rejects contradictory/clockless fetches and accepts supporting fetches
  const changedClockOverrides = {
    localStartTime: "16:00",
    localEndTime: "17:00",
    utcStartTime: "2024-07-04T14:00:00Z",
    utcEndTime: "2024-07-04T15:00:00Z",
    utcOffsetSeconds: 7200,
  };
  for (const badClockBody of [
    "2024-07-04 10:00–11:00 (08:00–09:00 UTC) Geneva Peace Verification Forum formal transcript in Geneva by Benjamin Netanyahu.",
    "2024-07-04 16:00–18:00 Geneva Peace Verification Forum formal transcript in Geneva by Benjamin Netanyahu.",
    "2024-07-04 Geneva Peace Verification Forum formal transcript in Geneva by Benjamin Netanyahu.",
  ]) {
    const db = createMockDb({
      returningRows: [{ id: eventId }],
      verificationRejectionReason: "occurrence-changed",
      eventOverrides: changedClockOverrides,
      fetchBody: badClockBody,
    });
    const res = await verifyEvent(eventId, "Editor Rev", db);
    assert.equal(res.success, false, `Expected rejection for clock body: ${badClockBody}`);
    assert.equal(db.calls.eventSourcesUpdates, 0);
  }
  for (const goodClockBody of [
    "2024-07-04 16:00–17:00 (14:00–15:00 UTC) Geneva Peace Verification Forum formal transcript in Geneva by Benjamin Netanyahu.",
    "2024-07-04 4:00 p.m. Geneva Peace Verification Forum formal transcript in Geneva by Benjamin Netanyahu.",
  ]) {
    const db = createMockDb({
      returningRows: [{ id: eventId }],
      verificationRejectionReason: "occurrence-changed",
      eventOverrides: changedClockOverrides,
      fetchBody: goodClockBody,
    });
    const res = await verifyEvent(eventId, "Editor Rev", db);
    assert.equal(res.success, true, `Expected recovery for clock body: ${goodClockBody}`);
    assert.equal(res.verificationStatus, "verified");
    assert.deepEqual(db.calls.eventSourcesSets[0], {
      verificationEligible: true,
      verificationRejectionReason: null,
    });
  }

  // Case F: occurrence-changed with changed multi-day endDate
  const multiDayOverrides = { startDate: "2024-07-04", endDate: "2024-07-06" };
  for (const badRangeBody of [
    "2024-07-04 to 2024-07-05 Geneva Peace Verification Forum formal transcript in Geneva by Benjamin Netanyahu.",
    "2024-07-04 Geneva Peace Verification Forum formal transcript in Geneva by Benjamin Netanyahu.",
  ]) {
    const db = createMockDb({
      returningRows: [{ id: eventId }],
      verificationRejectionReason: "occurrence-changed",
      eventOverrides: multiDayOverrides,
      fetchBody: badRangeBody,
    });
    const res = await verifyEvent(eventId, "Editor Rev", db);
    assert.equal(res.success, false, `Expected rejection for range body: ${badRangeBody}`);
    assert.equal(db.calls.eventSourcesUpdates, 0);
  }
  for (const goodRangeBody of [
    "July 4–6, 2024 Geneva Peace Verification Forum formal transcript in Geneva by Benjamin Netanyahu.",
    "From 2024-07-04 to 2024-07-06 Geneva Peace Verification Forum formal transcript in Geneva by Benjamin Netanyahu.",
  ]) {
    const db = createMockDb({
      returningRows: [{ id: eventId }],
      verificationRejectionReason: "occurrence-changed",
      eventOverrides: multiDayOverrides,
      fetchBody: goodRangeBody,
    });
    const res = await verifyEvent(eventId, "Editor Rev", db);
    assert.equal(res.success, true, `Expected recovery for range body: ${goodRangeBody}`);
    assert.deepEqual(db.calls.eventSourcesSets[0], {
      verificationEligible: true,
      verificationRejectionReason: null,
    });
  }

  // Case G: occurrence-changed narrowed to single-day endDate
  const singleDayOverrides = { startDate: "2024-07-04", endDate: "2024-07-04" };
  const multiOnlyDb = createMockDb({
    returningRows: [{ id: eventId }],
    verificationRejectionReason: "occurrence-changed",
    eventOverrides: singleDayOverrides,
    fetchBody: "2024-07-04 to 2024-07-06 Geneva Peace Verification Forum formal transcript in Geneva by Benjamin Netanyahu.",
  });
  assert.equal((await verifyEvent(eventId, "Editor Rev", multiOnlyDb)).success, false);
  assert.equal(multiOnlyDb.calls.eventSourcesUpdates, 0);

  const singleDayOkDb = createMockDb({
    returningRows: [{ id: eventId }],
    verificationRejectionReason: "occurrence-changed",
    eventOverrides: singleDayOverrides,
    fetchBody: "2024-07-04 Geneva Peace Verification Forum formal transcript in Geneva by Benjamin Netanyahu.",
  });
  assert.equal((await verifyEvent(eventId, "Editor Rev", singleDayOkDb)).success, true);

  // Case H: non-invalidated link with contradictory clock fetch is rejected
  const normalBadClockDb = createMockDb({
    returningRows: [{ id: eventId }],
    verificationRejectionReason: null,
    eventOverrides: { localStartTime: "16:00" },
    fetchBody: "2024-07-04 10:00 Geneva Peace Verification Forum formal transcript in Geneva by Benjamin Netanyahu.",
  });
  assert.equal((await verifyEvent(eventId, "Editor Rev", normalBadClockDb)).success, false);
  assert.equal(normalBadClockDb.calls.eventSourcesUpdates, 0);
});

test("reconcileCorpusEventSyncState and sync-corpus preserve Evidence Review decisions and retry personRoles ID conflicts", async () => {
  const { reconcileCorpusEventSyncState, CORPUS_OCCURRENCE_INVALIDATED_REASON } =
    await vite.ssrLoadModule("/lib/ingestion/source-verification.ts");

  const baseEvent = {
    title: "Geneva Climate Accord",
    startDate: "2024-06-15",
    placeId: "plc-geneva",
    venueId: "ven-palais",
    subvenue: null,
  };

  // 1. Provisional seed syncing an unchanged event promoted via Evidence Review preserves verified status, confidence, and reviewed source link
  const preserved = reconcileCorpusEventSyncState({
    existingEvent: { ...baseEvent, verificationStatus: "verified", confidenceScore: 0.98 },
    existingLinks: [
      { sourceId: "src-seed-1", verificationEligible: false, verificationRejectionReason: null },
      { sourceId: "src-reviewed-1", verificationEligible: true, verificationRejectionReason: null },
    ],
    hasReviewedVerificationAudit: true,
    incomingEvent: { ...baseEvent, verificationStatus: "provisional", confidenceScore: 0.7 },
    seedSourceIds: ["src-seed-1"],
  });
  assert.equal(preserved.occurrenceChanged, false);
  assert.equal(preserved.verificationStatus, "verified");
  assert.equal(preserved.confidenceScore, 0.98);
  assert.ok(preserved.reconciledLinks.some((l) => l.sourceId === "src-reviewed-1" && l.verificationEligible));

  // 2. Verified seed syncing an event with reviewed audit whose reviewed source was removed downgrades to provisional
  const removedReviewed = reconcileCorpusEventSyncState({
    existingEvent: { ...baseEvent, verificationStatus: "verified", confidenceScore: 0.98 },
    existingLinks: [
      { sourceId: "src-seed-1", verificationEligible: false, verificationRejectionReason: null },
    ],
    hasReviewedVerificationAudit: true,
    incomingEvent: { ...baseEvent, verificationStatus: "verified", confidenceScore: 1.0 },
    seedSourceIds: ["src-seed-1"],
  });
  assert.equal(removedReviewed.occurrenceChanged, false);
  assert.equal(removedReviewed.verificationStatus, "provisional");
  assert.equal(removedReviewed.confidenceScore, 0.7);

  // 3. Seed changing occurrence fields resets verificationEligible and downgrades reviewed event to provisional
  const changedOccurrence = reconcileCorpusEventSyncState({
    existingEvent: { ...baseEvent, verificationStatus: "verified", confidenceScore: 0.98 },
    existingLinks: [
      { sourceId: "src-seed-1", verificationEligible: true, verificationRejectionReason: null },
    ],
    hasReviewedVerificationAudit: true,
    incomingEvent: { ...baseEvent, title: "Geneva Climate Accord Amended", verificationStatus: "verified", confidenceScore: 1.0 },
    seedSourceIds: ["src-seed-1"],
  });
  assert.equal(changedOccurrence.occurrenceChanged, true);
  assert.equal(changedOccurrence.verificationStatus, "provisional");
  assert.equal(changedOccurrence.reconciledLinks[0].verificationEligible, false);

  // 4. Source-level checks in scripts/sync-corpus-to-supabase.ts
  const syncSrc = fs.readFileSync(path.join(root, "scripts/sync-corpus-to-supabase.ts"), "utf-8");
  assert.match(syncSrc, /\.from\(schema\.events\)\s*\n\s*\.where\(eq\(schema\.events\.id, evt\.id\)\)\s*\n\s*\.for\("update"\)/);
  assert.ok(syncSrc.includes('inArray(schema.auditLog.action, ["reviewed-verified", "verified-promoted"])'));
  assert.ok(syncSrc.includes("reconcileCorpusEventSyncState("));
  assert.match(
    syncSrc,
    /\.insert\(schema\.personRoles\)\s*\n\s*\.values\(chunk\)\s*\n\s*\.onConflictDoNothing\(\)\s*\n\s*\.returning\(\{ id: schema\.personRoles\.id \}\)/
  );
  assert.ok(syncSrc.includes("if (!insertedIds.has(role.id))"));

  // 5. Temporal bounds & participant changes invalidate reviewed certification even when core label/place match
  const temporalBase = {
    ...baseEvent,
    eventType: "summit",
    endDate: "2024-06-15",
    temporalPrecision: "exact-minute",
    localStartTime: "10:00",
    localEndTime: "11:00",
    utcStartTime: "2024-06-15T08:00:00Z",
    utcEndTime: "2024-06-15T09:00:00Z",
    utcOffsetSeconds: 7200,
  };
  const baseParticipants = [
    { personId: "person-a", attendanceMode: "physical" },
    { personId: "person-b", attendanceMode: "remote-live" },
  ];

  const temporalChanged = reconcileCorpusEventSyncState({
    existingEvent: { ...temporalBase, verificationStatus: "verified", confidenceScore: 0.98 },
    existingLinks: [
      { sourceId: "src-seed-1", verificationEligible: true, verificationRejectionReason: null },
      { sourceId: "src-reviewed-extra", verificationEligible: true, verificationRejectionReason: null },
    ],
    hasReviewedVerificationAudit: true,
    existingParticipants: baseParticipants,
    incomingParticipants: baseParticipants,
    incomingEvent: {
      ...temporalBase,
      utcStartTime: "2024-06-15T14:00:00Z",
      verificationStatus: "verified",
      confidenceScore: 1.0,
    },
    seedSourceIds: ["src-seed-1"],
  });
  assert.equal(temporalChanged.occurrenceChanged, true);
  assert.equal(temporalChanged.verificationStatus, "provisional");
  assert.equal(temporalChanged.reconciledLinks.length, 1);
  assert.equal(temporalChanged.reconciledLinks[0].verificationEligible, false);

  const endDateChanged = reconcileCorpusEventSyncState({
    existingEvent: { ...temporalBase, verificationStatus: "verified", confidenceScore: 0.98 },
    existingLinks: [
      { sourceId: "src-seed-1", verificationEligible: true, verificationRejectionReason: null },
    ],
    hasReviewedVerificationAudit: true,
    existingParticipants: baseParticipants,
    incomingParticipants: baseParticipants,
    incomingEvent: { ...temporalBase, endDate: "2024-06-16", verificationStatus: "verified", confidenceScore: 1.0 },
    seedSourceIds: ["src-seed-1"],
  });
  assert.equal(endDateChanged.occurrenceChanged, true);
  assert.equal(endDateChanged.verificationStatus, "provisional");

  const localTimeChanged = reconcileCorpusEventSyncState({
    existingEvent: { ...temporalBase, verificationStatus: "verified", confidenceScore: 0.98 },
    existingLinks: [
      { sourceId: "src-seed-1", verificationEligible: true, verificationRejectionReason: null },
    ],
    hasReviewedVerificationAudit: true,
    existingParticipants: baseParticipants,
    incomingParticipants: baseParticipants,
    incomingEvent: { ...temporalBase, localStartTime: "16:00", verificationStatus: "verified", confidenceScore: 1.0 },
    seedSourceIds: ["src-seed-1"],
  });
  assert.equal(localTimeChanged.occurrenceChanged, true);
  assert.equal(localTimeChanged.verificationStatus, "provisional");

  const participantModeChanged = reconcileCorpusEventSyncState({
    existingEvent: { ...temporalBase, verificationStatus: "verified", confidenceScore: 0.98 },
    existingLinks: [
      { sourceId: "src-seed-1", verificationEligible: true, verificationRejectionReason: null },
    ],
    hasReviewedVerificationAudit: true,
    existingParticipants: baseParticipants,
    incomingParticipants: [
      { personId: "person-a", attendanceMode: "remote-live" },
      { personId: "person-b", attendanceMode: "remote-live" },
    ],
    incomingEvent: { ...temporalBase, verificationStatus: "verified", confidenceScore: 1.0 },
    seedSourceIds: ["src-seed-1"],
  });
  assert.equal(participantModeChanged.occurrenceChanged, true);
  assert.equal(participantModeChanged.verificationStatus, "provisional");
  assert.equal(participantModeChanged.reconciledLinks[0].verificationEligible, false);

  const reorderedUnchanged = reconcileCorpusEventSyncState({
    existingEvent: { ...temporalBase, verificationStatus: "verified", confidenceScore: 0.98 },
    existingLinks: [
      { sourceId: "src-seed-1", verificationEligible: false, verificationRejectionReason: null },
      { sourceId: "src-reviewed-1", verificationEligible: true, verificationRejectionReason: null },
    ],
    hasReviewedVerificationAudit: true,
    existingParticipants: baseParticipants,
    incomingParticipants: [baseParticipants[1], baseParticipants[0]],
    incomingEvent: { ...temporalBase, verificationStatus: "provisional", confidenceScore: 0.7 },
    seedSourceIds: ["src-seed-1"],
  });
  assert.equal(reorderedUnchanged.occurrenceChanged, false);
  assert.equal(reorderedUnchanged.verificationStatus, "verified");
  assert.ok(reorderedUnchanged.reconciledLinks.some((l) => l.sourceId === "src-reviewed-1" && l.verificationEligible));

  // Source-level checks confirming sync-corpus selects temporal bounds and eventPeople
  assert.ok(syncSrc.includes("endDate: schema.events.endDate"));
  assert.ok(syncSrc.includes("temporalPrecision: schema.events.temporalPrecision"));
  assert.ok(syncSrc.includes("utcStartTime: schema.events.utcStartTime"));
  assert.ok(syncSrc.includes("localStartTime: schema.events.localStartTime"));
  assert.ok(syncSrc.includes("from(schema.eventPeople)"));
  assert.ok(syncSrc.includes("existingParticipants: existingEventPeople"));
  assert.ok(syncSrc.includes("incomingParticipants: resolvedIncomingParticipants"));

  // 6. Occurrence change without reviewed audit persists invalidation marker and keeps subsequent identical syncs provisional
  const changedWithoutAudit = reconcileCorpusEventSyncState({
    existingEvent: { ...temporalBase, verificationStatus: "verified", confidenceScore: 0.98 },
    existingLinks: [
      { sourceId: "src-seed-1", verificationEligible: true, verificationRejectionReason: null },
    ],
    hasReviewedVerificationAudit: false,
    existingParticipants: baseParticipants,
    incomingParticipants: baseParticipants,
    incomingEvent: {
      ...temporalBase,
      title: "Geneva Climate Accord Updated Without Audit",
      verificationStatus: "verified",
      confidenceScore: 1.0,
    },
    seedSourceIds: ["src-seed-1"],
  });
  assert.equal(changedWithoutAudit.occurrenceChanged, true);
  assert.equal(changedWithoutAudit.verificationStatus, "provisional");
  assert.equal(changedWithoutAudit.confidenceScore, 0.7);
  assert.equal(changedWithoutAudit.reconciledLinks[0].verificationEligible, false);
  assert.equal(
    changedWithoutAudit.reconciledLinks[0].verificationRejectionReason,
    CORPUS_OCCURRENCE_INVALIDATED_REASON
  );

  // Feed first reconciliation result directly into a second identical sync
  const secondIdenticalSync = reconcileCorpusEventSyncState({
    existingEvent: {
      ...temporalBase,
      title: "Geneva Climate Accord Updated Without Audit",
      verificationStatus: changedWithoutAudit.verificationStatus,
      confidenceScore: changedWithoutAudit.confidenceScore,
    },
    existingLinks: changedWithoutAudit.reconciledLinks.map((l) => ({
      sourceId: l.sourceId,
      verificationEligible: l.verificationEligible,
      verificationRejectionReason: l.verificationRejectionReason,
    })),
    hasReviewedVerificationAudit: false,
    existingParticipants: baseParticipants,
    incomingParticipants: baseParticipants,
    incomingEvent: {
      ...temporalBase,
      title: "Geneva Climate Accord Updated Without Audit",
      verificationStatus: "verified",
      confidenceScore: 1.0,
    },
    seedSourceIds: ["src-seed-1"],
  });
  assert.equal(secondIdenticalSync.occurrenceChanged, false);
  assert.equal(secondIdenticalSync.verificationStatus, "provisional");
  assert.equal(secondIdenticalSync.confidenceScore, 0.7);
  assert.equal(secondIdenticalSync.reconciledLinks[0].verificationEligible, false);
  assert.equal(
    secondIdenticalSync.reconciledLinks[0].verificationRejectionReason,
    CORPUS_OCCURRENCE_INVALIDATED_REASON
  );

  // Adding an unverified seed source while invalidated must still keep the event provisional
  const secondSyncWithExtraSeed = reconcileCorpusEventSyncState({
    existingEvent: {
      ...temporalBase,
      title: "Geneva Climate Accord Updated Without Audit",
      verificationStatus: changedWithoutAudit.verificationStatus,
      confidenceScore: changedWithoutAudit.confidenceScore,
    },
    existingLinks: changedWithoutAudit.reconciledLinks.map((l) => ({
      sourceId: l.sourceId,
      verificationEligible: l.verificationEligible,
      verificationRejectionReason: l.verificationRejectionReason,
    })),
    hasReviewedVerificationAudit: false,
    existingParticipants: baseParticipants,
    incomingParticipants: baseParticipants,
    incomingEvent: {
      ...temporalBase,
      title: "Geneva Climate Accord Updated Without Audit",
      verificationStatus: "verified",
      confidenceScore: 1.0,
    },
    seedSourceIds: ["src-seed-1", "src-seed-2"],
  });
  assert.equal(secondSyncWithExtraSeed.occurrenceChanged, false);
  assert.equal(secondSyncWithExtraSeed.verificationStatus, "provisional");
  assert.equal(secondSyncWithExtraSeed.confidenceScore, 0.7);

  // Empty seedSourceIds must carry forward the invalidation marker so it cannot be dropped
  const changedEmptySeed = reconcileCorpusEventSyncState({
    existingEvent: { ...temporalBase, verificationStatus: "verified", confidenceScore: 0.98 },
    existingLinks: [
      { sourceId: "src-existing-1", verificationEligible: true, verificationRejectionReason: null },
    ],
    hasReviewedVerificationAudit: false,
    existingParticipants: baseParticipants,
    incomingParticipants: baseParticipants,
    incomingEvent: {
      ...temporalBase,
      title: "Geneva Climate Accord Empty Seed Update",
      verificationStatus: "verified",
      confidenceScore: 1.0,
    },
    seedSourceIds: [],
  });
  assert.equal(changedEmptySeed.verificationStatus, "provisional");
  assert.equal(changedEmptySeed.reconciledLinks.length, 1);
  assert.equal(
    changedEmptySeed.reconciledLinks[0].verificationRejectionReason,
    CORPUS_OCCURRENCE_INVALIDATED_REASON
  );

  // Once evidence verifies a source, a subsequent sync promotes/keeps verified
  const afterEvidenceVerified = reconcileCorpusEventSyncState({
    existingEvent: {
      ...temporalBase,
      title: "Geneva Climate Accord Updated Without Audit",
      verificationStatus: "provisional",
      confidenceScore: 0.7,
    },
    existingLinks: [
      { sourceId: "src-seed-1", verificationEligible: true, verificationRejectionReason: null },
    ],
    hasReviewedVerificationAudit: false,
    existingParticipants: baseParticipants,
    incomingParticipants: baseParticipants,
    incomingEvent: {
      ...temporalBase,
      title: "Geneva Climate Accord Updated Without Audit",
      verificationStatus: "verified",
      confidenceScore: 1.0,
    },
    seedSourceIds: ["src-seed-1"],
  });
  assert.equal(afterEvidenceVerified.occurrenceChanged, false);
  assert.equal(afterEvidenceVerified.verificationStatus, "verified");
  assert.equal(afterEvidenceVerified.confidenceScore, 1.0);
});

test("verifyEvent requires title binding and rejects same-day different-occurrence fetches", async () => {
  const { fetchedDocumentCorroboratesCandidate } = await vite.ssrLoadModule("/lib/ingestion/source-verification.ts");
  const { getRelationalStore } = await vite.ssrLoadModule("/lib/db/client.ts");
  const { verifyEvent } = await vite.ssrLoadModule("/lib/evidence-service.ts");
  const store = getRelationalStore();

  const telAvivBody =
    "2024-06-15 Tel Aviv Security Cabinet Briefing. Benjamin Netanyahu convened defense officials in Tel Aviv.";
  const genevaMaritimeBody =
    "2024-06-15 Geneva Maritime Security Press Briefing. Benjamin Netanyahu answered questions on Red Sea shipping in Geneva.";

  const candidate = {
    title: "Geneva Climate Finance Ministerial Address",
    startDate: "2024-06-15",
    venue: "Palais des Nations",
    city: "Geneva",
    participants: [{ name: "Benjamin Netanyahu" }],
  };

  assert.equal(
    fetchedDocumentCorroboratesCandidate(
      {
        sourceId: "src-title-bind-1",
        httpStatus: 200,
        sha256: sha256Hex(telAvivBody),
        rawContent: telAvivBody,
        fetchProvenance: "verified-http-fetch",
      },
      candidate
    ),
    false,
    "Same-day document with matching speaker but different event/city must not corroborate"
  );
  assert.equal(
    fetchedDocumentCorroboratesCandidate(
      {
        sourceId: "src-title-bind-2",
        httpStatus: 200,
        sha256: sha256Hex(genevaMaritimeBody),
        rawContent: genevaMaritimeBody,
        fetchProvenance: "verified-http-fetch",
      },
      candidate
    ),
    false,
    "Same-day, same-city, same-speaker document for a different event must not corroborate"
  );

  // Verify through verifyEvent that neither link can promote the event or become eligible
  const srcId = "src-title-bind-ve";
  const evtId = "evt-title-bind-ve";
  store.sources.push({
    id: srcId,
    title: "Maritime Briefing Transcript",
    publisher: "UN",
    sourceType: "official-transcript",
    tier: "tier-a",
    url: "https://digitallibrary.un.org/record/title-bind-ve",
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
    sourceId: srcId,
    url: "https://digitallibrary.un.org/record/title-bind-ve",
    httpStatus: 200,
    sha256: sha256Hex(genevaMaritimeBody),
    rawContent: genevaMaritimeBody,
    fetchProvenance: "verified-http-fetch",
    fetchedAt: new Date().toISOString(),
  });
  store.events.push({
    id: evtId,
    slug: `${evtId}-slug`,
    parentId: null,
    eventType: "speech-plenary",
    title: "Geneva Climate Finance Ministerial Address",
    summary: "Ministerial address on climate finance",
    description: null,
    startDate: "2024-06-15",
    endDate: null,
    temporalPrecision: "exact-day",
    placeId: "plc-mod-geneva",
    subvenue: null,
    latitude: null,
    longitude: null,
    verificationStatus: "provisional",
    publicationStatus: "published",
    confidenceScore: 0.5,
    sourceIds: [srcId],
    verificationEligibleSourceIds: [],
    participants: [{ personId: "benjamin-netanyahu", name: "Benjamin Netanyahu", role: "principal" }],
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const veRes = await verifyEvent(evtId, "Editor TitleBind");
  assert.equal(veRes.success, false);
  const evtAfter = store.events.find((e) => e.id === evtId);
  assert.equal(evtAfter?.verificationStatus, "provisional");
  assert.equal(evtAfter?.verificationEligibleSourceIds?.includes(srcId), false);
});

test("fetchedDocumentCorroboratesCandidate allows exact-title fallback for short titles with date and speaker", async () => {
  const { fetchedDocumentCorroboratesCandidate } = await vite.ssrLoadModule("/lib/ingestion/source-verification.ts");
  const { getRelationalStore } = await vite.ssrLoadModule("/lib/db/client.ts");
  const { verifyEvent } = await vite.ssrLoadModule("/lib/evidence-service.ts");
  const store = getRelationalStore();

  const shortTitleCandidate = {
    title: "G7 Aid",
    startDate: "2024-06-15",
    city: "Geneva",
    participants: [{ name: "Benjamin Netanyahu" }],
  };

  const exactMatchBody = "2024-06-15 G7 Aid briefing by Benjamin Netanyahu in Geneva.";
  const speakerCityOnlyBody = "2024-06-15 Tel Aviv Security Briefing by Benjamin Netanyahu in Geneva.";
  const missingSpeakerBody = "2024-06-15 G7 Aid briefing in Geneva by another delegation.";

  const mkFetch = (id, rawContent) => ({
    sourceId: id,
    httpStatus: 200,
    sha256: sha256Hex(rawContent),
    rawContent,
    fetchProvenance: "verified-http-fetch",
  });

  assert.equal(
    fetchedDocumentCorroboratesCandidate(mkFetch("src-short-ok", exactMatchBody), shortTitleCandidate),
    true,
    "Short title with exact phrase, matching date, and matching speaker must corroborate"
  );
  assert.equal(
    fetchedDocumentCorroboratesCandidate(mkFetch("src-short-no-title", speakerCityOnlyBody), shortTitleCandidate),
    false,
    "Speaker and city match without the exact short title must stay rejected"
  );
  assert.equal(
    fetchedDocumentCorroboratesCandidate(mkFetch("src-short-no-speaker", missingSpeakerBody), shortTitleCandidate),
    false,
    "Short exact title without matching speaker must stay rejected"
  );
  assert.equal(
    fetchedDocumentCorroboratesCandidate(
      mkFetch("src-short-no-speaker-aligned", missingSpeakerBody),
      shortTitleCandidate,
      missingSpeakerBody
    ),
    false,
    "Aligned excerpt must not bypass speaker corroboration for short titles"
  );
  assert.equal(
    fetchedDocumentCorroboratesCandidate(
      mkFetch("src-short-ok-aligned", exactMatchBody),
      shortTitleCandidate,
      exactMatchBody
    ),
    true,
    "Aligned excerpt with exact short title, date, and speaker must still corroborate"
  );
  const noDateBody = "G7 Aid briefing by Benjamin Netanyahu in Geneva.";
  assert.equal(
    fetchedDocumentCorroboratesCandidate(
      mkFetch("src-short-no-date-aligned", noDateBody),
      shortTitleCandidate,
      noDateBody
    ),
    false,
    "Aligned excerpt must not bypass exact date check for short titles"
  );

  // Verify through verifyEvent
  const addShortFixture = (suffix, rawContent) => {
    const srcId = `src-short-ve-${suffix}`;
    const evtId = `evt-short-ve-${suffix}`;
    store.sources.push({
      id: srcId,
      title: `Short Title Source ${suffix}`,
      publisher: "UN",
      sourceType: "official-transcript",
      tier: "tier-a",
      url: `https://digitallibrary.un.org/record/${srcId}`,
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
      sourceId: srcId,
      url: `https://digitallibrary.un.org/record/${srcId}`,
      httpStatus: 200,
      sha256: sha256Hex(rawContent),
      rawContent,
      fetchProvenance: "verified-http-fetch",
      fetchedAt: new Date().toISOString(),
    });
    store.events.push({
      id: evtId,
      slug: `${evtId}-slug`,
      parentId: null,
      eventType: "speech-plenary",
      title: "G7 Aid",
      summary: "Short-title briefing",
      description: null,
      startDate: "2024-06-15",
      endDate: null,
      temporalPrecision: "exact-day",
      placeId: "plc-mod-geneva",
      subvenue: null,
      latitude: null,
      longitude: null,
      verificationStatus: "provisional",
      publicationStatus: "published",
      confidenceScore: 0.5,
      sourceIds: [srcId],
      verificationEligibleSourceIds: [],
      participants: [{ personId: "benjamin-netanyahu", name: "Benjamin Netanyahu", role: "principal" }],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return evtId;
  };

  const goodEvtId = addShortFixture("ok", exactMatchBody);
  const badEvtId = addShortFixture("bad", speakerCityOnlyBody);

  const okRes = await verifyEvent(goodEvtId, "Editor ShortTitle");
  assert.equal(okRes.success, true);
  assert.equal(store.events.find((e) => e.id === goodEvtId)?.verificationStatus, "verified");

  const badRes = await verifyEvent(badEvtId, "Editor ShortTitle");
  assert.equal(badRes.success, false);
  assert.equal(store.events.find((e) => e.id === badEvtId)?.verificationStatus, "provisional");
});
