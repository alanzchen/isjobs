import type { UniversityAliasRecord, UniversityRecord } from "@/lib/db/types";

export type UniversityOption = Pick<
  UniversityRecord,
  "id" | "name" | "city" | "stateProvince" | "country" | "region"
> & {
  matchedAlias?: string;
};

export function searchUniversityOptions({
  universities,
  aliases,
  query,
  limit = 8,
}: {
  universities: UniversityRecord[];
  aliases: UniversityAliasRecord[];
  query: string;
  limit?: number;
}): UniversityOption[] {
  const normalizedQuery = normalizeUniversitySearchText(query);
  if (!normalizedQuery) {
    return universities
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, limit)
      .map((university) => toOption(university));
  }

  const matches = new Map<string, UniversityOption & { score: number }>();
  for (const university of universities) {
    const searchable = [
      university.name,
      university.city,
      university.stateProvince,
      university.country,
      university.region,
    ];
    const score = bestScore(searchable, normalizedQuery);
    if (score > 0) {
      matches.set(university.id, { ...toOption(university), score });
    }
  }

  for (const alias of aliases) {
    const university = universities.find((candidate) => candidate.id === alias.universityId);
    if (!university) {
      continue;
    }
    const score = bestScore([alias.alias], normalizedQuery);
    if (score === 0) {
      continue;
    }
    const existing = matches.get(university.id);
    if (!existing || score > existing.score) {
      matches.set(university.id, {
        ...toOption(university, alias.alias),
        score,
      });
    }
  }

  return [...matches.values()]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((match) => ({
      id: match.id,
      name: match.name,
      city: match.city,
      stateProvince: match.stateProvince,
      country: match.country,
      region: match.region,
      matchedAlias: match.matchedAlias,
    }));
}

export function slugifyUniversityName(name: string): string {
  return normalizeUniversitySearchText(name).replaceAll(" ", "-");
}

export function sameUniversityText(a: string, b: string): boolean {
  return normalizeUniversitySearchText(a) === normalizeUniversitySearchText(b);
}

function toOption(university: UniversityRecord, matchedAlias?: string): UniversityOption {
  return {
    id: university.id,
    name: university.name,
    city: university.city,
    stateProvince: university.stateProvince,
    country: university.country,
    region: university.region,
    matchedAlias,
  };
}

function bestScore(values: string[], normalizedQuery: string): number {
  return values.reduce((score, value) => {
    const normalized = normalizeUniversitySearchText(value);
    if (!normalized) {
      return score;
    }
    if (normalized === normalizedQuery) {
      return Math.max(score, 100);
    }
    if (normalized.startsWith(normalizedQuery)) {
      return Math.max(score, 75);
    }
    if (normalized.includes(normalizedQuery)) {
      return Math.max(score, 50);
    }
    return score;
  }, 0);
}

export function normalizeUniversitySearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}
