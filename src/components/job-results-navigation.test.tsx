import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  Suspense,
  useEffect,
  useState,
  type AnchorHTMLAttributes,
  type MouseEventHandler,
  type ReactNode,
} from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  JobResultsLink,
  JobResultsNavigationProvider,
  JobResultsPendingContent,
} from "@/components/job-results-navigation";

const navigation = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
}));

const pendingNavigation = new Promise<void>(() => undefined);

function NavigationSuspender({
  registerSuspend,
}: {
  registerSuspend: (suspend: () => void) => void;
}) {
  const [suspended, setSuspended] = useState(false);
  useEffect(() => {
    registerSuspend(() => setSuspended(true));
  }, [registerSuspend]);
  if (suspended) {
    throw pendingNavigation;
  }
  return null;
}

vi.mock("next/navigation", () => ({
  useRouter: () => navigation,
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    onClick,
    onNavigate,
    prefetch,
    replace,
    scroll,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    children: ReactNode;
    href: string;
    onClick?: MouseEventHandler<HTMLAnchorElement>;
    onNavigate?: (event: { preventDefault: () => void }) => void;
    prefetch?: boolean;
    replace?: boolean;
    scroll?: boolean;
  }) => (
    <a
      {...props}
      href={href}
      data-prefetch={prefetch === false ? "false" : undefined}
      data-replace={replace ? "true" : undefined}
      data-scroll={scroll === false ? "false" : undefined}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || !onNavigate) {
          return;
        }
        event.preventDefault();
        onNavigate({ preventDefault: vi.fn() });
      }}
    >
      {children}
    </a>
  ),
}));

describe("job-results navigation", () => {
  beforeEach(() => {
    navigation.push.mockReset();
    navigation.replace.mockReset();
  });

  it("keeps current results mounted and dims them while pending", () => {
    const { rerender } = render(
      <JobResultsPendingContent isPending>
        <div>Current result row</div>
      </JobResultsPendingContent>,
    );

    const results = screen.getByText("Current result row").parentElement;
    expect(results).toHaveAttribute("aria-busy", "true");
    expect(results).toHaveClass("opacity-50", "transition-opacity");
    expect(screen.getByRole("status")).toHaveTextContent("Updating job results…");

    rerender(
      <JobResultsPendingContent isPending={false}>
        <div>Current result row</div>
      </JobResultsPendingContent>,
    );
    expect(screen.getByText("Current result row")).toBeInTheDocument();
    expect(results).toHaveAttribute("aria-busy", "false");
    expect(results).not.toHaveClass("opacity-50");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("pushes result links inside the shared transition", () => {
    render(
      <JobResultsNavigationProvider>
        <JobResultsLink href="/seasons/2026?page=2">Next</JobResultsLink>
      </JobResultsNavigationProvider>,
    );

    fireEvent.click(screen.getByRole("link", { name: "Next" }));
    expect(navigation.push).toHaveBeenCalledWith(
      "/seasons/2026?page=2",
      { scroll: true },
    );
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("preserves replace and scroll options for result links", () => {
    render(
      <JobResultsNavigationProvider>
        <JobResultsLink href="/seasons/2026?q=systems" replace scroll={false}>
          Apply search
        </JobResultsLink>
      </JobResultsNavigationProvider>,
    );

    fireEvent.click(screen.getByRole("link", { name: "Apply search" }));
    expect(navigation.replace).toHaveBeenCalledWith(
      "/seasons/2026?q=systems",
      { scroll: false },
    );
    expect(navigation.push).not.toHaveBeenCalled();
  });

  it("disables stale result links while a results transition is pending", async () => {
    let suspendNavigation: (() => void) | undefined;
    navigation.push.mockImplementation(() => suspendNavigation?.());
    render(
      <JobResultsNavigationProvider>
        <Suspense fallback={<span>Loading next results…</span>}>
          <NavigationSuspender registerSuspend={(suspend) => {
            suspendNavigation = suspend;
          }} />
        </Suspense>
        <JobResultsLink href="/seasons/2026?showPastDeadlines=true">
          Show past deadlines
        </JobResultsLink>
        <JobResultsLink href="/seasons/2026?sort=deadline&direction=desc">
          Reverse deadline sort
        </JobResultsLink>
      </JobResultsNavigationProvider>,
    );

    fireEvent.click(screen.getByRole("link", { name: "Show past deadlines" }));
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Reverse deadline sort" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    });

    fireEvent.click(screen.getByRole("link", { name: "Reverse deadline sort" }));
    expect(navigation.push).toHaveBeenCalledTimes(1);
    expect(navigation.push).toHaveBeenCalledWith(
      "/seasons/2026?showPastDeadlines=true",
      { scroll: true },
    );
  });
});
