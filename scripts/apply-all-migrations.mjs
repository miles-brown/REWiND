import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const SUPABASE_PROD_ROOT_CA = `-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----`;

export const migrationFiles = [
  "20240904000000_supabase_architecture_cutover.sql",
  "20260904010000_temporal_evidence_people_standards.sql",
  "20260904020000_standards_remediation_and_rls.sql",
  "20260904030000_quote_and_claim_rls_hardening.sql",
  "20260904040000_schema_perfection_and_travel_corridors.sql",
  "20260904050000_add_subvenue_to_events.sql",
  "20260904060000_deduplicate_aliases_and_harden_rls.sql",
  "20260904065000_remote_attendance_and_places_fix.sql",
  "20260904070000_mobile_venues_and_vessel_architecture.sql",
  "20260904080000_add_claim_contestation_columns.sql",
  "20260904090000_validate_remote_and_vessel_constraints.sql",
  "20260904100000_fix_remote_coords_visibility_null_default.sql",
  "20260904110000_validate_remote_coords_visibility_check.sql",
  "20260904120000_archive_delegation_placeholder_rpc.sql",
  "20260904130000_source_fetch_provenance.sql",
  "20260904140000_source_fetch_requested_url.sql",
  "20260904150000_event_sources_verification_eligible.sql",
  "20260904160000_supersede_peres_2014_milestone.sql",
  "20260904170000_person_roles_natural_identity.sql",
  "20260904180000_reconcile_live_schema_rls_and_indexes.sql",
  "20260904190000_stabilize_rpc_whitespace_and_event_source_conflict.sql",
  "20260904200000_reconcile_bio_tables_and_verification_cleanup.sql",
];

export const legacyVersionAliases = new Map([
  ["20260904065000", "20260904060000_remote_attendance_and_places_fix"],
]);

const NORMALIZED_APPLIED_SETS = new WeakSet();

/**
 * Normalizes recorded migration entries (version strings, version_name strings,
 * or { version, name } rows from supabase_migrations.schema_migrations) into a Set
 * of canonical version and legacy-alias identifiers, keeping legacy records on
 * shared timestamps distinct from current migrations at that timestamp.
 */
export function normalizeAppliedVersions(appliedInput, aliases = legacyVersionAliases) {
  if (appliedInput instanceof Set && aliases === legacyVersionAliases && NORMALIZED_APPLIED_SETS.has(appliedInput)) {
    return appliedInput;
  }
  const legacyAliasSet = new Set(aliases.values());
  const normalized = new Set();

  for (const entry of appliedInput ?? []) {
    if (entry && typeof entry === "object") {
      const entryVersion = String(entry.version ?? "");
      const entryName = entry.name != null && String(entry.name) !== "" ? String(entry.name) : null;
      const composite = entryName ? `${entryVersion}_${entryName}` : entryVersion;
      if (composite) {
        normalized.add(composite);
      }
      if (entryVersion && !legacyAliasSet.has(composite)) {
        normalized.add(entryVersion);
      }
      continue;
    }

    const raw = String(entry);
    normalized.add(raw);
    const match = raw.match(/^(\d+)_(.+)$/);
    if (match && !legacyAliasSet.has(raw)) {
      normalized.add(match[1]);
    }
  }

  if (aliases === legacyVersionAliases) {
    NORMALIZED_APPLIED_SETS.add(normalized);
  }
  return normalized;
}

/**
 * Determines whether a migration version should be skipped based on recorded versions,
 * legacy version aliases, and CLI targeting flags (--force, --force-all, --version=...).
 */
export function shouldSkipMigration(
  version,
  appliedInput,
  argv = process.argv,
  aliases = legacyVersionAliases
) {
  const appliedVersions = normalizeAppliedVersions(appliedInput, aliases);
  const legacyVersion = aliases.get(version);
  const targetVersions = argv
    .filter((arg) => arg.startsWith("--version="))
    .map((arg) => arg.split("=")[1]);
  const forceAll = argv.includes("--force-all");
  const isTargeted =
    targetVersions.length > 0 &&
    (targetVersions.includes(version) || (legacyVersion != null && targetVersions.includes(legacyVersion)));
  const forceRun = forceAll || (argv.includes("--force") && (targetVersions.length === 0 ? false : isTargeted));
  return (appliedVersions.has(version) || (legacyVersion != null && appliedVersions.has(legacyVersion))) && !forceRun;
}

