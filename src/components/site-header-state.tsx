"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

import type { PublicUser } from "@/lib/db/types";

export type SiteHeaderState = {
  currentJobsHref: string;
  currentJobsLabel: string;
  moderationAttentionCount: number;
  showModeration: boolean;
  user?: PublicUser;
};

export const publicSiteHeaderState: SiteHeaderState = {
  currentJobsHref: "/jobs",
  currentJobsLabel: "Jobs",
  moderationAttentionCount: 0,
  showModeration: false,
};

const SiteHeaderStateContext = createContext<{
  state: SiteHeaderState;
  setState: Dispatch<SetStateAction<SiteHeaderState>>;
}>({
  state: publicSiteHeaderState,
  setState: () => undefined,
});

export function SiteHeaderStateProvider({
  children,
  initialState = publicSiteHeaderState,
}: {
  children: ReactNode;
  initialState?: SiteHeaderState;
}) {
  const [state, setState] = useState(initialState);
  const value = useMemo(() => ({ state, setState }), [state]);
  return (
    <SiteHeaderStateContext.Provider value={value}>
      {children}
    </SiteHeaderStateContext.Provider>
  );
}

export function SiteHeaderStateHydrator({ state }: { state: SiteHeaderState }) {
  const { setState } = useContext(SiteHeaderStateContext);

  useEffect(() => {
    setState(state);
  }, [setState, state]);

  return null;
}

export function useSiteHeaderState(): SiteHeaderState {
  return useContext(SiteHeaderStateContext).state;
}
