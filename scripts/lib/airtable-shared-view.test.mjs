import { lstat, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { readPublicSharedView } from "./airtable-shared-view.mjs";
import { runSnapshotCli, writeSnapshotArchive } from "../snapshot-airtable-history.mjs";

const source = {
  slug: "2022",
  label: "2022-23",
  sharedViewUrl: "https://airtable.example/embed/shrSynthetic",
  applicationId: "appSynthetic",
  tableId: "tblSynthetic",
  viewId: "shrSynthetic",
};

const snapshotFields = ["slug", "label", "sharedViewUrl", "applicationId", "tableId", "viewId", "rows"];
const manifestSnapshotFields = ["slug", "filename", "sha256", "count", "sharedViewUrl", "applicationId", "tableId", "viewId"];
const syntheticHeaderSecret = "synthetic-bootstrap-header-secret";
const syntheticRawMetadataSecret = "synthetic-raw-payload-secret";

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

const objectKeyedSelectColumns = columns.map((column) => {
  if (column.id === "colType") return column;
  if (column.id === "colTenure") {
    return { ...column, typeOptions: { choices: {
      selTenure: { name: "Tenure-track" },
      selNonTenure: { name: "Non-tenure-track" },
    } } };
  }
  if (column.id === "colRegion") return { ...column, typeOptions: { choices: { selNorthAmerica: { name: "North America" } } } };
  return column;
});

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

const payload = (rows = Array.from({ length: 43 }, (_, index) => row(`rec${index}`)), tableColumns = columns, tableMetadata = {}) => ({
  data: { table: {
    applicationId: source.applicationId,
    id: source.tableId,
    columns: tableColumns,
    rows,
    rawMetadata: { secret: syntheticRawMetadataSecret },
    ...tableMetadata,
  } },
  rawMetadata: { secret: syntheticRawMetadataSecret },
});

const archiveSources = {
  "2022": { label: "2022-23", sharedViewUrl: "https://airtable.com/embed/shrpQ0sicX994ayCb?backgroundColor=gray&viewControls=on", applicationId: "appGywEK5fv73jvVz", tableId: "tblawvU1429xtLcJp", viewId: "shrpQ0sicX994ayCb" },
  "2023": { label: "2023-24", sharedViewUrl: "https://airtable.com/embed/shrYn086xzhZwpFlm?backgroundColor=gray&viewControls=on", applicationId: "appyT2AUb4qWfC44W", tableId: "tbl2R1QbaR4mF4LSM", viewId: "shrYn086xzhZwpFlm" },
  "2024": { label: "2024-25", sharedViewUrl: "https://airtable.com/embed/appAGmoafes6vPLqp/shrlqLhTiOYy9BUTF?viewControls=on", applicationId: "appAGmoafes6vPLqp", tableId: "tbl4ElEre16wVhsef", viewId: "shrlqLhTiOYy9BUTF" },
  "2025": { label: "2025-26", sharedViewUrl: "https://airtable.com/embed/apppdcyC4WLog15Px/shrqLLVxUzDjYRjlT?viewControls=on", applicationId: "apppdcyC4WLog15Px", tableId: "tbl4ElEre16wVhsef", viewId: "shrqLLVxUzDjYRjlT" },
};

const sanitizedRow = (id) => ({
  createdTime: "2022-01-02T03:04:05.000Z",
  deadline: "2022-02-03",
  position: "Assistant Professor of Testing",
  recordId: id,
  region: "North America",
  school: "Example School",
  schoolDepartment: "Department of Examples",
  startDate: "2022-08-15",
  tenureTrack: "Tenure-track",
  type: ["Assistant Professor"],
  university: "Example University",
  url: "https://jobs.example.test/opening",
});

const archiveSnapshot = (slug, count) => ({
  slug,
  ...archiveSources[slug],
  rows: Array.from({ length: count }, (_, index) => sanitizedRow(`rec${slug}-${index}`)),
});

const completeArchive = () => [
  archiveSnapshot("2022", 43),
  archiveSnapshot("2023", 620),
  archiveSnapshot("2024", 612),
  archiveSnapshot("2025", 583),
];

const embedHtml = `<script>var urlWithParams = "https:\\u002F\\u002Fairtable.example\\u002Fv0.3\\u002Fview\\u002FshrSynthetic\\u002FreadSharedViewData"; var headers = {"x-airtable-application-id":"appSynthetic","x-airtable-accept-msgpack":"true","x-custom":"${syntheticHeaderSecret}"};</script>`;
const embedHtmlWithColonProperty = `<script>var bootstrap = { urlWithParams: "https:\\u002F\\u002Fairtable.example\\u002Fv0.3\\u002Fview\\u002FshrSynthetic\\u002FreadSharedViewData" }; var headers = {"x-airtable-application-id":"appSynthetic","x-airtable-accept-msgpack":"true","x-custom":"${syntheticHeaderSecret}"};</script>`;
const relativeEndpointEmbedHtml = `<script>var urlWithParams = "/v0.3/view/shrSynthetic/readSharedViewData?accessPolicy=synthetic-signed-secret"; var headers = {"x-airtable-application-id":"appSynthetic","x-airtable-accept-msgpack":"true","x-custom":"${syntheticHeaderSecret}"};</script>`;
const syntheticSignedSecret = "synthetic-signed-secret";
const syntheticSignedUrl = `https://airtable.example/v0.3/view/shrSynthetic/readSharedViewData?accessPolicy=${syntheticSignedSecret}`;
const embedHtmlForEndpoint = (endpoint) => `<script>var urlWithParams = ${JSON.stringify(endpoint)}; var headers = {"x-airtable-application-id":"appSynthetic","x-airtable-accept-msgpack":"true","x-custom":"${syntheticHeaderSecret}"};</script>`;
const embedHtmlForApplicationId = (applicationId) => `<script>var urlWithParams = "https:\\u002F\\u002Fairtable.example\\u002Fv0.3\\u002Fview\\u002FshrSynthetic\\u002FreadSharedViewData"; var headers = {"x-airtable-application-id":${JSON.stringify(applicationId)},"x-airtable-accept-msgpack":"true","x-custom":"${syntheticHeaderSecret}"};</script>`;

const response = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json" },
});