/**
 * Applies listed migrations and records each version in the same transaction.
 * Skips recorded versions unless rerun with --force-all or with --force and a
 * matching --version= target (while a bare --force does not rerun them), exits
 * on migration failure, then reports public tables and RLS policies and closes
 * the client on success.
 */
async function applyMigrations(client) {
  console.log("Connecting to Supabase PostgreSQL database...");
  const [{ version }] = await client`SELECT version()`;
  console.log("Connected to:", version);

  // Ensure supabase_migrations schema/table exists to track applied migrations
  await client`CREATE SCHEMA IF NOT EXISTS supabase_migrations;`;
  await client`
    CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
      version text PRIMARY KEY,
      statements text[],
      name text
    );
  `;

  // Fetch already applied migrations to ensure idempotency
  const appliedMigrationRows = await client`
    SELECT version, name FROM supabase_migrations.schema_migrations;
  `.catch((err) => {
    console.warn("Could not read migration names; falling back to version-only query:", err.message);
    return client`SELECT version FROM supabase_migrations.schema_migrations;`;
  });
  const appliedVersions = normalizeAppliedVersions(appliedMigrationRows, legacyVersionAliases);
  console.log(`Found ${appliedMigrationRows.length} already applied migrations in supabase_migrations.schema_migrations.`);

  for (const filename of migrationFiles) {
    const filePath = path.join("supabase/migrations", filename);
    const version = filename.split("_")[0];
    const name = filename.replace(/\.sql$/, "").slice(version.length + 1);

    if (shouldSkipMigration(version, appliedVersions, process.argv, legacyVersionAliases)) {
      console.log(`\n========================================`);
      console.log(`Skipping already applied migration: ${filename} (version: ${version})`);
      console.log(`========================================`);
      continue;
    }

    console.log(`\n========================================`);
    console.log(`Applying migration: ${filename} (version: ${version})`);
    console.log(`========================================`);

    const sqlContent = fs.readFileSync(filePath, "utf-8");

    try {
      await client.begin(async (sql) => {
        await sql.unsafe(sqlContent);
        await sql`
          INSERT INTO supabase_migrations.schema_migrations (version, name)
          VALUES (${version}, ${name})
          ON CONFLICT (version) DO UPDATE SET name = ${name};
        `;
      });
      console.log(` Migration ${filename} applied successfully!`);
    } catch (err) {
      console.error(` Error applying migration ${filename}:`, err);
      process.exit(1);
    }
  }

  // Verify all tables and RLS status
  console.log("\n--- Verification of Database Tables ---");
  const tables = await client`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    ORDER BY table_name;
  `;
  console.log(`Found ${tables.length} tables in public schema:`);
  console.log(tables.map((t) => t.table_name).join(", "));

  // Verify RLS policies
  console.log("\n--- Verification of RLS Policies ---");
  const policies = await client`
    SELECT tablename, policyname, qual
    FROM pg_policies
    WHERE schemaname = 'public'
    ORDER BY tablename, policyname;
  `;
  console.log(`Found ${policies.length} RLS policies:`);
  for (const p of policies) {
    console.log(`- ${p.tablename}: "${p.policyname}"`);
  }

  await client.end();
  console.log("\n All migrations applied and verified successfully!");
}

const isMainModule =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  if (typeof process.loadEnvFile === "function") {
    try {
      process.loadEnvFile(".env.local");
    } catch {}
    try {
      process.loadEnvFile();
    } catch {}
  }

  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;

  if (!connectionString) {
    console.error("DATABASE_URL not set in environment or .env.local");
    process.exit(1);
  }

  let isLocal = false;
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    isLocal = host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    isLocal = false;
  }

  const client = postgres(connectionString, {
    max: 1,
    ssl: isLocal
      ? false
      : {
          ca: process.env.DATABASE_SSL_CA || process.env.SUPABASE_SSL_CA || SUPABASE_PROD_ROOT_CA,
          rejectUnauthorized: true,
        },
  });

  applyMigrations(client).catch((err) => {
    console.error("Migration execution failed:", err);
    process.exit(1);
  });
}
