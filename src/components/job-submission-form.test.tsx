import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { JobSubmissionForm } from "@/components/job-submission-form";
import type { JobSubmissionActionState } from "@/lib/job-submission-state";
import type { UniversityOption } from "@/lib/universities";

const universityOptions: UniversityOption[] = [{
  id: "university_1",
  name: "University of Minnesota",
  city: "Minneapolis",
  stateProvince: "Minnesota",
  country: "United States",
  region: "North America",
}, {
  id: "university_2",
  name: "University of Oxford",
  city: "Oxford",
  stateProvince: "",
  country: "United Kingdom",
  region: "Europe",
}];

const errorState: JobSubmissionActionState = {
  status: "error",
  message: "Check the highlighted fields and try again.",
  fieldErrors: {
    applicationUrl: "Only HTTP and HTTPS URLs are allowed",
    positionName: "Position name is required",
    postedOn: "Enter a valid date in YYYY-MM-DD format",
    type: "Select at least one job type",
  },
  values: {
    positionName: "A",
    university: "Example University",
    schoolDepartment: "Information Systems",
    url: "https://example.edu/jobs/1",
    applicationUrl: "javascript:alert(1)",
    applicationUrlSameAsOriginal: false,
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    deadlineIsPriority: false,
    postedOn: "2026-07-15",
    region: "North America",
    submitterAnonymous: true,
    keepPrivate: false,
  },
};

