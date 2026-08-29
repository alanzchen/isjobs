import { describe, expect, it } from "vitest";

import {
  apiJobFiltersSchema,
  apiScopes,
  apiJobSlugSchema,
  apiTokenCreateSchema,
  applicationSchema,
  canModerateJobs,
  canManageUsers,
  canPublishJobDirectly,
  canonicalizeUrl,
  correctApplicationStatus,
  detectDuplicateJob,
  jobEditPatchSchema,
  jobEditSuggestionSchema,
  jobSuggestionReviewSchema,
  jobSubmissionSchema,
  jobTypes,
  safeReturnTo,
  nextApplicationStatus,
  slugifyJob,
  trackerApplicationCreateSchema,
} from "@/lib/domain";

describe("job publication permissions", () => {
  it("allows trusted submitters and moderators to publish jobs directly", () => {
    expect(canPublishJobDirectly("member")).toBe(false);
    expect(canPublishJobDirectly("trusted_submitter")).toBe(true);
    expect(canPublishJobDirectly("moderator")).toBe(true);
    expect(canPublishJobDirectly("admin")).toBe(true);
  });

  it("limits moderation to moderator and admin roles", () => {
    expect(canModerateJobs("member")).toBe(false);
    expect(canModerateJobs("trusted_submitter")).toBe(false);
    expect(canModerateJobs("moderator")).toBe(true);
    expect(canModerateJobs("admin")).toBe(true);
  });

  it("limits account management to admins", () => {
    expect(canManageUsers("member")).toBe(false);
    expect(canManageUsers("trusted_submitter")).toBe(false);
    expect(canManageUsers("moderator")).toBe(false);
    expect(canManageUsers("admin")).toBe(true);
  });
});

describe("job identity", () => {
  it("canonicalizes URLs for duplicate checks", () => {
    expect(canonicalizeUrl(" HTTPS://Example.edu/jobs/42/?utm_source=list#apply ")).toBe(
      "https://example.edu/jobs/42",
    );
  });

  it("preserves non-default ports while canonicalizing URLs", () => {
    expect(canonicalizeUrl("https://Example.edu:8443/jobs/42/?utm_source=list#apply")).toBe(
      "https://example.edu:8443/jobs/42",
    );
  });

  it("detects duplicate jobs by canonical URL first", () => {
    const existing = [
      {
        id: "job_1",
        seasonId: "season-2025",
        positionName: "Assistant Professor in IS",
        university: "Example University",
        schoolDepartment: "Information Systems",
        url: "https://example.edu/jobs/42",
      },
    ];

    expect(
      detectDuplicateJob(existing, {
        seasonId: "season-2025",
        positionName: "Different title",
        university: "Other University",
        schoolDepartment: "Other Department",
        url: "https://example.edu/jobs/42?utm_campaign=airtable",
      }),
    ).toEqual(existing[0]);
  });

  it("falls back to normalized title, university, and department when URL differs", () => {
    const existing = [
      {
        id: "job_1",
        seasonId: "season-2025",
        positionName: "Assistant Professor - Information Systems",
        university: "Example University",
        schoolDepartment: "School of Business",
        url: "https://example.edu/jobs/old",
      },
    ];

    expect(
      detectDuplicateJob(existing, {
        seasonId: "season-2025",
        positionName: " assistant professor information systems ",
        university: "EXAMPLE UNIVERSITY",
        schoolDepartment: "School   of   Business",
        url: "https://example.edu/jobs/new",
      }),
    ).toEqual(existing[0]);
  });

  it("does not match jobs from a different season", () => {
    const existing = [
      {
        id: "job_1",
        seasonId: "season-2025",
        positionName: "Assistant Professor in IS",
        university: "Example University",
        schoolDepartment: "Information Systems",
        url: "https://example.edu/jobs/42",
      },
    ];
    const candidate = {
      positionName: "Assistant Professor in IS",
      university: "Example University",
      schoolDepartment: "Information Systems",
      url: "https://example.edu/jobs/42",
    };

    expect(
      detectDuplicateJob(existing, { ...candidate, seasonId: "season-2026" }),
    ).toBeUndefined();
    expect(
      detectDuplicateJob(existing, { ...candidate, seasonId: "season-2025" }),
    ).toEqual(existing[0]);
  });

  it("creates readable stable job slugs", () => {
    expect(
      slugifyJob({
        positionName: "Assistant Professor in Information Systems",
        university: "University of Minnesota",
        id: "abc123",
      }),
    ).toBe("assistant-professor-in-information-systems-university-of-minnesota-abc123");
    expect(
      slugifyJob({
        positionName: "教授",
        university: "東京大学",
        id: "job_abc123",
      }),
    ).toBe("job_abc123");
  });

  it("accepts canonical job slugs and rejects unsafe path values", () => {
    expect(apiJobSlugSchema.parse("assistant-professor-example-university-job-1")).toBe(
      "assistant-professor-example-university-job-1",
    );
    expect(apiJobSlugSchema.parse("airtable_0123456789abcdef")).toBe(
      "airtable_0123456789abcdef",
    );
    expect(apiJobSlugSchema.safeParse("../private").success).toBe(false);
    expect(apiJobSlugSchema.safeParse("UPPERCASE").success).toBe(false);
    expect(apiJobSlugSchema.safeParse("double--separator").success).toBe(false);
    expect(apiJobSlugSchema.safeParse(" assistant-professor-job-1 ").success).toBe(false);
  });
});

