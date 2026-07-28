import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePageUser: vi.fn(),
  validateAuthorizationRequest: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/app/actions/oauth", () => ({
  approveOAuthAction: vi.fn(),
  denyOAuthAction: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requirePageUser: mocks.requirePageUser }));
vi.mock("@/lib/oauth", () => ({
  authorizationErrorRedirect: vi.fn(),
  OAuthError: class OAuthError extends Error {},
  validateAuthorizationRequest: mocks.validateAuthorizationRequest,
}));

import { OAuthAuthorizeContent } from "@/app/oauth/authorize/page";

describe("OAuth authorization consent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requirePageUser.mockResolvedValue({ name: "Ada" });
    mocks.validateAuthorizationRequest.mockResolvedValue({
      response_type: "code",
      client_id: "isj_client_1234567890abcdef",
      redirect_uri: "https://client.example/callback",
      code_challenge: "a".repeat(43),
      code_challenge_method: "S256",
      scope:
        "jobs:read jobs:write jobs:suggest jobs:edit tracker:read tracker:write",
      scopes: [
        "jobs:read",
        "jobs:write",
        "jobs:suggest",
        "jobs:edit",
        "tracker:read",
        "tracker:write",
      ],
      resource: "https://isjobs.example/mcp",
      client: { clientName: "Research client" },
    });
  });

  it("explains the read-only jobs scope separately from privileged permissions", async () => {
    render(
      await OAuthAuthorizeContent({
        searchParams: Promise.resolve({
          client_id: "isj_client_1234567890abcdef",
          scope:
            "jobs:read jobs:write jobs:suggest jobs:edit tracker:read tracker:write",
        }),
      }),
    );

    expect(screen.getByRole("heading", { name: "Authorize Research client" })).toBeInTheDocument();
    expect(screen.getByText("jobs:read")).toBeInTheDocument();
    expect(screen.getByText("Search and read published jobs.")).toBeInTheDocument();
    expect(
      screen.getByText("Submit jobs using your account."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Propose job corrections for moderator review without changing public listings.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Edit or unpublish listings you submitted or have moderator authority for/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Read your private tracker.")).toBeInTheDocument();
    expect(screen.getByText("Create, edit, and delete tracker data.")).toBeInTheDocument();
  });
});
