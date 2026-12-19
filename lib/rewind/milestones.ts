import { getRelationalStore } from "@/lib/db/client";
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

export function parseMilestoneCategory(cat: string | null | undefined): PersonMilestoneRecord["category"] {
  if (cat && VALID_MILESTONE_CATEGORIES.has(cat as PersonMilestoneRecord["category"])) {
    return cat as PersonMilestoneRecord["category"];
  }
  return "achievement";
}

export async function getPersonMilestones(personSlugOrId: string): Promise<PersonMilestoneRecord[]> {
  const store = getRelationalStore();
  const person = store.people.find((p) => p.slug === personSlugOrId || p.id === personSlugOrId);
  if (!person) return [];

  const milestones = store.personMilestones.filter((m) => m.personId === person.id || m.personId === person.slug);
  const seedAwardIdsByKey = new Map<string, string[]>();
  for (const sm of milestonesSeed || []) {
    if (sm.awardIds && sm.awardIds.length > 0) {
      seedAwardIdsByKey.set(`${sm.personId}::${sm.title.trim().toLowerCase()}::${sm.year}`, sm.awardIds);
    }
  }
  return milestones.map((m) => {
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
  }).sort((a, b) => a.date.localeCompare(b.date));
}

