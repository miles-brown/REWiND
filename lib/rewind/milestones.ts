import { getDb, getRelationalStore } from "@/lib/db/client";
import { createClient } from "@/lib/supabase/server";
import * as schema from "@/db/schema";
import { and, eq, or } from "drizzle-orm";
import { milestonesSeed } from "@/data/seeds/milestones-seed";

export interface PersonMilestoneRecord {
  id: string;
  personId: string;
  title: string;
  category: "achievement" | "record" | "statistic" | "honor" | "landmark-fact";
  date: string;
  year: number;
  description: string | null;
  metricOrStat: string | null;
  sourceId: string | null;
  awardIds?: string[];
}

const VALID_MILESTONE_CATEGORIES: Set<PersonMilestoneRecord["category"]> = new Set([
  "achievement",
  "record",
  "statistic",
  "honor",
  "landmark-fact",
]);

const VALID_PERSON_REF_RE = /^[a-zA-Z0-9_-]+$/;

export function parseMilestoneCategory(cat: string | null | undefined): PersonMilestoneRecord["category"] {
  if (cat && VALID_MILESTONE_CATEGORIES.has(cat as PersonMilestoneRecord["category"])) {
    return cat as PersonMilestoneRecord["category"];
  }
  return "achievement";
}

function buildSeedAwardIdsByKey(): Map<string, string[]> {
  const seedAwardIdsByKey = new Map<string, string[]>();
  for (const sm of milestonesSeed || []) {
    if (sm.awardIds && sm.awardIds.length > 0) {
      seedAwardIdsByKey.set(`${sm.personId}::${sm.title.trim().toLowerCase()}::${sm.year}`, sm.awardIds);
    }
  }
  return seedAwardIdsByKey;
}

export async function getPersonMilestones(
  personSlugOrId: string,
  supabaseClient?: unknown
): Promise<PersonMilestoneRecord[]> {
  const safeRef = (personSlugOrId || "").trim();
  if (!safeRef || !VALID_PERSON_REF_RE.test(safeRef)) return [];

  const seedAwardIdsByKey = buildSeedAwardIdsByKey();
  const mapRows = (
    person: { id: string; slug: string },
    rows: Array<{
      id: string | number;
      personId: string;
      title: string;
      category: string | null;
      date: string;
      year: number;
      description: string | null;
      metricOrStat: string | null;
      sourceId: string | null;
    }>
  ): PersonMilestoneRecord[] =>
    rows
      .map((m) => {
        const seedAwardIds =
          seedAwardIdsByKey.get(`${person.id}::${m.title.trim().toLowerCase()}::${m.year}`) ||
          seedAwardIdsByKey.get(`${person.slug}::${m.title.trim().toLowerCase()}::${m.year}`);
        return {
          id: String(m.id),
          personId: m.personId,
          title: m.title,
          category: parseMilestoneCategory(m.category),
          date: m.date,
          year: m.year,
          description: m.description,
          metricOrStat: m.metricOrStat,
          sourceId: m.sourceId,
          ...(seedAwardIds ? { awardIds: seedAwardIds } : {}),
        };
      })
      .sort((a, b) => a.date.localeCompare(b.date));

  const db = getDb();
  if (db) {
    try {
      const matchedPeople = await db
        .select({
          id: schema.people.id,
          slug: schema.people.slug,
          publicationStatus: schema.people.publicationStatus,
        })
        .from(schema.people)
        .where(
          and(
            eq(schema.people.publicationStatus, "published"),
            or(eq(schema.people.slug, safeRef), eq(schema.people.id, safeRef))
          )
        )
        .limit(1);

      const person = matchedPeople[0];
      if (!person) return [];

      const rows = await db
        .select({
          id: schema.personMilestones.id,
          personId: schema.personMilestones.personId,
          title: schema.personMilestones.title,
          category: schema.personMilestones.category,
          date: schema.personMilestones.date,
          year: schema.personMilestones.year,
          description: schema.personMilestones.description,
          metricOrStat: schema.personMilestones.metricOrStat,
          sourceId: schema.personMilestones.sourceId,
        })
        .from(schema.personMilestones)
        .where(
          and(
            eq(schema.personMilestones.recordStatus, "active"),
            or(eq(schema.personMilestones.personId, person.id), eq(schema.personMilestones.personId, person.slug))
          )
        );

      return mapRows(person, rows);
    } catch {
      if (process.env.NODE_ENV === "production") {
        return [];
      }
    }
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supabase = (supabaseClient !== undefined ? supabaseClient : await createClient()) as any;
    if (supabase) {
      const { data: p } = await supabase
        .from("people")
        .select("id, slug, publication_status")
        .eq("publication_status", "published")
        .or(`slug.eq.${safeRef},id.eq.${safeRef}`)
        .maybeSingle();

      if (!p) return [];

      let msQuery = supabase
        .from("person_milestones")
        .select("id, person_id, title, category, date, year, description, metric_or_stat, source_id, record_status")
        .or(`person_id.eq.${p.id},person_id.eq.${p.slug}`);
      if (typeof msQuery.eq === "function") {
        msQuery = msQuery.eq("record_status", "active");
      }
      const { data: msRows } = await msQuery.order("date", { ascending: true });

      const activeRows = ((msRows || []) as Array<Record<string, unknown>>)
        .filter((r) => (r.record_status == null ? true : r.record_status === "active"))
        .map((r) => ({
          id: String(r.id ?? ""),
          personId: String(r.person_id ?? ""),
          title: String(r.title ?? ""),
          category: r.category ? String(r.category) : null,
          date: String(r.date ?? ""),
          year: Number(r.year ?? 0),
          description: r.description ? String(r.description) : null,
          metricOrStat: r.metric_or_stat ? String(r.metric_or_stat) : null,
          sourceId: r.source_id ? String(r.source_id) : null,
        }));

      return mapRows({ id: String(p.id), slug: String(p.slug) }, activeRows);
    }
  } catch {
    if (process.env.NODE_ENV === "production") {
      return [];
    }
  }

  if (process.env.NODE_ENV === "production") {
    return [];
  }

  const store = getRelationalStore();
  const person = store.people.find(
    (p) => (p.slug === safeRef || p.id === safeRef) && p.publicationStatus === "published"
  );
  if (!person) return [];

  const milestones = store.personMilestones.filter(
    (m) =>
      (m.personId === person.id || m.personId === person.slug) &&
      (m.recordStatus == null || m.recordStatus === "active")
  );
  return mapRows(person, milestones);
}
