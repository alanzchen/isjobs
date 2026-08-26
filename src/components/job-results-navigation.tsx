"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useTransition,
  type ComponentPropsWithoutRef,
  type PropsWithChildren,
  type ReactNode,
} from "react";

import { cn } from "@/lib/utils";

type JobResultsNavigationOptions = {
  replace?: boolean;
  scroll?: boolean;
};

type NavigateJobResults = (
  href: string,
  options?: JobResultsNavigationOptions,
) => void;

const JobResultsNavigationContext = createContext<NavigateJobResults | null>(null);
const JobResultsPendingContext = createContext(false);

export function JobResultsNavigationProvider({ children }: PropsWithChildren) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const navigate = useCallback<NavigateJobResults>((href, options = {}) => {
    const scroll = options.scroll ?? true;
    startTransition(() => {
      if (options.replace) {
        router.replace(href, { scroll });
        return;
      }
      router.push(href, { scroll });
    });
  }, [router, startTransition]);

  return (
    <JobResultsNavigationContext value={navigate}>
      <JobResultsPendingContext value={isPending}>
        {children}
      </JobResultsPendingContext>
    </JobResultsNavigationContext>
  );
}

export function useJobResultsNavigation(): NavigateJobResults | null {
  return useContext(JobResultsNavigationContext);
}

export function JobResultsPendingRegion({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const isPending = useContext(JobResultsPendingContext);
  return (
    <JobResultsPendingContent isPending={isPending} className={className}>
      {children}
    </JobResultsPendingContent>
  );
}

export function JobResultsPendingContent({
  children,
  className,
  isPending,
}: {
  children: ReactNode;
  className?: string;
  isPending: boolean;
}) {
  return (
    <>
      <div
        aria-busy={isPending}
        className={cn(
          "transition-opacity duration-150 ease-out motion-reduce:transition-none",
          isPending && "opacity-50",
          className,
        )}
      >
        {children}
      </div>
      {isPending ? <span role="status" className="sr-only">Updating job results…</span> : null}
    </>
  );
}

type JobResultsLinkProps = Omit<
  ComponentPropsWithoutRef<typeof Link>,
  "href" | "onNavigate"
> & {
  href: string;
};

export function JobResultsLink({
  href,
  replace = false,
  scroll = true,
  onClick,
  ...props
}: JobResultsLinkProps) {
  const navigation = useContext(JobResultsNavigationContext);
  const isPending = useContext(JobResultsPendingContext);
  return (
    <Link
      {...props}
      href={href}
      replace={replace}
      scroll={scroll}
      aria-disabled={isPending ? true : props["aria-disabled"]}
      onClick={(event) => {
        onClick?.(event);
        if (isPending) {
          event.preventDefault();
        }
      }}
      onNavigate={navigation ? (event) => {
        event.preventDefault();
        if (!isPending) {
          navigation(href, { replace, scroll });
        }
      } : undefined}
    />
  );
}