const temporaryDirectories = [];
const archiveRoot = "/home/ubuntu/sys_admin/archive/isjobs-airtable-import";
const preservedOperatorMarkers = [];
const testArchiveChildren = new Set();
const testArchiveStagingPrefixes = new Set();
let archiveRootExistedBeforeTest = false;
let archiveBaseline = [];
const testArchiveDates = Array.from({ length: 366 }, (_, index) => new Date(Date.UTC(2099, 11, 31 - index)).toISOString().slice(0, 10));
const temporaryDirectory = async (prefix) => {
  const directory = await mkdtemp(join(tmpdir(), prefix));
  temporaryDirectories.push(directory);
  return directory;
};

const prepareArchiveRoot = async () => {
  const stats = await lstat(archiveRoot).catch(() => null);
  if (!stats) {
    await mkdir(archiveRoot, { recursive: true, mode: 0o700 });
  }
  return archiveRoot;
};

const archiveChild = (requestedName) => {
  const name = requestedName ?? testArchiveDates.find((candidate) => !archiveBaseline.includes(candidate) && !testArchiveChildren.has(candidate));
  if (!name) throw new Error("No calendar-valid test archive date is available");
  if (archiveBaseline.includes(name)) throw new Error(`${name} is already present in the archive baseline`);
  testArchiveChildren.add(name);
  testArchiveStagingPrefixes.add(`.${name}-`);
  return join(archiveRoot, name);
};

const archiveEntries = async () => {
  const stats = await lstat(archiveRoot).catch(() => null);
  return stats ? (await readdir(archiveRoot)).sort() : [];
};

const expectArchiveBaseline = async () => {
  expect(await archiveEntries()).toEqual(archiveBaseline);
};

const cleanupTestArchiveChildren = async () => {
  const stats = await lstat(archiveRoot).catch(() => null);
  if (!stats) return;
  const entries = await readdir(archiveRoot);
  await Promise.all(entries.filter((name) => !archiveBaseline.includes(name) && (testArchiveChildren.has(name) || [...testArchiveStagingPrefixes].some((prefix) => name.startsWith(prefix))))
    .map((name) => rm(join(archiveRoot, name), { recursive: true, force: true })));
  const remaining = await archiveEntries();
  for (const name of archiveBaseline) expect(remaining).toContain(name);
  if (!archiveRootExistedBeforeTest && remaining.length === 0) await rm(archiveRoot, { recursive: true, force: true });
};

