import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import ErrorBoundary from "@/app/error";
import Loading from "@/app/loading";
import NotFound from "@/app/not-found";

describe("route feedback", () => {
  it("owns loading and not-found experiences", () => {
    const { container, unmount } = render(<Loading />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading IS Jobs");
    expect(container.querySelector("main")).toHaveClass(
      "min-h-[calc(100dvh-3.75rem)]",
    );
    unmount();

    render(<NotFound />);
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse jobs" })).toHaveAttribute("href", "/jobs");
  });

  it("offers a safe retry without exposing the underlying error", () => {
    const reset = vi.fn();
    render(<ErrorBoundary error={new Error("database password leaked")} reset={reset} />);

    expect(screen.getByRole("alert")).toHaveTextContent("We couldn’t load this page");
    expect(screen.queryByText(/database password leaked/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledOnce();
  });
});
