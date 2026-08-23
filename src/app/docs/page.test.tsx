import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import DocsPage, { metadata } from "@/app/docs/page";

describe("DocsPage", () => {
  it("guides candidates through the site in the order they need it", () => {
    render(<DocsPage />);

    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(
      screen.getByRole("heading", { level: 1, name: "How to use IS Jobs" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "What do you need help with?" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Find jobs that fit your search" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Keep your search organized" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Add or correct a listing" }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { level: 3, name: "How would you like to add a job?" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Start with one question: is the opening already listed/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 4, name: "Add it from the public listing" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 4, name: "Keep it only in your tracker" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Browse public jobs/i })).toHaveAttribute(
      "href",
      "/jobs",
    );
    for (const link of screen.getAllByRole("link", { name: /Add a private job/i })) {
      expect(link).toHaveAttribute("href", "/dashboard/jobs/new?private=true");
    }
    expect(screen.getByRole("link", { name: /Add it to the community list/i })).toHaveAttribute(
      "href",
      "#contribute",
    );

    expect(screen.getByText("Your tracker is not public")).toBeInTheDocument();
    expect(screen.getByText(/Then update it as your search changes/i)).toBeInTheDocument();
    expect(screen.getByText(/does not send alerts/i)).toBeInTheDocument();
  });

  it("explains public contributions and account choices without mixing outcomes", () => {
    render(<DocsPage />);

    expect(
      screen.getByRole("heading", { level: 3, name: "How to add a public listing" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/there is no review step/i)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Choose whether your name appears" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Submit without signing in")).toBeInTheDocument();
    expect(screen.getByText("Submit while signed in")).toBeInTheDocument();
    expect(screen.getByText(/belongs to that account and can be edited/i)).toBeInTheDocument();
    expect(
      screen.getByText(/moderator grant for the listing’s season can manage it directly/i),
    ).toBeInTheDocument();
    const contributionSection = screen
      .getByRole("heading", { level: 2, name: "Add or correct a listing" })
      .closest("section");
    expect(contributionSection).not.toBeNull();
    expect(within(contributionSection!).getByText("jobs:edit")).toBeInTheDocument();
    expect(within(contributionSection!).getByText("jobs:suggest")).toBeInTheDocument();
    expect(
      within(contributionSection!).getByText(/enters a private moderator queue/i),
    ).toBeInTheDocument();
    expect(
      within(contributionSection!).getByRole("link", { name: /Learn about AI suggestions/i }),
    ).toHaveAttribute("href", "#mcp-api-setup");

    const accountTable = screen.getByRole("table", { name: "Account requirements" });
    expect(within(accountTable).getAllByText("No account needed")).toHaveLength(2);
    expect(within(accountTable).getAllByText("Sign in required")).toHaveLength(5);
    expect(within(accountTable).getByText("Moderator permission required")).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { level: 3, name: "Choose how you want to sign in" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: "Passkey" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 4, name: "Username and password" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/password of at least 15 characters/i)).toBeInTheDocument();
    expect(
      screen.getByText(/cannot recover a locked-out account by email/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/change your password and add or revoke up to 10 passkeys/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/verification with an existing passkey otherwise/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Adding a username and password.*requires verification with an existing passkey/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/other browser sessions while this browser stays signed in/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Dashboard → Account → Sign-in methods/i }),
    ).toHaveAttribute("href", "/dashboard/settings/sign-in");
    expect(
      screen.getByText(/Every connected method opens this same/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Create an account/i })).toHaveAttribute(
      "href",
      "/sign-up",
    );
  });

  it("documents moderator scope, workflows, credits, and privacy boundaries", () => {
    render(<DocsPage />);

    const navigation = screen.getByRole("navigation", { name: "What do you need help with?" });
    expect(within(navigation).getByRole("link", { name: "Moderators" })).toHaveAttribute(
      "href",
      "#moderators",
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "Moderate public listings" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Season moderator")).toBeInTheDocument();
    expect(screen.getByText("Global moderator or administrator")).toBeInTheDocument();
    expect(screen.getByText(/only for seasons assigned to their account/i)).toBeInTheDocument();
    expect(screen.getByText(/manage listings across every season/i)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Use the moderation queues" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Jobs and AI suggestions tabs/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Attention counts show how many items need review/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Suggestions are grouped by job/i)).toBeInTheDocument();
    expect(screen.getByText(/review the agent’s rationale and evidence/i)).toBeInTheDocument();
    expect(screen.getByText(/apply selected corrections or decline/i)).toBeInTheDocument();
    expect(
      screen.getByText(/conflicting fields cannot be applied from the queue/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/authority for the destination season/i)).toBeInTheDocument();
    expect(screen.getByText(/archives the record instead of deleting it/i)).toBeInTheDocument();
    expect(
      screen.getByText(/global moderators after they record a moderation action/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/does not reveal account information, private trackers, or saved searches/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open job moderation/i })).toHaveAttribute(
      "href",
      "/moderation/jobs",
    );
    expect(screen.getByRole("link", { name: /Open AI suggestion queue/i })).toHaveAttribute(
      "href",
      "/moderation/jobs/suggestions",
    );
  });

  it("discloses privacy choices, owner access, and security limits", () => {
    render(<DocsPage />);

    const navigation = screen.getByRole("navigation", { name: "What do you need help with?" });
    const navigationLinks = within(navigation).getAllByRole("link");
    expect(navigationLinks[navigationLinks.length - 1]).toHaveAttribute(
      "href",
      "#privacy-security",
    );
    expect(navigationLinks[navigationLinks.length - 1]).toHaveTextContent("Privacy & security");

    const sectionHeadings = screen.getAllByRole("heading", { level: 2 });
    expect(sectionHeadings[sectionHeadings.length - 1]).toHaveTextContent("Privacy & security");
    expect(
      screen.getByRole("heading", { level: 2, name: "Privacy & security" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/owned and operated solely by me, Zenan Chen/i)).toBeInTheDocument();
    expect(
      screen.getByText(/does not give them access to account information or private trackers/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/no administrative interface for conveniently looking up/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/remain technically capable of accessing its contents/i),
    ).toBeInTheDocument();

    expect(screen.getByText("Use a pseudonym")).toBeInTheDocument();
    expect(screen.getByText("Separate public and private use")).toBeInTheDocument();
    expect(screen.getByText("Keep your tracker elsewhere")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Explore the public API/i })).toHaveAttribute(
      "href",
      "/openapi.json",
    );

    expect(
      screen.getByRole("heading", { level: 3, name: "No guarantee of perfect security" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Supabase for the database/i)).toBeInTheDocument();
    expect(screen.getByText(/neither I nor any vendor can guarantee/i)).toBeInTheDocument();
  });

  it("keeps MCP and API guidance optional and documents supported permissions", () => {
    render(<DocsPage />);

    expect(
      screen.getByRole("heading", { level: 2, name: "MCP & API setup" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Most people can stop here/i)).toBeInTheDocument();

    const permissionsTable = screen.getByRole("table", {
      name: "Connected tool permissions",
    });
    for (const permission of [
      "jobs:read",
      "jobs:write",
      "jobs:suggest",
      "jobs:edit",
      "tracker:read",
      "tracker:write",
    ]) {
      expect(within(permissionsTable).getByText(permission)).toBeInTheDocument();
    }
    expect(within(permissionsTable).getByText("Submit jobs")).toBeInTheDocument();
    expect(
      within(permissionsTable).getByText("Suggest job corrections"),
    ).toBeInTheDocument();
    expect(
      within(permissionsTable).getByText(/without changing the listing/i),
    ).toBeInTheDocument();
    expect(within(permissionsTable).getByText("Edit or unpublish jobs")).toBeInTheDocument();
    expect(
      within(permissionsTable).getByText(
        /Edit or unpublish listings you submitted/i,
      ),
    ).toBeInTheDocument();
    expect(
      within(permissionsTable).getByText(/moving or republishing listings requires moderator authority/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/does not receive your passkey, username, or password/i),
    ).toBeInTheDocument();
    expect(screen.getByText("https://isjobs.xyz/mcp")).toBeInTheDocument();
    expect(screen.queryByText(/Add this site’s address followed by/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Successful submissions appear immediately/i)).toBeInTheDocument();
    expect(screen.getByText(/It can edit or unpublish listings/i)).toBeInTheDocument();
    expect(screen.getByText(/one to five HTTP or HTTPS evidence links/i)).toBeInTheDocument();
    expect(screen.getByText(/private moderation record/i)).toBeInTheDocument();
    expect(screen.getByText(/never changes the public job automatically/i)).toBeInTheDocument();
    expect(screen.getByText(/apply selected proposed fields or decline/i)).toBeInTheDocument();
    expect(screen.getByText(/idempotent retries/i)).toBeInTheDocument();
    expect(screen.getByText(/suggest_job_edits/)).toBeInTheDocument();
    expect(
      screen.getByText(/POST \/api\/v1\/jobs\/\{slug\}\/suggestions/),
    ).toBeInTheDocument();

    expect(screen.getByRole("link", { name: /Open API access settings/i })).toHaveAttribute(
      "href",
      "/dashboard/settings#api-access",
    );
    expect(screen.getByRole("link", { name: /View the API reference/i })).toHaveAttribute(
      "href",
      "/openapi.json",
    );
    expect(screen.getByRole("link", { name: /Read the developer guide/i })).toHaveAttribute(
      "href",
      "/developers",
    );
    expect(screen.getAllByText(/\/mcp/).length).toBeGreaterThan(0);
  });

  it("exports user-facing route metadata", () => {
    expect(metadata.title).toBe("How to use IS Jobs");
    expect(metadata.description).toMatch(/finding academic IS jobs/i);
  });
});