beforeEach(async () => {
  const stats = await lstat(archiveRoot).catch(() => null);
  archiveRootExistedBeforeTest = Boolean(stats);
  archiveBaseline = stats ? (await readdir(archiveRoot)).sort() : [];
  testArchiveChildren.clear();
  testArchiveStagingPrefixes.clear();
});

afterEach(async () => {
  await cleanupTestArchiveChildren();
  for (const marker of preservedOperatorMarkers.splice(0)) {
    expect(await readFile(marker, "utf8")).toBe("operator snapshot");
    await rm(dirname(marker), { recursive: true, force: true });
  }
  if (!archiveRootExistedBeforeTest && (await archiveEntries()).length === 0) await rm(archiveRoot, { recursive: true, force: true });
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("public Airtable shared-view acquisition", () => {
  it("resolves a relative live shared-view endpoint against the embed origin", async () => {
    const calls = [];
    const fetchImpl = async (url, options = {}) => {
      calls.push({ url, options });
      return calls.length === 1 ? new Response(relativeEndpointEmbedHtml) : response(payload());
    };

    await readPublicSharedView(source, { fetchImpl });

    expect(calls[1].url).toBe(syntheticSignedUrl);
  });

  it.each([
    ["network-path", `//other-airtable.example/v0.3/view/shrSynthetic/readSharedViewData?accessPolicy=${syntheticSignedSecret}`],
    ["absolute off-origin", `https://other-airtable.example/v0.3/view/shrSynthetic/readSharedViewData?accessPolicy=${syntheticSignedSecret}`],
  ])("rejects a %s endpoint before a data request", async (_kind, endpoint) => {
    const calls = [];
    const fetchImpl = async (url, options = {}) => {
      calls.push({ url, options });
      return calls.length === 1 ? new Response(embedHtmlForEndpoint(endpoint)) : response(payload());
    };
    let error;
    try {
      await readPublicSharedView(source, { fetchImpl });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("Shared-view bootstrap metadata is invalid");
    expect(error.message).not.toContain(syntheticSignedSecret);
    expect(error.message).not.toContain(endpoint);
    expect(calls).toHaveLength(1);
  });

  it.each(["slug", "label", "sharedViewUrl", "applicationId", "tableId", "viewId"])("requires the source %s", async (field) => {
    const invalidSource = { ...source };
    delete invalidSource[field];
    let fetchCalls = 0;

    await expect(readPublicSharedView(invalidSource, {
      fetchImpl: async () => {
        fetchCalls += 1;
        return new Response(embedHtml);
      },
    })).rejects.toThrow("A valid history source is required");
    expect(fetchCalls).toBe(0);
  });

  it.each([
    ["URL view ID", { sharedViewUrl: "https://airtable.example/embed/shrUnexpected" }],
    ["configured view ID", { viewId: "shrUnexpected" }],
  ])("rejects a mismatched %s before fetching", async (_kind, sourceOverride) => {
    let fetchCalls = 0;

    await expect(readPublicSharedView({ ...source, ...sourceOverride }, {
      fetchImpl: async () => {
        fetchCalls += 1;
        return new Response(embedHtml);
      },
    })).rejects.toThrow("2022: shared-view URL does not match configured viewId");
    expect(fetchCalls).toBe(0);
  });

  it("rejects a mismatched sanitized bootstrap application ID before requesting data", async () => {
    const calls = [];
    const fetchImpl = async (url, options = {}) => {
      calls.push({ url, options });
      return calls.length === 1 ? new Response(embedHtmlForApplicationId("appUnexpected")) : response(payload());
    };

    await expect(readPublicSharedView(source, { fetchImpl })).rejects.toThrow("2022: bootstrap applicationId does not match configured source");
    expect(calls).toHaveLength(1);
  });

  it.each([
    ["applicationId", { applicationId: "appUnexpected" }],
    ["tableId", { id: "tblUnexpected" }],
  ])("rejects a mismatched payload table %s", async (_field, tableMetadata) => {
    const fetchImpl = async (url) => url === source.sharedViewUrl
      ? new Response(embedHtml)
      : response(payload(undefined, undefined, tableMetadata));

    await expect(readPublicSharedView(source, { fetchImpl })).rejects.toThrow("2022: payload table identity does not match configured source");
  });

  it("sanitizes an embed request rejection", async () => {
    const rejection = new Error(`fetch failed for ${syntheticSignedUrl} with authorization: Bearer ${syntheticSignedSecret}`);

    await expect(readPublicSharedView(source, {
      fetchImpl: async () => { throw rejection; },
    })).rejects.toThrow("2022: shared-view embed request failed");
    await expect(readPublicSharedView(source, {
      fetchImpl: async () => { throw rejection; },
    })).rejects.not.toThrow(syntheticSignedSecret);
    await expect(readPublicSharedView(source, {
      fetchImpl: async () => { throw rejection; },
    })).rejects.not.toThrow(syntheticSignedUrl);
  });

  it("sanitizes a data request rejection", async () => {
    const rejection = new Error(`fetch failed for ${syntheticSignedUrl} with authorization: Bearer ${syntheticSignedSecret}`);
    const fetchImpl = async (url) => {
      if (url === source.sharedViewUrl) return new Response(relativeEndpointEmbedHtml);
      throw rejection;
    };

    await expect(readPublicSharedView(source, { fetchImpl })).rejects.toThrow("2022: shared-view data request failed");
    await expect(readPublicSharedView(source, { fetchImpl })).rejects.not.toThrow(syntheticSignedSecret);
    await expect(readPublicSharedView(source, { fetchImpl })).rejects.not.toThrow(syntheticSignedUrl);
  });

  it("decodes live colon-form bootstrap metadata, sanitizes headers, and emits approved fields", async () => {
    const calls = [];
    const fetchImpl = async (url, options = {}) => {
      calls.push({ url, options });
      return calls.length === 1 ? new Response(embedHtmlWithColonProperty) : response(payload());
    };

    const snapshot = await readPublicSharedView(source, { fetchImpl });

    expect(calls).toHaveLength(2);
    expect(calls[1].url).toBe("https://airtable.example/v0.3/view/shrSynthetic/readSharedViewData");
    expect(calls[1].options.headers).toMatchObject({
      "x-airtable-application-id": "appSynthetic",
      "x-custom": syntheticHeaderSecret,
      "x-time-zone": "America/Chicago",
    });
    expect(calls[1].options.headers).not.toHaveProperty("x-airtable-accept-msgpack");
    expect(Object.keys(snapshot)).toEqual(snapshotFields);
    expect(snapshot).toMatchObject(source);
    expect(Object.keys(snapshot.rows[0]).sort()).toEqual([
      "createdTime", "deadline", "position", "recordId", "region",
      "school", "schoolDepartment", "startDate", "tenureTrack", "type",
      "university", "url",
    ]);
    expect(snapshot.rows[0].type).toEqual(["Assistant Professor"]);
    const snapshotText = JSON.stringify(snapshot);
    expect(snapshotText).not.toContain("Created By");
    expect(snapshotText).not.toContain("operator@example.test");
    expect(snapshotText).not.toContain("rawMetadata");
    expect(snapshotText).not.toContain(syntheticRawMetadataSecret);
    expect(snapshotText).not.toContain(syntheticHeaderSecret);
    expect(snapshotText).not.toContain(syntheticSignedSecret);
    expect(snapshotText).not.toContain("readSharedViewData");
  });

  it("decodes object-keyed select choices into the sanitized archive field types", async () => {
    const fetchImpl = async (url) => url === source.sharedViewUrl
      ? new Response(embedHtml)
      : response(payload(Array.from({ length: 43 }, (_, index) => row(`rec${index}`, {
        colType: ["selAssistant"],
        colTenure: "selTenure",
        colRegion: "selNorthAmerica",
      })), objectKeyedSelectColumns));

    const snapshot = await readPublicSharedView(source, { fetchImpl });

    expect(snapshot.rows[0]).toEqual(sanitizedRow("rec0"));
    expect(snapshot.rows[0]).toMatchObject({
      type: ["Assistant Professor"],
      tenureTrack: "Tenure-track",
      region: "North America",
    });
  });

  it("rejects multiple selected IDs for a scalar select", async () => {
    await expect(readPublicSharedView(source, {
      fetchImpl: async (url) => url === source.sharedViewUrl
        ? new Response(embedHtml)
        : response(payload(Array.from({ length: 43 }, (_, index) => row(`rec${index}`, {
          colTenure: index === 0 ? ["selTenure", "selNonTenure"] : "selTenure",
          colRegion: "selNorthAmerica",
        })), objectKeyedSelectColumns)),
    })).rejects.toThrow("Tenure Track: expected exactly one selected choice");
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

  it("rejects invalid bootstrap/data responses and malformed public rows", async () => {
    await expect(readPublicSharedView(source, { fetchImpl: async () => new Response("missing") })).rejects.toThrow("bootstrap metadata is missing");
    await expect(readPublicSharedView(source, { fetchImpl: async () => new Response("<script>var urlWithParams = \"https://airtable.example/read\"; var headers = {invalid};</script>") })).rejects.toThrow("bootstrap metadata is invalid");
    await expect(readPublicSharedView(source, { fetchImpl: async () => new Response("invalid", { status: 500 }) })).rejects.toThrow("embed received HTTP 500");
    await expect(readPublicSharedView(source, {
      fetchImpl: async (url) => url === source.sharedViewUrl ? new Response(embedHtml) : response({}, 503),
    })).rejects.toThrow("data: received HTTP 503");
    await expect(readPublicSharedView(source, {
      fetchImpl: async (url) => url === source.sharedViewUrl ? new Response(embedHtml) : response({ error: { type: "AUTHENTICATION_REQUIRED" } }),
    })).rejects.toThrow("Airtable returned an error envelope");
    await expect(readPublicSharedView(source, {
      fetchImpl: async (url) => url === source.sharedViewUrl ? new Response(embedHtml) : response(payload([{
        id: "recBroken",
        createdTime: "2022-01-02T03:04:05.000Z",
        cellValuesByColumnId: { colPosition: "valid", colUnknown: "nope" },
      }, ...Array.from({ length: 42 }, (_, index) => row(`rec${index}`))])),
    })).rejects.toThrow("unknown column colUnknown");
    await expect(readPublicSharedView(source, {
      fetchImpl: async (url) => url === source.sharedViewUrl ? new Response(embedHtml) : response(payload([{
        id: "recBroken",
        createdTime: "2022-01-02T03:04:05.000Z",
        cellValuesByColumnId: [],
      }, ...Array.from({ length: 42 }, (_, index) => row(`rec${index}`))])),
    })).rejects.toThrow("table row is invalid");
  });

  it("rejects structured values in approved non-select cells", async () => {
    for (const value of [["not", "a", "select"], { value: "changed-envelope" }]) {
      await expect(readPublicSharedView(source, {
        fetchImpl: async (url) => url === source.sharedViewUrl ? new Response(embedHtml) : response(payload([
          row("recStructured", { colPosition: value }),
          ...Array.from({ length: 42 }, (_, index) => row(`rec${index}`)),
        ])),
      })).rejects.toThrow("Position: expected a scalar cell value");
    }
  });

  it("writes a complete private checksummed archive and self-checksummed manifest", async () => {
    await prepareArchiveRoot();
    const outputDirectory = archiveChild();
    const snapshots = completeArchive();
    const acquiredAt = "2026-07-10T12:00:00.000Z";

    const manifest = await writeSnapshotArchive({ outputDirectory, snapshots, acquiredAt });
    const snapshotPath = join(outputDirectory, "2022.json");
    const snapshotText = await readFile(snapshotPath, "utf8");
    const persistedSnapshot = JSON.parse(snapshotText);
    const manifestText = await readFile(join(outputDirectory, "manifest.json"), "utf8");
    const { manifestSha256, ...unsignedManifest } = JSON.parse(manifestText);

    expect((await stat(snapshotPath)).mode & 0o777).toBe(0o600);
    expect(manifest).toMatchObject({
      acquiredAt,
      mappingVersion: 2,
    });
    expect(Object.keys(persistedSnapshot).sort()).toEqual([...snapshotFields].sort());
    expect(persistedSnapshot).toMatchObject({ slug: "2022", ...archiveSources["2022"] });
    expect(Object.keys(manifest.snapshots[0])).toEqual(manifestSnapshotFields);
    expect(manifest.snapshots[0]).toEqual({
      slug: "2022",
      filename: "2022.json",
      sha256: expect.any(String),
      count: 43,
      sharedViewUrl: archiveSources["2022"].sharedViewUrl,
      applicationId: archiveSources["2022"].applicationId,
      tableId: archiveSources["2022"].tableId,
      viewId: archiveSources["2022"].viewId,
    });
    expect(manifest.snapshots[0].sha256).toBe(createHash("sha256").update(snapshotText).digest("hex"));
    expect(manifestSha256).toBe(createHash("sha256").update(JSON.stringify(unsignedManifest)).digest("hex"));
    expect(snapshotText).not.toContain("operator@example.test");
    expect(snapshotText).not.toContain("cellValuesByColumnId");
    expect(snapshotText).not.toContain("rawMetadata");
    expect(snapshotText).not.toContain("headers");
    expect(snapshotText).not.toContain("readSharedViewData");
    expect(manifestText).not.toContain("sourceId");
    expect(manifestText).not.toContain("rawMetadata");
  });

  it.each([
    ["label", "unexpected label"],
    ["sharedViewUrl", "https://airtable.example/embed/shrUnexpected"],
    ["applicationId", "appUnexpected"],
    ["tableId", "tblUnexpected"],
    ["viewId", "shrUnexpected"],
  ])("rejects a snapshot whose %s differs from historySources", async (field, value) => {
    await prepareArchiveRoot();
    const outputDirectory = archiveChild();
    const snapshots = completeArchive();
    snapshots[0][field] = value;

    await expect(writeSnapshotArchive({ outputDirectory, snapshots, acquiredAt: "2026-07-10T12:00:00.000Z" })).rejects.toThrow("2022: snapshot metadata is invalid");
    await expectArchiveBaseline();
  });

  it.each(["sharedViewUrl", "applicationId", "tableId", "viewId"])("rejects a snapshot missing %s", async (field) => {
    await prepareArchiveRoot();
    const outputDirectory = archiveChild();
    const snapshots = completeArchive();
    delete snapshots[0][field];

    await expect(writeSnapshotArchive({ outputDirectory, snapshots, acquiredAt: "2026-07-10T12:00:00.000Z" })).rejects.toThrow("2022: snapshot metadata is invalid");
    await expectArchiveBaseline();
  });

  it.each(["headers", "endpoint", "accessPolicy", "rawMetadata"])("rejects unexpected top-level snapshot %s metadata without leaking it", async (field) => {
    await prepareArchiveRoot();
    const outputDirectory = archiveChild();
    const snapshots = completeArchive();
    snapshots[0][field] = syntheticRawMetadataSecret;

    let error;
    try {
      await writeSnapshotArchive({ outputDirectory, snapshots, acquiredAt: "2026-07-10T12:00:00.000Z" });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("2022: snapshot metadata is invalid");
    expect(error.message).not.toContain(syntheticRawMetadataSecret);
    await expectArchiveBaseline();
  });

  it("preserves a preexisting operator archive entry during test cleanup", async () => {
    await prepareArchiveRoot();
    const operatorDirectory = join(archiveRoot, `operator-fixture-${randomUUID()}`);
    const marker = join(operatorDirectory, "operator.txt");
    await mkdir(operatorDirectory, { recursive: true });
    await writeFile(marker, "operator snapshot");
    preservedOperatorMarkers.push(marker);

    await writeSnapshotArchive({
      outputDirectory: archiveChild(),
      snapshots: completeArchive(),
      acquiredAt: "2026-07-10T12:00:00.000Z",
    });
  });

  it("never registers or removes a baseline child that collides with a test date", async () => {
    await prepareArchiveRoot();
    const prospectiveChild = "2099-12-30";
    const marker = join(archiveRoot, prospectiveChild, "operator.txt");
    await mkdir(dirname(marker), { recursive: true });
    await writeFile(marker, "operator snapshot");
    archiveBaseline = await archiveEntries();
    preservedOperatorMarkers.push(marker);

    expect(() => archiveChild(prospectiveChild)).toThrow("already present in the archive baseline");
  });

  it("rejects raw Airtable data and malformed values before serializing a snapshot", async () => {
    await prepareArchiveRoot();
    const outputDirectory = archiveChild();
    const invalidRows = [
      { ...sanitizedRow("recRawCreator"), "Created By": "operator@example.test" },
      { ...sanitizedRow("recRawTable"), cellValuesByColumnId: { colCreator: { email: "operator@example.test" } } },
      { ...sanitizedRow("recCookie"), cookies: "session=secret" },
      { ...sanitizedRow("recNested"), region: { value: "North America" } },
      { ...sanitizedRow("recBadType"), type: "Assistant Professor" },
      { ...sanitizedRow("recBadTypeElement"), type: ["Assistant Professor", 1] },
    ];

    for (const invalidRow of invalidRows) {
      const snapshots = completeArchive();
      snapshots[0].rows[0] = invalidRow;
      await expect(writeSnapshotArchive({ outputDirectory, snapshots, acquiredAt: "2026-07-10T12:00:00.000Z" })).rejects.toThrow("2022: row 1 is invalid");
      await expectArchiveBaseline();
    }
  });

  it("prevalidates the complete archive before writing and confines output to one date child", async () => {
    await prepareArchiveRoot();
    const outputDirectory = archiveChild();
    const invalidArchive = [...completeArchive(), archiveSnapshot("2022", 43)];

    await expect(writeSnapshotArchive({ outputDirectory, snapshots: invalidArchive, acquiredAt: "2026-07-10T12:00:00.000Z" })).rejects.toThrow("Duplicate history snapshot: 2022");
    await expectArchiveBaseline();
    await expect(writeSnapshotArchive({ outputDirectory: join(archiveRoot, "2026-07-10", "nested"), snapshots: completeArchive(), acquiredAt: "2026-07-10T12:00:00.000Z" })).rejects.toThrow("exactly one YYYY-MM-DD child");
    await expect(writeSnapshotArchive({ outputDirectory: join(archiveRoot, "not-a-date"), snapshots: completeArchive(), acquiredAt: "2026-07-10T12:00:00.000Z" })).rejects.toThrow("exactly one YYYY-MM-DD child");
    await expect(writeSnapshotArchive({ outputDirectory: join(archiveRoot, "2026-02-30"), snapshots: completeArchive(), acquiredAt: "2026-07-10T12:00:00.000Z" })).rejects.toThrow("exactly one YYYY-MM-DD child");
    await expect(writeSnapshotArchive({ outputDirectory: join(tmpdir(), "2026-07-10"), snapshots: completeArchive(), acquiredAt: "2026-07-10T12:00:00.000Z" })).rejects.toThrow("exactly one YYYY-MM-DD child");
    const outside = await temporaryDirectory("isjobs-airtable-history-outside-");
    const symlinkOutput = archiveChild();
    await symlink(outside, symlinkOutput);
    await expect(writeSnapshotArchive({ outputDirectory: symlinkOutput, snapshots: completeArchive(), acquiredAt: "2026-07-10T12:00:00.000Z" })).rejects.toThrow("must not be a symlink");
    expect(await readdir(outside)).toEqual([]);
  });

  it("validates CLI arguments and confined output before fetching", async () => {
    const ignoredArchiveRoot = await temporaryDirectory("isjobs-airtable-history-root-");
    let fetchCalls = 0;
    const fetchImpl = async () => {
      fetchCalls += 1;
      throw new Error("network should not be called");
    };

    await expect(runSnapshotCli({ args: ["--output", join(ignoredArchiveRoot, "not-a-date")], fetchImpl, archiveRoot: ignoredArchiveRoot })).rejects.toThrow("exactly one YYYY-MM-DD child");
    expect(fetchCalls).toBe(0);
    await expect(runSnapshotCli({ args: ["unexpected", "--output", join(ignoredArchiveRoot, "2026-07-10")], fetchImpl, archiveRoot: ignoredArchiveRoot })).rejects.toThrow("Usage:");
    expect(fetchCalls).toBe(0);
  });

  it("keeps the production archive root fixed when callers supply an ignored override", async () => {
    await prepareArchiveRoot();
    const ignoredArchiveRoot = await temporaryDirectory("isjobs-airtable-history-root-");
    const outputDirectory = archiveChild();
    let fetchCalls = 0;
    const fetchImpl = async () => {
      fetchCalls += 1;
      throw new Error("expected fetch");
    };

    await expect(runSnapshotCli({
      args: ["--output", outputDirectory],
      fetchImpl,
      archiveRoot: ignoredArchiveRoot,
    })).rejects.toThrow("2022: shared-view embed request failed");
    await expect(runSnapshotCli({
      args: ["--output", outputDirectory],
      fetchImpl,
      archiveRoot: ignoredArchiveRoot,
    })).rejects.not.toThrow("expected fetch");
    expect(fetchCalls).toBeGreaterThan(0);
  });
});
