import { after } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { publicArchiveUrl, scheduleJobSnapshot } from "@/lib/services/wayback";

vi.mock("next/server", () => ({ after: vi.fn() }));

const employer = "careers.example.edu";
const posting = `https://${employer}/job/Sample-Assistant-Professor/123456`;
const allowedHosts = new Set([employer, "www.higheredjobs.com"]);
const mtsuHost = "careers.mtsu.edu";
// Exact public employer detail page for posting 498729; the network test below mocks fetch.
const mtsuPosting = `https://${mtsuHost}/jobs/information-systems-and-analytics-tenure-track-faculty-murfreesboro-tennessee-tennessee-united-states`;

describe("Wayback posting URL", () => {
  it("retains the employer job path but drops known tracking and fragments", () => {
    expect(publicArchiveUrl(
      `${posting}/?utm_campaign=synthetic&utm_source=synthetic&applySourceOverride=synthetic#fragment`,
      allowedHosts,
    )).toBe(`${posting}/`);
  });

  it("accepts the reviewed MTSU posting only when its host is configured", () => {
    expect(publicArchiveUrl(mtsuPosting, allowedHosts)).toBeNull();
    expect(publicArchiveUrl(`${mtsuPosting}?utm_source=synthetic#details`, new Set([mtsuHost])))
      .toBe(mtsuPosting);
  });

  it.each([
    mtsuPosting.replace("https:", "http:"),
    mtsuPosting.replace(mtsuHost, `other.${mtsuHost}`),
    mtsuPosting.replace(mtsuHost, `member:synthetic@${mtsuHost}`),
    mtsuPosting.replace("/jobs/", "/apply/"),
    mtsuPosting.replace("/jobs/", "/jobs/private/"),
    mtsuPosting.replace("/jobs/information", "/jobs/%69nformation"),
    `${mtsuPosting}/application`,
    `${mtsuPosting}?token=synthetic`,
    `${mtsuPosting}?X-Amz-Signature=synthetic`,
    `${mtsuPosting}?unknown=synthetic`,
    `https://${mtsuHost}/jobs/${"x".repeat(60)}`,
    `https://${mtsuHost}/jobs/${"synthetic-hyphenated-secret-".repeat(3)}pending`,
  ])("does not expand the reviewed MTSU exception to %s", (source) => {
    expect(publicArchiveUrl(source, new Set([mtsuHost, `other.${mtsuHost}`]))).toBeNull();
  });

  it("only preserves a numeric public posting locator on known paths", () => {
    const higherEd = "https://www.higheredjobs.com/faculty/details.cfm";
    expect(publicArchiveUrl(`${higherEd}?jobcode=123&gclid=synthetic`, allowedHosts))
      .toBe(`${higherEd}?JobCode=123`);
    for (const query of ["", "?JobCode=abc", "?JobCode=123&JobCode=456", "?JobCode=123&token=synthetic"]) {
      expect(publicArchiveUrl(higherEd + query, allowedHosts)).toBeNull();
    }
    expect(publicArchiveUrl(`${posting}?JobCode=123`, allowedHosts)).toBeNull();
  });

  it.each([
    `https://other.${employer}/job/123`,
    `https://member:synthetic@${employer}/job/123`,
    `https://${employer}:8080/job/123`,
    `https://${employer}/oauth/job/123`,
    `https://${employer}/job/123/token/synthetic`,
    `https://${employer}/job/123?X-Amz-Signature=synthetic`,
    `https://${employer}/job/123?unknown=synthetic`,
    `https://${employer}/job/member%40example.edu`,
    `https://${employer}/job/%252fprivate%252fsynthetic`,
    "https://127.0.0.1/job/123",
    "https://work.internal/job/123",
    "https://[::1]/job/123",
    `ftp://${employer}/job/123`,
  ])("skips inadmissible source %s even if its host was configured", (source) => {
    const hosts = new Set([...allowedHosts, "127.0.0.1", "[::1]", "work.internal"]);
    expect(publicArchiveUrl(source, hosts)).toBeNull();
  });
});

describe("Wayback snapshot request", () => {
  const fetchMock = vi.fn();
  const schedule = vi.mocked(after);

  beforeEach(() => {
    schedule.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("WAYBACK_ACCESS_KEY", "synthetic-key");
    vi.stubEnv("WAYBACK_SECRET_KEY", "synthetic-secret");
    vi.stubEnv("WAYBACK_ALLOWED_HOSTS", employer);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function runScheduledRequest(): Promise<void> {
    expect(schedule).toHaveBeenCalledTimes(1);
    const work = schedule.mock.calls[0]?.[0];
    if (typeof work !== "function") throw new Error("Expected a deferred callback");
    await work();
  }

  it("only sends the original public posting URL, after the caller returns", async () => {
    fetchMock.mockResolvedValue(Response.json({ job_id: "synthetic-capture" }));
    scheduleJobSnapshot(`${posting}?utm_source=synthetic`);
    expect(fetchMock).not.toHaveBeenCalled();
    await runScheduledRequest();
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      "https://web.archive.org/save",
      expect.objectContaining({
        method: "POST",
        redirect: "error",
        headers: {
          Accept: "application/json",
          Authorization: "LOW synthetic-key:synthetic-secret",
        },
        body: expect.any(URLSearchParams),
        signal: expect.any(AbortSignal),
      }),
    );
    const options = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(Object.fromEntries(options.body as URLSearchParams)).toEqual({
      url: posting,
      if_not_archived_within: "0",
    });
  });

  it("submits the exact MTSU employer page once, without enabling other long paths", async () => {
    vi.stubEnv("WAYBACK_ALLOWED_HOSTS", mtsuHost);
    fetchMock.mockResolvedValue(Response.json({ job_id: "synthetic-capture" }));
    scheduleJobSnapshot(`${mtsuPosting}/application`);
    scheduleJobSnapshot(`${mtsuPosting}?ticket=synthetic`);
    scheduleJobSnapshot(`${mtsuPosting}?utm_source=synthetic#details`);
    expect(fetchMock).not.toHaveBeenCalled();
    await runScheduledRequest();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const options = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(Object.fromEntries(options.body as URLSearchParams)).toEqual({
      url: mtsuPosting,
      if_not_archived_within: "0",
    });
  });

  it("does not schedule unsafe, unconfigured, or missing sources", () => {
    scheduleJobSnapshot(undefined);
    scheduleJobSnapshot(`${posting}?auth=synthetic`);
    vi.stubEnv("WAYBACK_ALLOWED_HOSTS", "");
    scheduleJobSnapshot(posting);
    vi.stubEnv("WAYBACK_ALLOWED_HOSTS", employer);
    vi.stubEnv("WAYBACK_SECRET_KEY", "");
    scheduleJobSnapshot(posting);
    expect(schedule).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("handles archive failure without retrying or logging private contents", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock.mockRejectedValue(new Error("synthetic-token-must-not-appear"));
    scheduleJobSnapshot(posting);
    await expect(runScheduledRequest()).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledExactlyOnceWith("Wayback snapshot request failed");
  });

  it("does not fail the edit if the framework cannot schedule background work", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    schedule.mockImplementation(() => { throw new Error("No request context"); });
    expect(() => scheduleJobSnapshot(posting)).not.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledExactlyOnceWith("Wayback snapshot request could not be scheduled");
  });
});
