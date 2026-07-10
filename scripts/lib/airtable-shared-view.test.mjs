import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { readPublicSharedView } from "./airtable-shared-view.mjs";
import { writeSnapshotArchive } from "../snapshot-airtable-history.mjs";

const source = {
  slug: "2022",
  label: "2022-23",
  sharedViewUrl: "https://airtable.example/embed/shrSynthetic",
};

const columns = [
  { id: "colPosition", name: "Position" },
  { id: "colUniversity", name: "University" },
  { id: "colSchool", name: "School" },
  { id: "colDepartment", name: "School & Department" },
  { id: "colType", name: "Type", typeOptions: { choices: { selAssistant: { name: "Assistant Professor" } } } },
  { id: "colTenure", name: "Tenure Track" },
  { id: "colRegion", name: "Region" },
  { id: "colDeadline", name: "Deadline" },
  { id: "colStartDate", name: "Start date" },
  { id: "colUrl", name: "URL" },
  { id: "colCreator", name: "Created By" },
  { id: "colCreated", name: "Created" },
];

const row = (id, values = {}) => ({
  id,
  createdTime: "2022-01-02T03:04:05.000Z",
  cellValuesByColumnId: {
    colPosition: "Assistant Professor of Testing",
    colUniversity: "Example University",
    colSchool: "Example School",
    colDepartment: "Department of Examples",
    colType: ["selAssistant"],
    colTenure: "Tenure-track",
    colRegion: "North America",
    colDeadline: "2022-02-03",
    colStartDate: "2022-08-15",
    colUrl: "https://jobs.example.test/opening",
    colCreator: { email: "operator@example.test" },
    colCreated: "2022-01-02",
    ...values,
  },
});

const payload = (rows = Array.from({ length: 43 }, (_, index) => row(`rec${index}`)), tableColumns = columns) => ({
  data: { table: { columns: tableColumns, rows } },
});

const embedHtml = "<script>var urlWithParams = \"https:\\u002F\\u002Fairtable.example\\u002Fv0.3\\u002Fview\\u002FshrSynthetic\\u002FreadSharedViewData\"; var headers = {\"x-airtable-application-id\":\"appSynthetic\",\"x-airtable-accept-msgpack\":\"true\",\"x-custom\":\"synthetic\"};</script>";

const response = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json" },
});

describe("public Airtable shared-view acquisition", () => {
  it("decodes bootstrap metadata, sanitizes headers, and emits approved fields", async () => {
    const calls = [];
    const fetchImpl = async (url, options = {}) => {
      calls.push({ url, options });
      return calls.length === 1 ? new Response(embedHtml) : response(payload());
    };

    const snapshot = await readPublicSharedView(source, { fetchImpl });

    expect(calls).toHaveLength(2);
    expect(calls[1].url).toBe("https://airtable.example/v0.3/view/shrSynthetic/readSharedViewData");
    expect(calls[1].options.headers).toMatchObject({
      "x-airtable-application-id": "appSynthetic",
      "x-custom": "synthetic",
      "x-time-zone": "America/Chicago",
    });
    expect(calls[1].options.headers).not.toHaveProperty("x-airtable-accept-msgpack");
    expect(Object.keys(snapshot.rows[0]).sort()).toEqual([
      "createdTime", "deadline", "position", "recordId", "region",
      "school", "schoolDepartment", "startDate", "tenureTrack", "type",
      "university", "url",
    ]);
    expect(snapshot.rows[0].type).toEqual(["Assistant Professor"]);
    expect(JSON.stringify(snapshot)).not.toContain("Created By");
    expect(JSON.stringify(snapshot)).not.toContain("operator@example.test");
  });

  it("fails closed for unknown columns and expected-count drift", async () => {
    const fetchImpl = async (_url, _options = {}) => response(payload());
    const fetchWithEmbed = async (url, options = {}) => url === source.sharedViewUrl
      ? new Response(embedHtml)
      : fetchImpl(url, options);

    await expect(readPublicSharedView(source, {
      fetchImpl: async (url, options = {}) => url === source.sharedViewUrl
        ? new Response(embedHtml)
        : response(payload(undefined, [...columns, { id: "colUnexpected", name: "Unexpected public field" }])),
    })).rejects.toThrow("Unexpected public field");
    await expect(readPublicSharedView(source, {
      fetchImpl: async (url, options = {}) => url === source.sharedViewUrl
        ? new Response(embedHtml)
        : response(payload(Array.from({ length: 42 }, (_, index) => row(`rec${index}`)))),
    })).rejects.toThrow("2022: expected 43 records, received 42");
    await expect(readPublicSharedView(source, { fetchImpl: fetchWithEmbed })).resolves.toMatchObject({ slug: "2022" });
  });

  it("writes private checksummed snapshots and a self-checksummed manifest", async () => {
    const outputDirectory = await mkdtemp(join(tmpdir(), "isjobs-airtable-history-"));
    const snapshots = [{ slug: "2022", sourceId: "shrSynthetic", rows: [row("recArchive")] }];
    const acquiredAt = "2026-07-10T12:00:00.000Z";

    const manifest = await writeSnapshotArchive({ outputDirectory, snapshots, acquiredAt });
    const snapshotPath = join(outputDirectory, "2022.json");
    const snapshotText = await readFile(snapshotPath, "utf8");
    const manifestText = await readFile(join(outputDirectory, "manifest.json"), "utf8");
    const { manifestSha256, ...unsignedManifest } = JSON.parse(manifestText);

    expect((await stat(snapshotPath)).mode & 0o777).toBe(0o600);
    expect(manifest).toMatchObject({
      acquiredAt,
      mappingVersion: 1,
      snapshots: [{ slug: "2022", filename: "2022.json", count: 1, sourceId: "shrSynthetic" }],
    });
    expect(manifest.snapshots[0].sha256).toBe(createHash("sha256").update(snapshotText).digest("hex"));
    expect(manifestSha256).toBe(createHash("sha256").update(JSON.stringify(unsignedManifest)).digest("hex"));
  });
});
