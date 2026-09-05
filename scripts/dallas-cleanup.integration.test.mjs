// @vitest-environment node
import { readFile } from "node:fs/promises";
import { afterAll, describe, expect, it } from "vitest";
import postgres from "postgres";

const enabled = process.env.RUN_DB_INTEGRATION === "1";
const databaseUrl = process.env.DATABASE_URL ?? "";
if (enabled) {
  const url = new URL(databaseUrl);
  const localSocket = !url.hostname && process.env.PGHOST === "/var/run/postgresql";
  if ((!localSocket && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
      || !/_(dev|test)$/.test(url.pathname)) {
    throw new Error("Cleanup tests require a disposable local _dev or _test database");
  }
}
const sql = enabled ? postgres(databaseUrl, { max: 1, onnotice: () => {} }) : null;
afterAll(async () => { await sql?.end(); });
const original = await readFile(new URL("../src/lib/db/migrations/0030_dallas_university_cleanup.sql", import.meta.url), "utf8");
// Exercise the committed migration with synthetic institutions and identifier.
const migration = original
  .replaceAll("The University of North Texas at Dallas (UNT Dallas)", "Example North College (ENC)")
  .replaceAll("University of North Texas - Dallas", "Example North - College")
  .replaceAll("University of North Texas at Dallas", "Example North College")
  .replaceAll("The University Texas at Dallas", "Example Tech Typo")
  .replaceAll("The University of Texas at Dallas", "The Example Tech College")
  .replaceAll("University of Texas at Dallas", "Example Tech College")
  .replaceAll("228787", "999991");
const names = ["Example North College", "Example North College (ENC)", "Example North - College",
  "Example Tech College", "Example Tech Typo", "Example City College", "Example Independent College"];

async function fixture(tx) {
  const universities = [];
  for (const [index, name] of names.entries()) {
    const [row] = await tx`insert into universities (name, slug, city, country, region)
      values (${name}, ${`cleanup-example-${index}`}, 'Example City', 'United States', 'North America') returning id`;
    universities.push(row.id);
    await tx`insert into jobs (slug, position_name, university_id, university, url, canonical_url, tenure_track, region, status)
      values (${`cleanup-example-job-${index}`}, 'Example Faculty Position', ${row.id}, ${name},
        'https://example.edu/job', 'https://example.edu/job', 'unsure', 'North America', 'published')`;
  }
  await tx`insert into university_aliases (university_id, alias) values (${universities[1]}, 'ENC Business School')`;
  return universities;
}

(enabled ? describe : describe.skip)("Dallas university cleanup migration", () => {
  it("consolidates jobs and aliases, keeps separate institutions, and adds classifications", async () => {
    const rollback = new Error("fixture rollback");
    await expect(sql.begin(async (tx) => {
      const ids = await fixture(tx);
      const before = await tx`select id from jobs order by id`;
      await tx.unsafe(migration);
      expect(await tx`select id from jobs order by id`).toEqual(before);
      expect((await tx`select count(*)::int count from universities where name like 'Example %'`)[0].count).toBe(4);
      expect((await tx`select count(*)::int count from jobs where university_id = ${ids[0]}`)[0].count).toBe(3);
      expect((await tx`select count(*)::int count from jobs where university_id = ${ids[3]}`)[0].count).toBe(2);
      expect((await tx`select university_id from university_aliases where alias = 'ENC Business School'`)[0].university_id).toBe(ids[0]);
      expect((await tx`select classification_code from university_classifications where university_id = ${ids[3]} order by classification_scheme`).map(r => r.classification_code)).toEqual(['6', 'R1']);
      expect((await tx`select identifier_value from university_external_identifiers where university_id = ${ids[3]}`)[0].identifier_value).toBe('999991');
      throw rollback;
    })).rejects.toBe(rollback);
    expect(await sql`select id from universities where name = 'Example North College'`).toHaveLength(0);
  });

  for (const conflict of ['alias', 'canonical alias', 'profile', 'classification', 'missing target']) {
    it(`rolls back on ${conflict} conflicts`, async () => {
      await expect(sql.begin(async (tx) => {
        const ids = await fixture(tx);
        if (conflict === 'alias') {
          await tx`insert into university_aliases (university_id, alias) values (${ids[5]}, 'Example Tech Typo')`;
        } else if (conflict === 'canonical alias') {
          await tx`insert into university_aliases (university_id, alias) values (${ids[1]}, 'Example City College')`;
        } else if (conflict === 'profile' || conflict === 'classification') {
          await tx`insert into university_classifications (university_id, classification_scheme, edition_year, classification_code, classification_label, import_batch_id)
            select ${conflict === 'profile' ? ids[1] : ids[3]}, 'carnegie_research', 2025, '-2', 'No research designation', id from import_batches
            where source_name = 'carnegie_classifications' and source_file = '2025-Public-Data-File.xlsx'`;
        } else {
          await tx`update universities set name = 'Example Missing Target' where id = ${ids[0]}`;
        }
        await tx.unsafe(migration);
      })).rejects.toThrow(/Dallas|Carnegie/);
      expect(await sql`select id from universities where name = 'Example Tech Typo'`).toHaveLength(0);
    });
  }
});
