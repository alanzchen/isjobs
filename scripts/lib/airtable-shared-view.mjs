import { expectedHistoryCounts } from "./airtable-history.mjs";

const approvedColumns = Object.freeze({
  Position: "position",
  University: "university",
  School: "school",
  "School & Department": "schoolDepartment",
  Type: "type",
  "Tenure Track": "tenureTrack",
  Region: "region",
  Deadline: "deadline",
  "Start date": "startDate",
  URL: "url",
});

const excludedColumns = new Set(["Created By", "Created"]);
const outputFields = Object.freeze(["position", "university", "school", "schoolDepartment", "type", "tenureTrack", "region", "deadline", "startDate", "url"]);
const sourceFields = Object.freeze(["slug", "label", "sharedViewUrl", "applicationId", "tableId", "viewId"]);

const responseJson = async (response, context) => {
  if (!response.ok) throw new Error(`${context}: received HTTP ${response.status}`);
  try {
    return await response.json();
  } catch {
    throw new Error(`${context}: response was not JSON`);
  }
};

const parseBootstrap = (html) => {
  const urlMatch = html.match(/urlWithParams\s*(?:=|:)\s*("(?:[^"\\]|\\.)*")/u);
  const headersMatch = html.match(/var\s+headers\s*=\s*(\{.*?\})\s*;/su);
  if (!urlMatch || !headersMatch) throw new Error("Shared-view bootstrap metadata is missing");
  let url;
  let headers;
  try {
    url = JSON.parse(urlMatch[1]);
    headers = JSON.parse(headersMatch[1]);
  } catch {
    throw new Error("Shared-view bootstrap metadata is invalid");
  }
  if (typeof url !== "string" || !url || !headers || Array.isArray(headers) || typeof headers !== "object") {
    throw new Error("Shared-view bootstrap metadata is invalid");
  }
  return { url, headers };
};

const resolveEndpoint = (endpoint, embedUrl) => {
  try {
    const resolvedEndpoint = new URL(endpoint, embedUrl);
    if (resolvedEndpoint.origin !== new URL(embedUrl).origin) throw new Error();
    return resolvedEndpoint.href;
  } catch {
    throw new Error("Shared-view bootstrap metadata is invalid");
  }
};

const fetchSharedView = async (fetchImpl, url, options, errorMessage) => {
  try {
    return await fetchImpl(url, options);
  } catch {
    throw new Error(errorMessage);
  }
};

const choiceNames = (column) => {
  const choices = column.typeOptions?.choices;
  if (!choices) return null;
  const entries = Array.isArray(choices) ? choices.map((choice) => [choice.id, choice]) : Object.entries(choices);
  return new Map(entries.map(([id, choice]) => [id, choice?.name]));
};

const cellValue = (field, column, value) => {
  const choices = choiceNames(column);
  if (!choices) {
    if (field === "type") {
      if (value == null) return [];
      if (Array.isArray(value) && value.every((item) => typeof item === "string")) return value;
      if (typeof value === "string") return [value];
      throw new Error(`${column.name}: expected a string or string array cell value`);
    }
    if (value == null) return "";
    if (typeof value !== "string") throw new Error(`${column.name}: expected a scalar cell value`);
    return value;
  }
  const ids = Array.isArray(value) ? value : value == null ? [] : [value];
  const names = ids.map((id) => {
    const name = choices.get(id);
    if (typeof name !== "string") throw new Error(`${column.name}: unknown choice ${String(id)}`);
    return name;
  });
  if (field === "type") return names;
  if (!names.length) return "";
  if (names.length !== 1) throw new Error(`${column.name}: expected exactly one selected choice`);
  return names[0];
};

const validateSource = (source) => {
  if (!source || sourceFields.some((field) => typeof source[field] !== "string" || !source[field])) {
    throw new Error("A valid history source is required");
  }
  let viewIds;
  try {
    viewIds = new URL(source.sharedViewUrl).pathname.split("/").filter((part) => part.startsWith("shr"));
  } catch {
    throw new Error(`${source.slug}: shared-view URL does not match configured viewId`);
  }
  if (viewIds.length !== 1 || viewIds[0] !== source.viewId) {
    throw new Error(`${source.slug}: shared-view URL does not match configured viewId`);
  }
};

export const readPublicSharedView = async (source, { fetchImpl }) => {
  validateSource(source);
  if (typeof fetchImpl !== "function") throw new Error("fetchImpl is required");

  const embedResponse = await fetchSharedView(fetchImpl, source.sharedViewUrl, undefined, `${source.slug}: shared-view embed request failed`);
  if (!embedResponse.ok) throw new Error(`${source.slug}: shared-view embed received HTTP ${embedResponse.status}`);
  const { url, headers } = parseBootstrap(await embedResponse.text());
  const dataEndpoint = resolveEndpoint(url, source.sharedViewUrl);
  const requestHeaders = { ...headers, "x-time-zone": "America/Chicago" };
  delete requestHeaders["x-airtable-accept-msgpack"];
  if (requestHeaders["x-airtable-application-id"] !== source.applicationId) {
    throw new Error(`${source.slug}: bootstrap applicationId does not match configured source`);
  }
  const dataResponse = await fetchSharedView(fetchImpl, dataEndpoint, { headers: requestHeaders }, `${source.slug}: shared-view data request failed`);
  const payload = await responseJson(dataResponse, `${source.slug}: shared-view data`);
  if (payload?.error || payload?.errors) throw new Error(`${source.slug}: Airtable returned an error envelope`);
  const table = payload?.data?.table;
  if (!table || !Array.isArray(table.columns) || !Array.isArray(table.rows)) throw new Error(`${source.slug}: shared-view data is missing a table`);
  if (table.applicationId !== source.applicationId || table.id !== source.tableId) {
    throw new Error(`${source.slug}: payload table identity does not match configured source`);
  }

  const columns = new Map();
  for (const column of table.columns) {
    if (!column?.id || typeof column.name !== "string") throw new Error(`${source.slug}: table column metadata is invalid`);
    if (!Object.hasOwn(approvedColumns, column.name) && !excludedColumns.has(column.name)) throw new Error(`${source.slug}: unsupported public column ${column.name}`);
    columns.set(column.id, column);
  }
  const rows = table.rows.map((row) => {
    if (!row?.id || typeof row.createdTime !== "string" || !row.cellValuesByColumnId || Array.isArray(row.cellValuesByColumnId) || typeof row.cellValuesByColumnId !== "object") {
      throw new Error(`${source.slug}: table row is invalid`);
    }
    const snapshotRow = { recordId: row.id, createdTime: row.createdTime };
    for (const field of outputFields) snapshotRow[field] = field === "type" ? [] : "";
    for (const [columnId, value] of Object.entries(row.cellValuesByColumnId)) {
      const column = columns.get(columnId);
      if (!column) throw new Error(`${source.slug}: row contains an unknown column ${columnId}`);
      const field = approvedColumns[column.name];
      if (field) snapshotRow[field] = cellValue(field, column, value);
    }
    return snapshotRow;
  });
  const expectedCount = expectedHistoryCounts[source.slug];
  if (expectedCount === undefined) throw new Error(`Unsupported history source: ${source.slug}`);
  if (rows.length !== expectedCount) throw new Error(`${source.slug}: expected ${expectedCount} records, received ${rows.length}`);
  return {
    slug: source.slug,
    label: source.label,
    sharedViewUrl: source.sharedViewUrl,
    applicationId: source.applicationId,
    tableId: source.tableId,
    viewId: source.viewId,
    rows,
  };
};
