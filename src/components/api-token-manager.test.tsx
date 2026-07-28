import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  ApiTokenManager,
  apiTokenScopes,
  type ApiTokenSummary,
} from "@/components/api-token-manager";

const navigation = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: navigation.refresh }),
}));

const existingToken: ApiTokenSummary = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  name: "Reporting script",
  tokenPrefix: "isjobs_pat_abcd1234",
  scopes: ["tracker:read"],
  expiresAt: "2099-10-12T12:00:00.000Z",
  lastUsedAt: null,
  revokedAt: null,
  createdAt: "2026-07-14T12:00:00.000Z",
};

describe("ApiTokenManager", () => {
  const fetchMock = vi.fn();
  const writeText = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
  });

  it("renders token metadata and the supported least-privilege controls", () => {
    render(<ApiTokenManager initialTokens={[existingToken]} />);

    expect(apiTokenScopes).toEqual([
      "jobs:read",
      "jobs:write",
      "jobs:suggest",
      "jobs:edit",
      "tracker:read",
      "tracker:write",
    ]);
    expect(screen.getByRole("heading", { name: "Create API token", level: 3 })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /jobs:read/i })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /jobs:write/i })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /jobs:suggest/i })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /jobs:edit/i })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /tracker:read/i })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /tracker:write/i })).not.toBeChecked();
    expect(screen.getByRole("combobox", { name: "Expires after" })).toHaveValue("90");
    expect(screen.getByText("Submit jobs")).toBeInTheDocument();
    expect(screen.getByText("Suggest job corrections")).toBeInTheDocument();
    expect(
      screen.getByText(/This permission cannot edit or unpublish a job/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Edit or unpublish jobs")).toBeInTheDocument();
    expect(
      screen.getByText(/Edit or unpublish listings you submitted/i),
    ).toBeInTheDocument();

    expect(screen.getByRole("heading", { name: "Reporting script", level: 4 })).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("isjobs_pat_abcd1234…")).toBeInTheDocument();
    expect(screen.getByText("Not revoked")).toBeInTheDocument();
  });

  it("creates a scoped token and exposes its plaintext secret only in the one-time reveal", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ token: "isjobs_pat_plaintext-secret" }), {
        status: 201,
        headers: { "content-type": "application/json" },
      }),
    );
    render(<ApiTokenManager initialTokens={[]} />);

    fireEvent.change(screen.getByRole("textbox", { name: "Token name" }), {
      target: { value: "  MCP client  " },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /jobs:read/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /jobs:suggest/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /tracker:read/i }));
    fireEvent.change(screen.getByRole("combobox", { name: "Expires after" }), {
      target: { value: "365" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create token" }));

    const tokenField = await screen.findByRole("textbox", { name: "New API token" });
    expect(tokenField).toHaveValue("isjobs_pat_plaintext-secret");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/tokens",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          name: "MCP client",
          scopes: ["jobs:read", "jobs:suggest", "tracker:read"],
          expiresInDays: 365,
        }),
      }),
    );
    expect(navigation.refresh).toHaveBeenCalledOnce();
    expect(screen.getByText(/shown only once/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Copy token" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("isjobs_pat_plaintext-secret"));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "I saved it" }));
    expect(screen.queryByRole("textbox", { name: "New API token" })).not.toBeInTheDocument();
  });

  it("revokes a token through its owner-scoped JSON route", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    render(<ApiTokenManager initialTokens={[existingToken]} />);

    fireEvent.click(screen.getByRole("button", { name: "Revoke Reporting script" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/v1/tokens/${existingToken.id}`,
        expect.objectContaining({ method: "DELETE" }),
      );
    });
    await waitFor(() => expect(screen.getAllByText("Revoked")).toHaveLength(2));
    expect(screen.getByRole("status")).toHaveTextContent("API token revoked.");
    expect(navigation.refresh).toHaveBeenCalledOnce();
  });
});
