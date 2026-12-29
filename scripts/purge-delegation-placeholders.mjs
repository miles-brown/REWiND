import crypto from "node:crypto";
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env.local");
  } catch {}
  try {
    process.loadEnvFile();
  } catch {}
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false },
});

function isEligibleDelegationPlaceholder(p) {
  if (!p) return false;
  const name = (p.canonical_name || "").trim().toLowerCase();
  const slug = (p.slug || "").trim().toLowerCase();
  const isSyntheticName =
    name.endsWith("delegation") ||
    name.includes("delegation (") ||
    name.startsWith("delegation of") ||
    slug.endsWith("-delegation");
  const hasExplicitDelegationClassification =
    p.classification === "delegation" || p.classification === "entity";
  const trimmedRole = typeof p.primary_role === "string" ? p.primary_role.trim() : p.primary_role;
  const hasExplicitDelegationRole =
    trimmedRole === "Delegation" || trimmedRole === "Official Delegation";
  const hasPlaceholderPrimaryRole =
    trimmedRole === null ||
    trimmedRole === undefined ||
    trimmedRole === "" ||
    hasExplicitDelegationRole ||
    trimmedRole === "Event Participant";
  const hasNonPersonMetadata =
    (hasExplicitDelegationClassification && hasPlaceholderPrimaryRole) ||
    ((p.classification === null || p.classification === undefined) && hasExplicitDelegationRole);
  const lacksBiographicalIdentifiers =
    (p.birth_date === null || p.birth_date === undefined) &&
    (p.wikidata_id === null || p.wikidata_id === undefined);
  return isSyntheticName && hasNonPersonMetadata && lacksBiographicalIdentifiers;
}

function computePlaceholderRevisionDigest(p) {
  return crypto
    .createHash("sha256")
    .update(
      JSON.stringify([
        p.id ?? null,
        p.canonical_name ?? null,
        p.slug ?? null,
        p.classification ?? null,
        p.primary_role ?? null,
        p.summary ?? null,
        p.updated_at ?? null,
      ])
    )
    .digest("hex")
    .slice(0, 12);
}

function parseConfirmedPlaceholderIds(argv) {
  const confirmed = new Map();
  let exportFile = null;
  const allowUnversioned = argv.includes("--allow-unversioned-confirm");

  const registerToken = (token) => {
    const trimmed = token.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const atIdx = trimmed.lastIndexOf("@");
    if (atIdx > 0 && /^[0-9a-f]{12}$/i.test(trimmed.slice(atIdx + 1))) {
      confirmed.set(trimmed.slice(0, atIdx), trimmed.slice(atIdx + 1).toLowerCase());
    } else {
      confirmed.set(trimmed, null);
    }
  };

  for (const arg of argv) {
    if (arg.startsWith("--confirm-ids=")) {
      const raw = arg.slice("--confirm-ids=".length);
      for (const id of raw.split(",")) {
        registerToken(id);
      }
    } else if (arg.startsWith("--confirm-file=")) {
      const filePath = arg.slice("--confirm-file=".length).trim();
      if (filePath) {
        const contents = fs.readFileSync(filePath, "utf8");
        for (const line of contents.split(/[\r\n,]+/)) {
          registerToken(line);
        }
      }
    } else if (arg.startsWith("--export-confirm-file=")) {
      exportFile = arg.slice("--export-confirm-file=".length).trim() || null;
    }
  }
  return { confirmed, exportFile, allowUnversioned };
}

