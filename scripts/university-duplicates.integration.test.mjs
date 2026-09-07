// @vitest-environment node
import { readFile } from "node:fs/promises";
import { afterAll, describe, expect, it } from "vitest";
import postgres from "postgres";

const enabled = process.env.RUN_DB_INTEGRATION === "1";
const databaseUrl = process.env.DATABASE_URL ?? "";
if (enabled) {
  const url = new URL(databaseUrl);
  const socket = !url.hostname && process.env.PGHOST === "/var/run/postgresql";
  if ((!socket && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
      || !/_(dev|test)$/.test(url.pathname)) throw new Error("Disposable local database required");
}
const sql = enabled ? postgres(databaseUrl, { max: 1, onnotice: () => {} }) : null;
afterAll(async () => { await sql?.end(); });
const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const groups = JSON.parse(await read("./data/university-duplicate-merges.json"));
const original = await read("../src/lib/db/migrations/0030_university_duplicate_merges.sql");
const recovery = await read("./sql/restore-university-duplicates.sql");
let migration = original;
const synthetic = groups.map((group, i) => ({
  canonicalName: `Example University ${i}`,
  aliases: group.aliases.map((_, j) => `Example Variant ${i} ${j}`),
}));
for (const [i, group] of groups.entries()) {
  for (const [j, name] of [group.canonicalName, ...group.aliases].entries()) {
    const replacement = j === 0 ? synthetic[i].canonicalName : synthetic[i].aliases[j - 1];
    migration = migration.replaceAll(`'${name.replaceAll("'", "''")}'`, `'${replacement}'`);
  }
}
it("limits the reviewed plan to 56 disjoint groups and 64 merges", () => {
  expect(groups).toHaveLength(56);
  expect(groups.flatMap(g => g.aliases)).toHaveLength(64);
  const names = groups.flatMap(g => [g.canonicalName, ...g.aliases]);
  expect(new Set(names).size).toBe(120);
  expect(names.some(name => /Dallas/.test(name))).toBe(false);
  for (const group of groups) {
    for (const alias of group.aliases) {
      expect(original).toContain(`('${alias.replaceAll("'", "''")}', '${group.canonicalName.replaceAll("'", "''")}')`);
    }
  }
});
const rollback = new Error("rollback synthetic fixtures");
async function fixture(tx) {
  await tx`drop table isjobs_maintenance.university_merge_recovery_0030`;
  const universities = [];
  for (const group of synthetic) {
    for (const name of [group.canonicalName, ...group.aliases]) {
      const [u] = await tx`insert into universities(name,slug,city,country,region)
        values (${name}, ${name.toLowerCase().replaceAll(' ', '-')}, '', '', 'North America') returning id,name`;
      universities.push(u);
      await tx`insert into jobs(slug,position_name,university_id,university,url,canonical_url,tenure_track,region,status)
        values (${`job-${u.id}`}, 'Example Faculty', ${u.id}, ${name}, 'https://example.edu/job',
        'https://example.edu/job', 'unsure', 'North America', 'published')`;
    }
  }
  await tx`insert into jobs(slug,position_name,university,url,canonical_url,tenure_track,region,status)
    values ('example-unlinked', 'Example Faculty', ${synthetic[0].aliases[0]}, 'https://example.edu/job',
      'https://example.edu/job', 'unsure', 'North America', 'published')`;
  await tx`insert into university_aliases(university_id,alias) values (${universities[1].id}, 'Example School Alias')`;
  await tx`insert into university_classifications(university_id,classification_scheme,edition_year,classification_code,classification_label,import_batch_id)
    select ${universities[0].id}, 'carnegie_research', 2025, 'R1', 'Example Research Label', id
    from import_batches where source_name='carnegie_classifications' and source_file='2025-Public-Data-File.xlsx'`;
  return universities;
}
(enabled ? describe : describe.skip)("reviewed university merges", () => {
  it("merges all groups, preserves job IDs and classifications, and restores original records", async () => {
    await expect(sql.begin(async tx => {
      const universities = await fixture(tx);
      const before = await tx`select id,university_id,university from jobs order by id`;
      const profiles = await tx`select * from university_classifications order by id`;
      await tx.unsafe(migration);
      expect((await tx`select count(*)::int n from universities`)[0].n).toBe(56);
      expect((await tx`select id from jobs order by id`).map(r => r.id)).toEqual(before.map(r => r.id));
      expect(await tx`select * from university_classifications order by id`).toEqual(profiles);
      expect((await tx`select university_id from university_aliases where alias='Example School Alias'`)[0].university_id).toBe(universities[0].id);
      expect((await tx`select university_id from jobs where slug='example-unlinked'`)[0].university_id).toBeNull();
      expect((await tx`select relrowsecurity from pg_class where oid='isjobs_maintenance.university_merge_recovery_0030'::regclass`)[0].relrowsecurity).toBe(true);
      await tx.unsafe(recovery);
      expect(await tx`select id,university_id,university from jobs order by id`).toEqual(before);
      expect((await tx`select count(*)::int n from universities`)[0].n).toBe(120);
      expect((await tx`select university_id from university_aliases where alias='Example School Alias'`)[0].university_id).toBe(universities[1].id);
      throw rollback;
    })).rejects.toBe(rollback);
  });
  for (const conflict of ["missing target", "geography", "profile", "alias", "canonical alias"]) {
    it(`rejects ${conflict} without partial transfers`, async () => {
      await expect(sql.begin(async tx => {
        const u = await fixture(tx);
        if (conflict === "missing target") await tx`update universities set name='Example Renamed Target' where id=${u[0].id}`;
        if (conflict === "geography") await tx`update universities set country='Example Country' where id=${u[1].id}`;
        if (conflict === "profile") await tx`update university_classifications set university_id=${u[1].id} where university_id=${u[0].id}`;
        if (conflict === "alias") await tx`insert into university_aliases(university_id,alias) values (${u[2].id}, 'Example School Alias')`;
        if (conflict === "canonical alias") await tx`insert into university_aliases(university_id,alias) values (${u[1].id}, ${u[2].name})`;
        await tx.unsafe(migration);
      })).rejects.toThrow(/University merge/);
      expect((await sql`select count(*)::int n from universities`)[0].n).toBe(0);
    });
  }
  it("refuses recovery after a subsequent alias edit", async () => {
    await expect(sql.begin(async tx => {
      await fixture(tx);
      await tx.unsafe(migration);
      await tx`update university_aliases set alias='Example Altered Alias' where alias='Example School Alias'`;
      await tx.unsafe(recovery);
    })).rejects.toThrow(/aliases edited since cleanup/);
  });
  it("refuses recovery after a subsequent job edit", async () => {
    await expect(sql.begin(async tx => {
      await fixture(tx);
      await tx.unsafe(migration);
      await tx`update jobs set updated_at=updated_at + interval '1 second' where university_id in
        (select (value->>'university_id')::uuid from isjobs_maintenance.university_merge_recovery_0030,
          jsonb_array_elements(jobs_after))`;
      await tx.unsafe(recovery);
    })).rejects.toThrow(/edited since cleanup/);
  });
});