describe("JobSubmissionForm", () => {
  it("posts and explains the selected season for a private tracker entry", () => {
    const { container } = render(
      <JobSubmissionForm
        defaultPrivate
        trackerSeason={{ slug: "2025", name: "2025-26 Job Market" }}
      />,
    );

    expect(container.querySelector("input[name='trackerSeasonSlug']")).toHaveValue("2025");
    expect(screen.getByText("Private tracker season")).toBeInTheDocument();
    expect(screen.getByText("2025-26 Job Market")).toBeInTheDocument();
    expect(screen.getByText(/saved only to this season's private tracker/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Keep private/)).toBeChecked();
  });

  it("keeps the private tracker season notice in sync with the live visibility choice", () => {
    render(
      <JobSubmissionForm
        trackerSeason={{ slug: "2025", name: "2025-26 Job Market" }}
      />,
    );

    const keepPrivate = screen.getByLabelText(/Keep private/);
    expect(keepPrivate).not.toBeChecked();
    expect(screen.queryByText("Private tracker season")).not.toBeInTheDocument();

    fireEvent.click(keepPrivate);

    expect(keepPrivate).toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent("2025-26 Job Market");

    fireEvent.click(keepPrivate);

    expect(keepPrivate).not.toBeChecked();
    expect(screen.queryByText("Private tracker season")).not.toBeInTheDocument();
  });

  it("shows immediate public mode and sign-in-gated private tracking to guests", () => {
    render(<JobSubmissionForm publicSubmission signedIn={false} />);

    expect(screen.getByDisplayValue("public_immediate")).toHaveAttribute(
      "name",
      "submissionMode",
    );
    const optionsToggle = screen.getByRole("button", { name: /Submission options/ });
    expect(optionsToggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/sign-in?returnTo=%2Fjobs%2Fnew",
    );
    expect(screen.queryByRole("checkbox", { name: /Get recognition/ })).not.toBeInTheDocument();

    fireEvent.click(optionsToggle);

    expect(optionsToggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/public credit and add this contribution/i)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Get recognition/ })).toBeDisabled();
    expect(screen.getByLabelText(/Keep private/)).toBeDisabled();
    expect(screen.getByText(/Sign in required/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Submit anonymously/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Sign in to receive public credit/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/for moderation/i)).not.toBeInTheDocument();
  });

  it("renders every signed-out submission option with a checkbox", () => {
    render(<JobSubmissionForm publicSubmission signedIn={false} />);

    fireEvent.click(screen.getByRole("button", { name: /Submission options/ }));

    const submissionOptions = screen.getByRole("group", { name: "Submission options" });
    const optionCheckboxes = within(submissionOptions).getAllByRole("checkbox");

    expect(optionCheckboxes).toHaveLength(2);
    expect(
      within(submissionOptions).getByRole("checkbox", { name: /Get recognition/ }),
    ).toBeDisabled();
    expect(
      within(submissionOptions).getByRole("checkbox", { name: /Keep private/ }),
    ).toBeDisabled();
    expect(within(submissionOptions).queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
  });

  it("enables recognition, anonymity, and private tracking for signed-in public users", () => {
    render(<JobSubmissionForm publicSubmission signedIn />);

    expect(screen.getByLabelText(/Keep private/)).toBeEnabled();
    expect(screen.getByLabelText(/Submit anonymously/)).toBeInTheDocument();
    expect(
      screen.getByText("Public submissions appear immediately unless you save one privately."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Public submissions appear immediately.")).not.toBeInTheDocument();
  });

  it("top-aligns institution fields when university guidance wraps", () => {
    render(<JobSubmissionForm publicSubmission signedIn={false} />);

    const institutionRow = screen.getByLabelText(/University/).closest(".grid.items-start");
    expect(institutionRow).toHaveClass("items-start");
  });

  it("marks Type as required without changing the fieldset's accessible name", () => {
    const { container } = render(<JobSubmissionForm />);

    expect(screen.getByRole("group", { name: "Type" })).toBeInTheDocument();
    const requiredMarker = container.querySelector("legend span[aria-hidden='true']");
    expect(requiredMarker).toHaveTextContent("*");
    expect(requiredMarker).toHaveClass("text-destructive");
  });

  it("keeps Field required markers decorative while preserving native constraints", () => {
    const { container } = render(<JobSubmissionForm />);

    const requiredFields = [
      screen.getByRole("textbox", { name: "Position name" }),
      screen.getByRole("combobox", { name: "University" }),
      screen.getByRole("combobox", { name: "Tenure track" }),
      screen.getByRole("combobox", { name: "Region" }),
    ];

    for (const field of requiredFields) {
      expect(field).toBeRequired();
    }

    for (const field of requiredFields) {
      const marker = container.querySelector(
        `label[for='${field.id}'] span[aria-hidden='true']`,
      );
      expect(marker).toHaveTextContent("*");
      expect(marker).toHaveClass("text-destructive");
    }
  });

  it("top-aligns metadata fields when job-posted guidance wraps", () => {
    render(<JobSubmissionForm />);

    const metadataRow = screen.getByLabelText(/Tenure track/).closest(".grid.items-start");
    expect(metadataRow).toHaveClass("items-start", "lg:grid-cols-4");
  });

  it("restores the priority deadline policy in the compact deadline header", () => {
    const { container } = render(
      <JobSubmissionForm
        initialState={{
          ...errorState,
          status: "idle",
          message: "",
          fieldErrors: {},
          values: {
            ...errorState.values,
            deadlineIsPriority: true,
          },
        }}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Deadline policy: Priority, then rolling" }),
    ).toBeInTheDocument();
    expect(container.querySelector("input[name='deadlineIsPriority']")).toHaveValue("true");
  });

  it("stretches submission option cards to equal grid-row height", () => {
    render(<JobSubmissionForm publicSubmission signedIn />);

    for (const option of [/Submit anonymously/, /Keep private/]) {
      const label = screen.getByLabelText(option).closest("label");
      expect(label?.firstElementChild).toHaveClass("h-full");
    }
  });

  it("renders recoverable field errors and preserves safe values", () => {
    render(<JobSubmissionForm initialState={errorState} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Check the highlighted fields");
    expect(screen.getByLabelText(/Position name/)).toHaveValue("A");
    expect(screen.getByLabelText(/Position name/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("textbox", { name: "Application URL (optional)" })).toHaveValue(
      "javascript:alert(1)",
    );
    expect(screen.getByRole("textbox", { name: "Application URL (optional)" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(
      screen.getByRole("checkbox", {
        name: "Application URL is the same as the original post URL",
      }),
    ).not.toBeChecked();
    expect(screen.getByLabelText("Job posted")).toHaveValue("2026-07-15");
    expect(screen.getByLabelText("Job posted")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("group", { name: "Type" })).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Assistant Professor")).toBeChecked();
    expect(screen.getByLabelText(/Submit anonymously/)).toBeChecked();
    expect(
      screen.getByText("Public jobs appear immediately. Keep private saves only to your tracker."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/submit to review/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/for moderation/i)).not.toBeInTheDocument();
  });

  it("aligns basic browser constraints with the server schema", () => {
    render(<JobSubmissionForm />);

    expect(screen.getByLabelText(/Position name/)).toHaveAttribute("minlength", "3");
    expect(screen.getByLabelText(/University/)).toHaveAttribute("minlength", "2");
    expect(screen.getByRole("textbox", { name: /Original post URL/ })).toBeRequired();
    expect(screen.getByRole("textbox", { name: /Original post URL/ })).toHaveAttribute(
      "maxlength",
      "2048",
    );
    expect(screen.getByRole("textbox", { name: "Application URL (optional)" })).not.toBeRequired();
    expect(screen.getByRole("textbox", { name: "Application URL (optional)" })).toHaveAttribute(
      "maxlength",
      "2048",
    );
    expect(screen.getByLabelText("Job posted")).toHaveAttribute("type", "date");
    expect(screen.getByText(/Date shown on the employer's original posting/i)).toBeInTheDocument();
  });

  it("avoids iOS WebKit's padded full-width date input overflow", () => {
    render(<JobSubmissionForm />);

    for (const dateInput of [screen.getByLabelText("Job posted"), screen.getByLabelText(/Deadline/)]) {
      expect(dateInput).toHaveClass("min-w-0", "p-0");
      expect(dateInput).not.toHaveClass("px-3", "py-1");
      expect(dateInput.parentElement).toHaveClass("h-9", "overflow-hidden", "px-3", "py-1");
    }
  });

  it("uses the accessible async university combobox instead of a native datalist", () => {
    const { container } = render(<JobSubmissionForm universities={universityOptions} />);

    const university = screen.getByRole("combobox", { name: /University/ });
    expect(university).toHaveAttribute("name", "university");
    expect(university).toHaveAttribute("aria-autocomplete", "list");
    expect(university).toBeRequired();
    expect(university).toHaveAttribute("minlength", "2");
    expect(university).toHaveAttribute("maxlength", "200");
    expect(university).toHaveAttribute("aria-describedby", "university-guidance");
    expect(container.querySelector("datalist")).not.toBeInTheDocument();
  });

  it("locks an inferred region until the university text changes", () => {
    const { container } = render(<JobSubmissionForm universities={universityOptions} />);

    const university = screen.getByRole("combobox", { name: /University/ });
    const region = screen.getByRole("combobox", { name: "Region" });
    expect(region).toHaveValue("North America");

    fireEvent.focus(university);
    fireEvent.pointerDown(screen.getByRole("option", { name: /University of Oxford/i }));

    expect(university).toHaveValue("University of Oxford");
    expect(region).toHaveValue("Europe");
    expect(region).toBeDisabled();
    expect(screen.getByRole("button", { name: "Region locked" })).toHaveAttribute(
      "aria-describedby",
      screen.getByRole("tooltip").id,
    );
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "Set automatically from the university directory.",
    );
    expect(container.querySelector("input[type='hidden'][name='region']")).toHaveValue("Europe");
    expect(new FormData(university.closest("form") ?? undefined).getAll("region")).toEqual(["Europe"]);

    fireEvent.change(university, { target: { value: "N" } });
    expect(region).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Region locked" })).not.toBeInTheDocument();
    fireEvent.change(region, { target: { value: "Asia" } });

    expect(region).toHaveValue("Asia");
  });

  it("ignores unsupported regions returned with university options", () => {
    const invalidUniversity = {
      ...universityOptions[1],
      id: "university_invalid_region",
      region: "Unknown",
    } as unknown as UniversityOption;
    render(<JobSubmissionForm universities={[invalidUniversity]} />);

    fireEvent.focus(screen.getByRole("combobox", { name: /University/ }));
    fireEvent.pointerDown(screen.getByRole("option", { name: /University of Oxford/i }));

    expect(screen.getByRole("combobox", { name: "Region" })).toBeEnabled();
    expect(screen.getByRole("combobox", { name: "Region" })).toHaveValue("North America");
    expect(screen.queryByRole("button", { name: "Region locked" })).not.toBeInTheDocument();
  });
});
