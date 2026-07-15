import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { NewPublicJobPageContent } from "@/app/jobs/new/page";
import { getCurrentUser } from "@/lib/auth";
import { listPublicUniversityOptions } from "@/lib/public-data";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/public-data", () => ({
  deferPublicDataToRequestWhenDatabaseUnavailable: vi.fn(async () => undefined),
  listPublicUniversityOptions: vi.fn(),
}));
vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));
vi.mock("@/components/job-submission-form", () => ({
  JobSubmissionForm: ({ publicSubmission, signedIn }: { publicSubmission: boolean; signedIn: boolean }) => (
    <div
      data-testid="job-submission-form"
      data-public-submission={String(publicSubmission)}
      data-signed-in={String(signedIn)}
    />
  ),
}));

describe("NewPublicJobPage", () => {
  it("renders the immediate public form without requiring a session", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(undefined);
    vi.mocked(listPublicUniversityOptions).mockResolvedValue([]);

    render(await NewPublicJobPageContent());

    expect(screen.getByRole("heading", { name: "Submit a job" })).toBeInTheDocument();
    expect(screen.getByText(/published immediately/i)).toBeInTheDocument();
    expect(screen.getByTestId("job-submission-form")).toHaveAttribute(
      "data-public-submission",
      "true",
    );
    expect(screen.getByTestId("job-submission-form")).toHaveAttribute(
      "data-signed-in",
      "false",
    );
  });
});
