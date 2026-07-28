import { describe, expect, it } from "vitest";

import {
  classifySuggestionField,
  createSuggestionContentHash,
  createSuggestionRequestHash,
  expandSuggestionFieldSelection,
  formatPublicJobEditValue,
  getPublicJobEditValues,
  jobSuggestionFieldLabels,
  jobSuggestionFields,
  publicJobEditValuesEqual,
  suggestionDependencyGroup,
  type PublicJobEditValueSource,
} from "@/lib/job-suggestions";

describe("job suggestion fields", () => {
  it("keeps one ordered public-field allowlist and complete labels", () => {
    expect(jobSuggestionFields).toEqual([
      "positionName",
      "university",
      "schoolDepartment",
      "url",
      "applicationUrl",
      "type",
      "tenureTrack",
      "deadline",
      "deadlineIsPriority",
      "postedOn",
      "region",
      "seasonSlug",
    ]);
    expect(Object.keys(jobSuggestionFieldLabels)).toEqual(
      expect.arrayContaining([...jobSuggestionFields]),
    );
  });

  it("classifies ready, already-current, and conflicting fields", () => {
    expect(
      classifySuggestionField(
        "2026-10-01",
        "2026-10-01",
        "2026-11-01",
        "deadline",
      ),
    ).toBe("ready");
    expect(
      classifySuggestionField(
        "2026-10-01",
        "2026-11-01",
        "2026-11-01",
        "deadline",
      ),
    ).toBe("already_current");
    expect(
      classifySuggestionField(
        "2026-10-01",
        "2026-10-15",
        "2026-11-01",
        "deadline",
      ),
    ).toBe("conflict");
  });

  it("normalizes blanks, dates, and job-type ordering for equality", () => {
    expect(publicJobEditValuesEqual("", null)).toBe(true);
    expect(
      publicJobEditValuesEqual(
        "2026-07-15T00:00:00.000Z",
        "2026-07-15",
        "postedOn",
      ),
    ).toBe(true);
    expect(
      publicJobEditValuesEqual(
        ["Associate Professor", "Assistant Professor"],
        ["Assistant Professor", "Associate Professor"],
        "type",
      ),
    ).toBe(true);
  });

  it("expands only dependency members present in the proposal", () => {
    expect(suggestionDependencyGroup("university")).toBe("university");
    expect(suggestionDependencyGroup("deadlineIsPriority")).toBe("deadline");
    expect(suggestionDependencyGroup("positionName")).toBeUndefined();
    expect(
      expandSuggestionFieldSelection(
        ["university", "deadlineIsPriority"],
        ["university", "region", "deadline", "deadlineIsPriority", "url"],
      ),
    ).toEqual([
      "university",
      "deadline",
      "deadlineIsPriority",
      "region",
    ]);
  });

  it("takes defensive snapshots of selected public values", () => {
    const source = makePublicJobValues();
    const snapshot = getPublicJobEditValues(source, [
      "positionName",
      "type",
      "deadlineIsPriority",
    ]);

    expect(snapshot).toEqual({
      positionName: "Assistant Professor",
      type: ["Assistant Professor"],
      deadlineIsPriority: false,
    });
    source.type.push("Associate Professor");
    expect(snapshot.type).toEqual(["Assistant Professor"]);
  });

  it("formats public values consistently for review and edit history", () => {
    expect(formatPublicJobEditValue("deadline", "")).toBe("Not specified");
    expect(formatPublicJobEditValue("postedOn", "2026-07-15")).toBe(
      "Jul 15, 2026",
    );
    expect(formatPublicJobEditValue("deadlineIsPriority", true)).toBe(
      "Priority, then rolling",
    );
    expect(formatPublicJobEditValue("tenureTrack", "non_tenure_track")).toBe(
      "Non Tenure Track",
    );
  });
});

describe("job suggestion hashes", () => {
  it("creates a stable semantic content hash", async () => {
    const left = await createSuggestionContentHash({
      jobId: "550e8400-e29b-41d4-a716-446655440000",
      proposedChanges: {
        deadline: "2026-11-01",
        type: ["Associate Professor", "Assistant Professor"],
      },
    });
    const right = await createSuggestionContentHash({
      jobId: "550e8400-e29b-41d4-a716-446655440000",
      proposedChanges: {
        type: ["Assistant Professor", "Associate Professor"],
        deadline: "2026-11-01T00:00:00.000Z",
      },
    });

    expect(left).toMatch(/^[a-f0-9]{64}$/);
    expect(right).toBe(left);
  });

  it("uses rationale, evidence, and confidence in the request hash", async () => {
    const input = {
      jobId: "550e8400-e29b-41d4-a716-446655440000",
      proposedChanges: { postedOn: "2026-07-15" },
      rationale: "The employer page gives the original posting date.",
      evidence: [
        {
          url: "https://example.edu/jobs/42",
          title: "Official employer posting",
          quote: "Posted July 15, 2026.",
        },
      ],
      confidence: 0.9,
    } as const;

    const original = await createSuggestionRequestHash(input);
    const changedRationale = await createSuggestionRequestHash({
      ...input,
      rationale: "A different rationale.",
    });
    const changedEvidence = await createSuggestionRequestHash({
      ...input,
      evidence: [{ ...input.evidence[0], quote: "Different supporting text." }],
    });

    expect(original).toMatch(/^[a-f0-9]{64}$/);
    expect(changedRationale).not.toBe(original);
    expect(changedEvidence).not.toBe(original);
  });
});

function makePublicJobValues(): PublicJobEditValueSource {
  return {
    positionName: "Assistant Professor",
    university: "Example University",
    schoolDepartment: "Information Systems",
    url: "https://example.edu/jobs/42",
    applicationUrl: "",
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    deadlineIsPriority: false,
    postedOn: "2026-07-15",
    region: "North America",
    seasonSlug: "2026",
  };
}
