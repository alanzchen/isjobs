import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CopyableAddress } from "@/components/copyable-address";

describe("CopyableAddress", () => {
  const writeText = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
  });

  it("shows the full address and copies it when clicked", async () => {
    render(<CopyableAddress value="https://isjobs.xyz/mcp" label="MCP server address" />);

    fireEvent.click(
      screen.getByRole("button", {
        name: "Copy MCP server address: https://isjobs.xyz/mcp",
      }),
    );

    await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://isjobs.xyz/mcp"));
    expect(screen.getByText("Copied")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "MCP server address copied to clipboard.",
    );
  });

  it("explains how to copy manually when clipboard access fails", async () => {
    writeText.mockRejectedValueOnce(new Error("denied"));
    render(<CopyableAddress value="https://isjobs.xyz/mcp" label="MCP server address" />);

    fireEvent.click(screen.getByRole("button"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Copy is unavailable. Select the address and copy it manually.",
    );
  });
});
