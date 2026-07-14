import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import NewJobPage from "@/app/dashboard/jobs/new/page";
import { listUniversityOptions } from "@/lib/db/queries";

vi.mock("@/lib/db/queries", () => ({ listUniversityOptions: vi.fn() }));
vi.mock("@/components/job-submission-form", () => ({
  JobSubmissionForm: () => <div data-testid="job-submission-form" />,
}));

describe("dashboard NewJobPage", () => {
  it("describes immediate public publication with a private tracker option", async () => {
    vi.mocked(listUniversityOptions).mockResolvedValue([]);

    render(await NewJobPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByText(/published immediately/i)).toBeInTheDocument();
    expect(screen.queryByText(/moderation/i)).not.toBeInTheDocument();
    expect(screen.getByTestId("job-submission-form")).toBeInTheDocument();
  });
});