async function run() {
  const { confirmed: confirmedIds, exportFile, allowUnversioned } = parseConfirmedPlaceholderIds(process.argv.slice(2));
  console.log("Querying placeholder people via Supabase REST API...");
  const rawPeople = [];
  let from = 0;
  const pageSize = 1000;

  while (true) {
    const { data, error: pErr } = await supabase
      .from("people")
      .select("id, canonical_name, slug, classification, primary_role, summary, updated_at, birth_date, wikidata_id")
      .ilike("canonical_name", "%Delegation%")
      .order("id")
      .range(from, from + pageSize - 1);

    if (pErr) {
      console.error("Failed to query people:", pErr);
      process.exit(1);
    }

    if (!data || data.length === 0) break;
    rawPeople.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  // Restrict to verified synthetic delegation placeholders with non-person metadata
  const people = rawPeople.filter(isEligibleDelegationPlaceholder);

  console.log(`Found ${people.length} verified placeholder records.`);
  if (people.length === 0) {
    console.log("No placeholder records found requiring audited correction.");
    return;
  }

  console.log("Verified placeholders identified for audited archival correction:");
  people.slice(0, 10).forEach((p) =>
    console.log(`  - [${p.id}@${computePlaceholderRevisionDigest(p)}] ${p.canonical_name} (${p.slug})`)
  );
  if (people.length > 10) {
    console.log(`  ... and ${people.length - 10} more.`);
  }
  if (exportFile) {
    const lines = people.map((p) => `${p.id}@${computePlaceholderRevisionDigest(p)}`);
    fs.writeFileSync(exportFile, `${lines.join("\n")}\n`, "utf8");
    console.log(`Wrote ${lines.length} revision-bound confirmation tokens to ${exportFile}.`);
  }

  // In accordance with AGENTS.md Section 5.6 Permanent Addition & Non-Deletion Rule:
  // "Once an entity has been added to the REWiND Evidence Atlas, it must NEVER be deleted.
  // Data is strictly additive and progressive. Records must only be improved, extended,
  // enriched, modified, or merged under strict audited conditions. Erroneous / Disputed Data:
  // Correct factual details in place or mark status as 'disputed' / 'limited', maintaining
  // archival provenance audit logs rather than removing records."
  //
  // Evidence Preservation Protocol:
  // 1. Attached quotes are PRESERVED (speaker_id retained).
  // 2. Attached claims are PRESERVED (subject_id and attribution retained).
  // 3. Historical event participation in event_people is PRESERVED intact.
  // 4. Person records are NOT hard-deleted; they are updated in place with archival status:
  //    - classification: "delegation"
  //    - primary_role: "Official Delegation"
  //    - notability_basis: "diplomatic-delegation-composite"
  //    - publication_status: "archived"
  //    - summary: updated with archival provenance audit log
  //    - updated_at: current timestamp

  console.log("Auditing attached evidence across quotes, claims, and event participations...");
  let attachedQuotesCount = 0;
  const distinctClaimIds = new Set();
  let attachedEventsCount = 0;

  async function collectClaimIds(buildQuery, label) {
    let fromIdx = 0;
    const batch = 1000;
    while (true) {
      const { data: rows, error } = await buildQuery().order("id", { ascending: true }).range(fromIdx, fromIdx + batch - 1);
      if (error || !Array.isArray(rows)) {
        console.error(`Failed to count attached claims (${label}):`, error?.message || "Invalid response");
        process.exit(1);
      }
      for (const r of rows) {
        if (r && r.id != null) {
          distinctClaimIds.add(String(r.id));
        }
      }
      if (rows.length < batch) break;
      fromIdx += rows.length;
    }
  }

  for (let i = 0; i < people.length; i += 50) {
    const peopleChunk = people.slice(i, i + 50);
    const chunkIds = peopleChunk.map((p) => p.id).filter(Boolean);
    const chunkIdsAndSlugs = Array.from(
      new Set(peopleChunk.flatMap((p) => [p.id, p.slug]).filter(Boolean))
    );

    const [qRes, epRes] = await Promise.all([
      supabase.from("quotes").select("id", { count: "exact", head: true }).in("speaker_id", chunkIds),
      supabase.from("event_people").select("id", { count: "exact", head: true }).in("person_id", chunkIds),
      collectClaimIds(
        () => supabase.from("claims").select("id").in("subject_id", chunkIds),
        "subject_id"
      ),
      collectClaimIds(
        () =>
          supabase
            .from("claims")
            .select("id")
            .eq("subject_entity_type", "person")
            .in("subject_entity_id", chunkIdsAndSlugs),
        "subject_entity_id"
      ),
      collectClaimIds(
        () => supabase.from("claims").select("id").in("attribution_speaker_id", chunkIds),
        "attribution_speaker_id"
      ),
    ]);

    if (qRes.error || typeof qRes.count !== "number") {
      console.error("Failed to count attached quotes:", qRes.error?.message || "Non-numeric count");
      process.exit(1);
    }
    if (epRes.error || typeof epRes.count !== "number") {
      console.error("Failed to count attached event participations:", epRes.error?.message || "Non-numeric count");
      process.exit(1);
    }

    attachedQuotesCount += qRes.count;
    attachedEventsCount += epRes.count;
  }

  const attachedClaimsCount = distinctClaimIds.size;

  console.log(
    `Audited evidence to preserve intact: ${attachedQuotesCount} quotes, ${attachedClaimsCount} claims, ${attachedEventsCount} event participations.`
  );

  if (confirmedIds.size === 0) {
    console.log(
      "Dry-run audit complete: no records were archived. Re-run with --confirm-ids=<id@revision,...> or --confirm-file=<path> (or export tokens with --export-confirm-file=<path>) after per-record editorial review to archive confirmed synthetic placeholders."
    );
    return;
  }

  const confirmedPeople = [];
  for (const p of people) {
    if (!confirmedIds.has(p.id)) continue;
    const expectedDigest = confirmedIds.get(p.id);
    const actualDigest = computePlaceholderRevisionDigest(p);
    if (expectedDigest === null && !allowUnversioned) {
      console.warn(
        `Skipping archival for person [${p.id}]: confirmation token lacks inspected @revision digest (expected ${p.id}@${actualDigest}). Re-run dry-run and pass --confirm-ids=${p.id}@${actualDigest}.`
      );
      continue;
    }
    if (expectedDigest !== null && expectedDigest !== actualDigest) {
      console.warn(
        `Skipping archival for person [${p.id}]: dossier revision changed since inspection (confirmed @${expectedDigest}, current @${actualDigest}). Re-inspect before archiving.`
      );
      continue;
    }
    confirmedPeople.push(p);
  }
  const confirmedPersonIds = confirmedPeople.map((p) => p.id);
  if (confirmedPeople.length === 0) {
    console.log("No eligible placeholder records matched the explicitly confirmed revision-bound IDs; zero records modified.");
    return;
  }

  console.log(
    `Applying audited archival updates to ${confirmedPeople.length} editorially confirmed placeholder records (skipping ${people.length - confirmedPeople.length} unconfirmed candidates)...`
  );
  let totalUpdatedPeople = 0;
  const archivedPersonIds = new Set();
  const skippedCorrectedIds = new Set();

  for (let i = 0; i < confirmedPeople.length; i += 50) {
    const chunk = confirmedPeople.slice(i, i + 50);
    for (const p of chunk) {
      let currentRecord = p;
      let currentSummary = p.summary;
      let currentPrimaryRole = p.primary_role;
      let currentUpdatedAt = p.updated_at;
      let updateSucceeded = false;

      for (let attempt = 0; attempt < 3; attempt++) {
        if (!isEligibleDelegationPlaceholder(currentRecord)) {
          console.info(`Skipping archival for person [${p.id}]: record was concurrently updated to a non-placeholder dossier.`);
          skippedCorrectedIds.add(p.id);
          updateSucceeded = true;
          break;
        }

        const existingSummary = (currentSummary || "").trim();
        const auditNote =
          "[Archival Provenance Audit]: Preserved in place per AGENTS.md Permanent Addition & Non-Deletion Rule. Reclassified as composite diplomatic delegation record; historical event participation, claims, and quotes retained.";
        const updatedSummary = existingSummary.includes("Archival Provenance Audit")
          ? existingSummary
          : existingSummary
            ? `${existingSummary}\n\n${auditNote}`
            : auditNote;

        // Atomically evaluate expected summary, role, revision token, and placeholder eligibility via body-based RPC
        const { data: updateSuccess, error: rpcErr } = await supabase.rpc(
          "archive_delegation_placeholder",
          {
            p_id: p.id,
            p_expected_primary_role: currentPrimaryRole ?? null,
            p_expected_summary: currentSummary ?? null,
            p_expected_updated_at: currentUpdatedAt ?? null,
            p_classification: "delegation",
            p_primary_role: currentPrimaryRole || "Official Delegation",
            p_notability_basis: "diplomatic-delegation-composite",
            p_publication_status: "archived",
            p_summary: updatedSummary,
            p_updated_at: new Date().toISOString(),
          }
        );

        if (rpcErr) {
          // The audited RPC is mandatory: a direct people UPDATE would skip the audit_log entry of prior values
          if (rpcErr.code === "PGRST202" || rpcErr.message?.includes("function") || rpcErr.message?.includes("not found")) {
            console.error(
              `Audited RPC public.archive_delegation_placeholder is unavailable (${rpcErr.message}). Apply migration 20260904120000 and retry; refusing unaudited direct archival of [${p.id}].`
            );
            process.exit(1);
          }
          console.error(`Failed to execute archival RPC for placeholder person [${p.id}]:`, rpcErr.message);
          process.exit(1);
        } else if (updateSuccess) {
          updateSucceeded = true;
          archivedPersonIds.add(p.id);
          totalUpdatedPeople++;
          break;
        }

        // Conflict: record state or eligibility changed concurrently. Re-read full record and re-check eligibility.
        console.warn(`Concurrent modification conflict on person [${p.id}], re-evaluating eligibility...`);
        const { data: freshRecord, error: fErr } = await supabase
          .from("people")
          .select("id, canonical_name, slug, classification, primary_role, summary, updated_at, birth_date, wikidata_id")
          .eq("id", p.id)
          .maybeSingle();

        if (fErr || !freshRecord) {
          console.error(`Failed to re-read person [${p.id}] on conflict:`, fErr?.message || "Record not found");
          process.exit(1);
        }
        if (!isEligibleDelegationPlaceholder(freshRecord)) {
          console.info(`Skipping archival for person [${p.id}]: concurrent update converted it into a non-placeholder record.`);
          skippedCorrectedIds.add(p.id);
          updateSucceeded = true;
          break;
        }
        const substantiveDossierChanged =
          (freshRecord.canonical_name ?? null) !== (currentRecord.canonical_name ?? null) ||
          (freshRecord.slug ?? null) !== (currentRecord.slug ?? null) ||
          (freshRecord.classification ?? null) !== (currentRecord.classification ?? null) ||
          (freshRecord.primary_role ?? null) !== (currentPrimaryRole ?? null) ||
          (freshRecord.summary ?? null) !== (currentSummary ?? null);
        if (substantiveDossierChanged) {
          console.warn(
            `Skipping archival for person [${p.id}]: substantive dossier fields changed since operator review; re-run inspection to review the updated revision.`
          );
          skippedCorrectedIds.add(p.id);
          updateSucceeded = true;
          break;
        }
        currentRecord = freshRecord;
        currentSummary = freshRecord.summary;
        currentPrimaryRole = freshRecord.primary_role;
        currentUpdatedAt = freshRecord.updated_at;
      }

      if (!updateSucceeded) {
        console.error(`Archival update failed for person [${p.id}]: could not resolve concurrent conflict.`);
        process.exit(1);
      }
    }
  }

  console.log(`Successfully updated and archived ${totalUpdatedPeople} delegation placeholder records (skipped ${skippedCorrectedIds.size} concurrently corrected records).`);

  // Verification: Ensure zero deletions occurred and all still-eligible confirmed placeholder records have publication_status = 'archived'
  for (let i = 0; i < confirmedPersonIds.length; i += 50) {
    const chunk = confirmedPersonIds.slice(i, i + 50);
    const { data: verified, error: vErr } = await supabase
      .from("people")
      .select("id, canonical_name, slug, publication_status, classification, primary_role, birth_date, wikidata_id")
      .in("id", chunk);

    if (vErr) {
      console.error("Verification query failed:", vErr.message);
      process.exit(1);
    }

    const verifiedIds = new Set((verified || []).map((r) => r.id));
    const missingIds = chunk.filter((id) => !verifiedIds.has(id));
    if (missingIds.length > 0) {
      console.error(`Verification rejected: ${missingIds.length} expected records were missing from database.`);
      process.exit(1);
    }

    const unarchived = (verified || []).filter(
      (r) => archivedPersonIds.has(r.id) && (r.publication_status !== "archived" || !isEligibleDelegationPlaceholder(r))
    );
    if (unarchived.length > 0) {
      console.error(`Verification rejected: ${unarchived.length} records were not correctly archived.`);
      process.exit(1);
    }
  }

  console.log("Verification passed: 100% of eligible delegation records safely archived with all evidence preserved.");
}

run().catch((err) => {
  console.error("Audit and archive error:", err);
  process.exit(1);
});