describe("application lifecycle", () => {
  it("allows forward lifecycle moves and explicit withdrawal", () => {
    expect(nextApplicationStatus("saved", "applied")).toBe("applied");
    expect(nextApplicationStatus("interview", "offer")).toBe("offer");
    expect(nextApplicationStatus("interview", "withdrawn")).toBe("withdrawn");
  });

  it("rejects moving backwards after an application advances", () => {
    expect(() => nextApplicationStatus("interview", "applied")).toThrow(
      "Cannot move an application from interview back to applied",
    );
  });

  it("allows tracker correction moves without changing the strict lifecycle rule", () => {
    expect(correctApplicationStatus("interview", "applied")).toBe("applied");
    expect(correctApplicationStatus("accepted", "saved")).toBe("saved");
    expect(() => nextApplicationStatus("interview", "applied")).toThrow(
      "Cannot move an application from interview back to applied",
    );
  });
});

describe("form validation", () => {
  it("requires a four-digit season slug in job-search filters", () => {
    expect(apiJobFiltersSchema.parse({ seasonSlug: "2026" }).seasonSlug).toBe("2026");
    for (const seasonSlug of ["2026-27", "26", " 2026 ", "+2026", "abcd"]) {
      expect(apiJobFiltersSchema.safeParse({ seasonSlug }).success).toBe(false);
    }
  });

  it("validates bounded job-search pagination", () => {
    expect(apiJobFiltersSchema.parse({ limit: 250, offset: 500 })).toMatchObject({
      limit: 250,
      offset: 500,
    });
    expect(apiJobFiltersSchema.safeParse({ offset: -1 }).success).toBe(false);
    expect(apiJobFiltersSchema.safeParse({ offset: 10001 }).success).toBe(false);
  });

  it("accepts only Carnegie research filter values", () => {
    expect(apiJobFiltersSchema.parse({
      researchClassifications: ["r1", "r2", "rcu", "none", "unavailable"],
    }).researchClassifications).toEqual([
      "r1",
      "r2",
      "rcu",
      "none",
      "unavailable",
    ]);
    expect(apiJobFiltersSchema.safeParse({
      researchClassifications: ["teaching"],
    }).success).toBe(false);
    expect(apiJobFiltersSchema.shape.researchClassifications.description).toContain(
      "matched U.S. institutions",
    );
    expect(apiJobFiltersSchema.shape.researchClassifications.description).toContain(
      "non-U.S. or unmatched",
    );
  });

  it("supports a least-privilege published-job read scope", () => {
    expect(apiScopes).toEqual([
      "jobs:read",
      "jobs:write",
      "jobs:suggest",
      "jobs:edit",
      "tracker:read",
      "tracker:write",
    ]);
    expect(
      apiTokenCreateSchema.safeParse({
        name: "Read-only MCP client",
        scopes: ["jobs:read"],
        expiresInDays: 90,
      }).success,
    ).toBe(true);
  });

  it("validates strict evidence-backed job suggestions", () => {
    const suggestion = jobEditSuggestionSchema.parse({
      changes: {
        university: "Example University",
        postedOn: "2026-07-15",
      },
      rationale: "The official employer page identifies both values.",
      evidence: [
        {
          url: "https://example.edu/jobs/42",
          title: "Official employer posting",
        },
      ],
      confidence: 0.94,
      externalId: "audit-example-42-v1",
    });

    expect(suggestion).toMatchObject({
      changes: {
        university: "Example University",
        postedOn: "2026-07-15",
      },
      evidence: [{ quote: "" }],
      confidence: 0.94,
    });
  });

  it("rejects empty, internal, unsupported, and unsafe suggestion data", () => {
    const base = {
      rationale: "Evidence-backed correction.",
      evidence: [
        {
          url: "https://example.edu/jobs/42",
          title: "Official employer posting",
        },
      ],
    };

    expect(
      jobEditSuggestionSchema.safeParse({ ...base, changes: {} }).success,
    ).toBe(false);
    for (const changes of [
      { seasonId: "550e8400-e29b-41d4-a716-446655440001" },
      { universityId: "550e8400-e29b-41d4-a716-446655440002" },
      { status: "published" },
      { submittedBy: "550e8400-e29b-41d4-a716-446655440003" },
    ]) {
      expect(
        jobEditSuggestionSchema.safeParse({ ...base, changes }).success,
      ).toBe(false);
    }
    expect(
      jobEditSuggestionSchema.safeParse({
        ...base,
        changes: { url: "javascript:alert(1)" },
      }).success,
    ).toBe(false);
    expect(
      jobEditSuggestionSchema.safeParse({
        ...base,
        changes: { postedOn: "2026-07-15" },
        evidence: [],
      }).success,
    ).toBe(false);
    expect(
      jobEditSuggestionSchema.safeParse({
        ...base,
        changes: { postedOn: "2026-07-15" },
        confidence: 1.01,
      }).success,
    ).toBe(false);
  });

  it("validates accept and decline suggestion decisions", () => {
    const suggestionId = "550e8400-e29b-41d4-a716-446655440000";
    expect(
      jobSuggestionReviewSchema.parse({
        suggestionId,
        decision: "accept",
        fields: ["university", "region"],
      }),
    ).toEqual({
      suggestionId,
      decision: "accept",
      fields: ["university", "region"],
    });
    expect(
      jobSuggestionReviewSchema.parse({
        suggestionId,
        decision: "decline",
        reason: "insufficient_evidence",
      }),
    ).toEqual({
      suggestionId,
      decision: "decline",
      reason: "insufficient_evidence",
      note: "",
    });
    expect(
      jobSuggestionReviewSchema.safeParse({
        suggestionId,
        decision: "accept",
        fields: ["deadline", "deadline"],
      }).success,
    ).toBe(false);
  });

  it.each(["javascript:alert(1)", "data:text/html,hello", "ftp://example.edu/job"])(
    "rejects non-HTTP job URL %s",
    (url) => {
      expect(
        jobSubmissionSchema.safeParse({
          positionName: "Assistant Professor",
          university: "Example University",
          url,
          type: ["Assistant Professor"],
          tenureTrack: "tenure_track",
          region: "North America",
        }).success,
      ).toBe(false);
    },
  );

  it("accepts an optional HTTP application URL and rejects unsafe schemes", () => {
    const input = {
      positionName: "Assistant Professor",
      university: "Example University",
      url: "https://example.edu/job",
      type: ["Assistant Professor"],
      tenureTrack: "tenure_track",
      region: "North America",
    } as const;

    expect(jobSubmissionSchema.parse(input).applicationUrl).toBe("");
    expect(
      jobSubmissionSchema.parse({
        ...input,
        applicationUrl: "https://apply.example.edu/job",
      }).applicationUrl,
    ).toBe("https://apply.example.edu/job");
    expect(
      jobSubmissionSchema.safeParse({ ...input, applicationUrl: "javascript:alert(1)" }).success,
    ).toBe(false);
  });

  it("rejects malformed IDs and impossible calendar dates", () => {
    expect(
      applicationSchema.safeParse({
        jobId: "not-a-uuid",
        status: "applied",
        priority: "high",
        deadline: "2026-02-31",
      }).success,
    ).toBe(false);
  });

  it("accepts only safe same-origin relative return paths", () => {
    expect(safeReturnTo("/jobs/example?tracked=1")).toBe("/jobs/example?tracked=1");
    expect(safeReturnTo("//evil.example/path")).toBe("/dashboard");
    expect(safeReturnTo("https://evil.example/path")).toBe("/dashboard");
    expect(safeReturnTo("/\\evil.example/path")).toBe("/dashboard");
  });

  it("models open-rank roles as Assistant and Associate multi-selects", () => {
    expect(jobTypes).not.toContain("Open Rank");

    expect(
      jobSubmissionSchema.safeParse({
        positionName: "Open Rank Faculty Position in Cybersecurity",
        university: "Example University",
        url: "https://example.edu/job",
        type: ["Assistant Professor", "Associate Professor"],
        tenureTrack: "tenure_track",
        region: "North America",
      }).success,
    ).toBe(true);

    expect(
      jobSubmissionSchema.safeParse({
        positionName: "Open Rank Faculty Position in Cybersecurity",
        university: "Example University",
        url: "https://example.edu/job",
        type: ["Open Rank"],
        tenureTrack: "tenure_track",
        region: "North America",
      }).success,
    ).toBe(false);
  });

  it("accepts the fields from the current public Airtable submission form", () => {
    const result = jobSubmissionSchema.safeParse({
      positionName: "Assistant Professor in Information Systems",
      university: "University of Minnesota",
      schoolDepartment: "Carlson School of Management, Information & Decision Sciences",
      url: "https://example.edu/job",
      type: ["Assistant Professor"],
      tenureTrack: "tenure_track",
      deadline: "2026-10-01",
      postedOn: "2026-07-15",
      region: "North America",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.postedOn).toBe("2026-07-15");
      expect(result.data.applicationUrl).toBe("");
    }
  });

  it("defaults an omitted job-posted date and rejects impossible dates", () => {
    const input = {
      positionName: "Assistant Professor in Information Systems",
      university: "Example University",
      url: "https://example.edu/job",
      type: ["Assistant Professor"],
      tenureTrack: "tenure_track",
      region: "North America",
    };

    expect(jobSubmissionSchema.parse(input).postedOn).toBe("");
    expect(jobSubmissionSchema.parse(input).deadlineIsPriority).toBe(false);
    expect(jobSubmissionSchema.safeParse({ ...input, postedOn: "2026-02-31" }).success).toBe(false);
  });

  it("requires a date for a priority deadline", () => {
    const input = {
      positionName: "Assistant Professor in Information Systems",
      university: "Example University",
      url: "https://example.edu/job",
      type: ["Assistant Professor"],
      tenureTrack: "tenure_track",
      region: "North America",
    } as const;

    expect(
      jobSubmissionSchema.safeParse({
        ...input,
        deadline: "2026-10-01",
        deadlineIsPriority: true,
      }).success,
    ).toBe(true);
    expect(
      jobSubmissionSchema.safeParse({
        ...input,
        deadline: "",
        deadlineIsPriority: true,
      }).success,
    ).toBe(false);
  });

  it("rejects unknown submission fields and duplicate job types", () => {
    const base = {
      positionName: "Assistant Professor in Information Systems",
      university: "Example University",
      url: "https://example.edu/job",
      tenureTrack: "tenure_track",
      region: "North America",
    };

    expect(
      jobSubmissionSchema.safeParse({
        ...base,
        type: ["Assistant Professor", "Assistant Professor"],
      }).success,
    ).toBe(false);
    expect(
      jobSubmissionSchema.safeParse({
        ...base,
        type: ["Assistant Professor"],
        unexpected: "must not be stripped",
      }).success,
    ).toBe(false);
  });

  it("accepts partial job edits but rejects empty or unknown patches", () => {
    expect(jobEditPatchSchema.parse({ deadline: "2026-11-01" })).toEqual({
      deadline: "2026-11-01",
    });
    expect(jobEditPatchSchema.parse({ deadlineIsPriority: true })).toEqual({
      deadlineIsPriority: true,
    });
    expect(
      jobEditPatchSchema.safeParse({ deadline: "", deadlineIsPriority: true }).success,
    ).toBe(false);
    expect(jobEditPatchSchema.safeParse({}).success).toBe(false);
    expect(jobEditPatchSchema.safeParse({ status: "archived" }).success).toBe(false);
    expect(jobEditPatchSchema.safeParse({ seasonId: "" }).success).toBe(false);
    expect(jobEditPatchSchema.parse({ seasonSlug: "2027" })).toEqual({ seasonSlug: "2027" });
    expect(jobEditPatchSchema.safeParse({ seasonSlug: "2027-28" }).success).toBe(false);
    expect(
      jobEditPatchSchema.safeParse({
        seasonId: "550e8400-e29b-41d4-a716-446655440100",
        seasonSlug: "2027",
      }).success,
    ).toBe(false);
    expect(jobEditPatchSchema.safeParse({ universityId: "" }).success).toBe(false);
    expect(jobEditPatchSchema.parse({ applicationUrl: "" })).toEqual({ applicationUrl: "" });
    expect(
      jobEditPatchSchema.safeParse({ applicationUrl: "ftp://example.edu/apply" }).success,
    ).toBe(false);
  });

  it("requires exactly one tracker opportunity source", () => {
    const jobId = "550e8400-e29b-41d4-a716-446655440000";
    expect(trackerApplicationCreateSchema.safeParse({ jobId }).success).toBe(true);
    expect(trackerApplicationCreateSchema.safeParse({ externalTitle: "External role" }).success).toBe(true);
    expect(
      trackerApplicationCreateSchema.safeParse({
        externalTitle: "External role",
        seasonSlug: "2026",
      }).success,
    ).toBe(true);
    expect(
      trackerApplicationCreateSchema.safeParse({
        externalTitle: "External role",
        seasonSlug: "2026-27",
      }).success,
    ).toBe(false);
    expect(
      trackerApplicationCreateSchema.safeParse({ jobId, seasonSlug: "2026" }).success,
    ).toBe(false);
    expect(
      trackerApplicationCreateSchema.safeParse({
        externalTitle: "External role",
        seasonId: "550e8400-e29b-41d4-a716-446655440100",
      }).success,
    ).toBe(false);
    expect(
      trackerApplicationCreateSchema.safeParse({ jobId, externalTitle: "Private title" }).success,
    ).toBe(false);
    expect(trackerApplicationCreateSchema.safeParse({}).success).toBe(false);
  });

  it("requires enough application tracker detail to be useful", () => {
    const result = applicationSchema.safeParse({
      seasonId: "550e8400-e29b-41d4-a716-446655440100",
      jobId: "550e8400-e29b-41d4-a716-446655440000",
      status: "applied",
      priority: "high",
      deadline: "2026-10-01",
      notes: "Need recommendation letters ready.",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.seasonId).toBe("550e8400-e29b-41d4-a716-446655440100");
    }
  });
});
