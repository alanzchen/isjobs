import { describe, expect, it } from "vitest";

import { parseCarnegiePreparationArgs } from "./prepare-carnegie-2025.mjs";

describe("Carnegie preparation CLI", () => {
  it("defaults to a report and requires local workbook and university files", () => {
    expect(parseCarnegiePreparationArgs([
      "--workbook",
      "/tmp/carnegie.xlsx",
      "--universities",
      "/tmp/universities.json",
    ])).toMatchObject({
      workbookPath: "/tmp/carnegie.xlsx",
      universitiesPath: "/tmp/universities.json",
      format: "report",
    });
    expect(() => parseCarnegiePreparationArgs([])).toThrow("--workbook is required");
  });

  it("accepts only explicit dry-run output formats and rejects duplicate flags", () => {
    expect(parseCarnegiePreparationArgs([
      "--workbook", "/tmp/carnegie.xlsx",
      "--universities", "/tmp/universities.json",
      "--reviewed", "/tmp/reviewed.json",
      "--format", "migration",
    ])).toMatchObject({
      reviewedPath: "/tmp/reviewed.json",
      format: "migration",
    });
    expect(() => parseCarnegiePreparationArgs([
      "--workbook", "/tmp/one.xlsx",
      "--workbook", "/tmp/two.xlsx",
      "--universities", "/tmp/universities.json",
    ])).toThrow("--workbook may be specified only once");
    expect(() => parseCarnegiePreparationArgs([
      "--workbook", "/tmp/carnegie.xlsx",
      "--universities", "/tmp/universities.json",
      "--format", "report",
      "--format", "migration",
    ])).toThrow("--format may be specified only once");
    expect(() => parseCarnegiePreparationArgs([
      "--workbook", "/tmp/carnegie.xlsx",
      "--universities", "/tmp/universities.json",
      "--format", "apply",
    ])).toThrow("Unsupported output format apply");
  });
});
