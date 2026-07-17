import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { JobUrlFields } from "@/components/job-url-fields";

describe("JobUrlFields", () => {
  it("renders accessible original and optional application URL validation", () => {
    const { container } = render(
      <JobUrlFields
        defaultOriginalUrl="https://example.edu/posting"
        defaultApplicationUrl="not-a-url"
        defaultApplicationUrlSameAsOriginal={false}
        originalUrlError="A valid original URL is required"
        applicationUrlError="A valid application URL is required"
      />,
    );

    const originalUrl = screen.getByRole("textbox", { name: "Original post URL" });
    const applicationUrl = screen.getByRole("textbox", { name: "Application URL (optional)" });

    expect(originalUrl).toBeRequired();
    expect(originalUrl).toHaveAttribute("aria-invalid", "true");
    expect(originalUrl).toHaveAccessibleDescription("A valid original URL is required");
    const requiredMarker = container.querySelector("label[for='url'] span[aria-hidden='true']");
    expect(requiredMarker).toHaveTextContent("*");
    expect(requiredMarker).toHaveClass("text-destructive");
    expect(applicationUrl).not.toBeRequired();
    expect(applicationUrl).toHaveAttribute("aria-invalid", "true");
    expect(applicationUrl).toHaveAccessibleDescription(
      "Link directly to the employer's application form, if available. A valid application URL is required",
    );
    expect(applicationUrl).toHaveAttribute("name", "applicationUrl");
    expect(applicationUrl).toHaveAttribute("maxlength", "2048");
  });

  it("uses the original URL while checked and restores a distinct application URL", () => {
    render(
      <JobUrlFields
        defaultOriginalUrl="https://example.edu/posting"
        defaultApplicationUrl="https://apply.example.edu/start"
        defaultApplicationUrlSameAsOriginal={false}
      />,
    );

    const originalUrl = screen.getByRole("textbox", { name: "Original post URL" });
    const applicationUrl = screen.getByRole("textbox", { name: "Application URL (optional)" });
    const sameAsOriginal = screen.getByRole("checkbox", {
      name: "Application URL is the same as the original post URL",
    });

    expect(sameAsOriginal).not.toBeChecked();
    expect(sameAsOriginal).toHaveAttribute("name", "applicationUrlSameAsOriginal");
    expect(sameAsOriginal).toHaveAttribute("value", "true");
    expect(applicationUrl).toHaveValue("https://apply.example.edu/start");

    fireEvent.change(applicationUrl, {
      target: { value: "https://apply.example.edu/revised" },
    });
    fireEvent.click(sameAsOriginal);

    expect(sameAsOriginal).toBeChecked();
    expect(applicationUrl).toBeDisabled();
    expect(applicationUrl).toHaveValue("https://example.edu/posting");
    expect(
      screen.getByText("The original post URL will be used for applications."),
    ).toBeInTheDocument();

    fireEvent.change(originalUrl, {
      target: { value: "https://example.edu/new-posting" },
    });
    expect(applicationUrl).toHaveValue("https://example.edu/new-posting");

    fireEvent.click(sameAsOriginal);
    expect(sameAsOriginal).not.toBeChecked();
    expect(applicationUrl).toBeEnabled();
    expect(applicationUrl).toHaveValue("https://apply.example.edu/revised");
  });

  it("defaults to the asserted same-URL state", () => {
    render(
      <JobUrlFields
        idPrefix="edit"
        defaultOriginalUrl="https://example.edu/posting"
        defaultApplicationUrl="https://example.edu/posting"
        defaultApplicationUrlSameAsOriginal
      />,
    );

    expect(
      screen.getByRole("checkbox", {
        name: "Application URL is the same as the original post URL",
      }),
    ).toBeChecked();
    expect(screen.getByRole("textbox", { name: "Application URL (optional)" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Original post URL" })).toHaveAttribute(
      "id",
      "edit-url",
    );
  });
});
