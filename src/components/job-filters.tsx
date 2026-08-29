"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, Trash2, X } from "lucide-react";

import { deleteSavedJobFilterAction, saveJobFilterAction } from "@/app/actions/job-filters";
import {
  JobResultsLink,
  useJobResultsNavigation,
} from "@/components/job-results-navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  jobTypes,
  regions,
  tenureTracks,
  type JobType,
  type Region,
  type TenureTrack,
} from "@/lib/domain-values";
import type { SavedJobFilterRecord } from "@/lib/db/types";
import {
  buildJobFilterHref,
  generateJobFilterName,
  type NormalizedJobFilters,
} from "@/lib/job-filter-utils";
import {
  jobSortQuery,
  publicJobsDefaultSort,
  type JobSort,
} from "@/lib/job-sort";
import {
  universityResearchFilterLabel,
  universityResearchFilters,
  type UniversityResearchFilter,
} from "@/lib/university-records";
import { cn, titleize } from "@/lib/utils";

type FilterMenuName =
  | "type"
  | "region"
  | "tenureTrack"
  | "research";
const searchDebounceMs = 300;
const selectionDebounceMs = 150;

export function JobFilters({
  q,
  types,
  regions: selectedRegions,
  tenureTracks: selectedTenureTracks,
  researchClassifications: selectedResearchClassifications,
  savedFilters = [],
  canSave = false,
  basePath = "/jobs",
  sort = publicJobsDefaultSort,
}: {
  q?: string;
  types?: NormalizedJobFilters["types"];
  regions?: NormalizedJobFilters["regions"];
  tenureTracks?: NormalizedJobFilters["tenureTracks"];
  researchClassifications?: NormalizedJobFilters["researchClassifications"];
  savedFilters?: SavedJobFilterRecord[];
  canSave?: boolean;
  basePath?: string;
  sort?: JobSort;
}) {
  const router = useRouter();
  const navigateJobResults = useJobResultsNavigation();
  const [openMenu, setOpenMenu] = useState<FilterMenuName | null>(null);
  const appliedFilters = useMemo<NormalizedJobFilters>(() => ({
    q: q ?? "",
    types: types ?? [],
    regions: selectedRegions ?? [],
    tenureTracks: selectedTenureTracks ?? [],
    researchClassifications: selectedResearchClassifications ?? [],
  }), [
    q,
    selectedRegions,
    selectedResearchClassifications,
    selectedTenureTracks,
    types,
  ]);
  const appliedFilterHref = buildJobFilterHref(appliedFilters, basePath, sort);
  const appliedFiltersRef = useRef(appliedFilters);
  const [draftFilters, setDraftFilters] = useState(appliedFilters);
  const draftFiltersRef = useRef(draftFilters);
  const navigationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestedHrefsRef = useRef(new Set<string>());
  const latestRequestedHrefRef = useRef<string | null>(null);
  const draftFilterHref = buildJobFilterHref(draftFilters, basePath, sort);
  const defaultName = generateJobFilterName(draftFilters);

  const cancelPendingFilterNavigation = useCallback(() => {
    if (navigationTimerRef.current !== null) {
      clearTimeout(navigationTimerRef.current);
      navigationTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    appliedFiltersRef.current = appliedFilters;
  }, [appliedFilters]);

  useEffect(() => {
    const requestedHrefs = requestedHrefsRef.current;
    if (requestedHrefs.has(appliedFilterHref)) {
      if (latestRequestedHrefRef.current === appliedFilterHref) {
        requestedHrefs.clear();
        latestRequestedHrefRef.current = null;
      } else {
        requestedHrefs.delete(appliedFilterHref);
      }
      return;
    }

    requestedHrefs.clear();
    latestRequestedHrefRef.current = null;
    cancelPendingFilterNavigation();
    const latestAppliedFilters = appliedFiltersRef.current;
    draftFiltersRef.current = latestAppliedFilters;
    setDraftFilters(latestAppliedFilters);
  }, [appliedFilterHref, cancelPendingFilterNavigation]);

  useEffect(() => () => {
    cancelPendingFilterNavigation();
  }, [cancelPendingFilterNavigation]);

  useEffect(() => {
    function cancelForSameWindowLink(event: MouseEvent) {
      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        !(event.target instanceof Element)
      ) {
        return;
      }

      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (
        !link ||
        link.hasAttribute("download") ||
        (link.target && link.target !== "_self")
      ) {
        return;
      }
      cancelPendingFilterNavigation();
    }

    function cancelForFormSubmission() {
      cancelPendingFilterNavigation();
    }

    document.addEventListener("click", cancelForSameWindowLink, true);
    document.addEventListener("submit", cancelForFormSubmission, true);
    window.addEventListener("popstate", cancelPendingFilterNavigation);
    return () => {
      document.removeEventListener("click", cancelForSameWindowLink, true);
      document.removeEventListener("submit", cancelForFormSubmission, true);
      window.removeEventListener("popstate", cancelPendingFilterNavigation);
    };
  }, [cancelPendingFilterNavigation]);

  useEffect(() => {
    function closeMenusOnOutsidePointer(event: PointerEvent) {
      if (!(event.target instanceof Element) || !event.target.closest(".job-filter-menu")) {
        setOpenMenu(null);
      }
    }

    document.addEventListener("pointerdown", closeMenusOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeMenusOnOutsidePointer);
  }, []);

  function closeMenuOnEscape(event: React.KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Escape" || !openMenu) {
      return;
    }

    const activeElement = document.activeElement;
    const panel = document.getElementById(`job-filter-${openMenu}-panel`);
    const trigger = document.getElementById(`job-filter-${openMenu}-trigger`);

    if (!panel?.contains(activeElement) && activeElement !== trigger) {
      return;
    }

    event.preventDefault();
    setOpenMenu(null);
    trigger?.focus();
  }

  function navigateToFilters(nextFilters: NormalizedJobFilters) {
    const href = buildJobFilterHref(nextFilters, basePath, sort);
    requestedHrefsRef.current.add(href);
    latestRequestedHrefRef.current = href;
    if (navigateJobResults) {
      navigateJobResults(href, { replace: true, scroll: false });
      return;
    }
    router.replace(href, { scroll: false });
  }

  function updateDraftFilters(nextFilters: NormalizedJobFilters, debounceMs: number) {
    draftFiltersRef.current = nextFilters;
    setDraftFilters(nextFilters);
    cancelPendingFilterNavigation();
    navigationTimerRef.current = setTimeout(() => {
      navigationTimerRef.current = null;
      navigateToFilters(nextFilters);
    }, debounceMs);
  }

  function updateSearch(nextQuery: string) {
    updateDraftFilters({ ...draftFiltersRef.current, q: nextQuery }, searchDebounceMs);
  }

  function toggleType(jobType: JobType, checked: boolean) {
    const current = draftFiltersRef.current;
    updateDraftFilters({
      ...current,
      types: checked
        ? [...current.types, jobType]
        : current.types.filter((candidate) => candidate !== jobType),
    }, selectionDebounceMs);
  }

  function toggleRegion(jobRegion: Region, checked: boolean) {
    const current = draftFiltersRef.current;
    updateDraftFilters({
      ...current,
      regions: checked
        ? [...current.regions, jobRegion]
        : current.regions.filter((candidate) => candidate !== jobRegion),
    }, selectionDebounceMs);
  }

  function toggleTenureTrack(tenureTrack: TenureTrack, checked: boolean) {
    const current = draftFiltersRef.current;
    updateDraftFilters({
      ...current,
      tenureTracks: checked
        ? [...current.tenureTracks, tenureTrack]
        : current.tenureTracks.filter((candidate) => candidate !== tenureTrack),
    }, selectionDebounceMs);
  }

  function toggleResearchClassification(
    research: UniversityResearchFilter,
    checked: boolean,
  ) {
    const current = draftFiltersRef.current;
    updateDraftFilters({
      ...current,
      researchClassifications: checked
        ? [...current.researchClassifications, research]
        : current.researchClassifications.filter((candidate) => candidate !== research),
    }, selectionDebounceMs);
  }

  function applyCurrentFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    cancelPendingFilterNavigation();
    navigateToFilters(draftFiltersRef.current);
  }

  return (
    <section className="rounded-md border bg-card">
      <noscript>
        <style>{`
          #job-filter-controls { display: block !important; }
          #job-filter-form { display: block !important; }
          #job-filter-form > * { margin-top: 0.5rem; }
          #job-filter-form [role="group"][hidden] {
            display: block !important;
            position: static !important;
            width: auto !important;
            max-width: none !important;
          }
        `}</style>
      </noscript>
      <div
        id="job-filter-controls"
        className="grid grid-cols-2 gap-2 p-3 lg:grid-cols-3 xl:grid-cols-[minmax(16rem,1fr)_auto_auto_auto_auto_auto]"
      >
        <form
          id="job-filter-form"
          action={basePath}
          method="get"
          onSubmit={applyCurrentFilters}
          onKeyDown={closeMenuOnEscape}
          className="contents"
        >
          <div className="relative col-span-2 lg:col-span-3 xl:col-span-1">
            <label htmlFor="job-search" className="sr-only">Search jobs</label>
            <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              id="job-search"
              type="search"
              name="q"
              value={draftFilters.q}
              onChange={(event) => updateSearch(event.currentTarget.value)}
              placeholder="Search position, university, department..."
              className="pl-8"
            />
          </div>
          <FilterMenu
            menuName="type"
            title="Type"
            count={draftFilters.types.length}
            open={openMenu === "type"}
            onToggle={() => setOpenMenu((current) => current === "type" ? null : "type")}
          >
            {jobTypes.map((jobType) => (
              <CheckboxOption
                key={jobType}
                name="type"
                value={jobType}
                checked={draftFilters.types.includes(jobType)}
                onChange={(checked) => toggleType(jobType, checked)}
              />
            ))}
          </FilterMenu>
          <FilterMenu
            menuName="region"
            title="Region"
            count={draftFilters.regions.length}
            open={openMenu === "region"}
            align="end"
            columns={2}
            onToggle={() => setOpenMenu((current) => current === "region" ? null : "region")}
          >
            {regions.map((jobRegion) => (
              <CheckboxOption
                key={jobRegion}
                name="region"
                value={jobRegion}
                checked={draftFilters.regions.includes(jobRegion)}
                onChange={(checked) => toggleRegion(jobRegion, checked)}
              />
            ))}
          </FilterMenu>
          <FilterMenu
            menuName="tenureTrack"
            title="Tenure track"
            count={draftFilters.tenureTracks.length}
            open={openMenu === "tenureTrack"}
            onToggle={() => setOpenMenu((current) => current === "tenureTrack" ? null : "tenureTrack")}
          >
            {tenureTracks.map((tenureTrack) => (
              <CheckboxOption
                key={tenureTrack}
                name="tenureTrack"
                value={tenureTrack}
                label={titleize(tenureTrack)}
                checked={draftFilters.tenureTracks.includes(tenureTrack)}
                onChange={(checked) => toggleTenureTrack(tenureTrack, checked)}
              />
            ))}
          </FilterMenu>
          <FilterMenu
            menuName="research"
            title="Carnegie research"
            count={draftFilters.researchClassifications.length}
            open={openMenu === "research"}
            align="end"
            onToggle={() => setOpenMenu((current) => current === "research" ? null : "research")}
          >
            <p className="px-2 py-1.5 text-xs leading-5 text-muted-foreground">
              Carnegie covers U.S. institutions. Non-U.S. or unmatched schools
              are unavailable; matched U.S. schools outside R1/R2/RCU have no
              research designation.
            </p>
            {universityResearchFilters.map((research) => (
              <CheckboxOption
                key={research}
                name="research"
                value={research}
                label={universityResearchFilterLabel(research)}
                checked={draftFilters.researchClassifications.includes(research)}
                onChange={(checked) => toggleResearchClassification(research, checked)}
              />
            ))}
          </FilterMenu>
          <JobSortInputs sort={sort} />
          <noscript>
            <Button type="submit" className="mt-2 w-full">Apply filters</Button>
          </noscript>
        </form>

        {canSave ? (
          <form id="job-filter-save-form" action={saveJobFilterAction} className="contents">
            <input type="hidden" name="basePath" value={basePath} />
            <input type="hidden" name="q" value={draftFilters.q} />
            {draftFilters.types.map((jobType) => (
              <input key={jobType} type="hidden" name="type" value={jobType} />
            ))}
            {draftFilters.regions.map((jobRegion) => (
              <input key={jobRegion} type="hidden" name="region" value={jobRegion} />
            ))}
            {draftFilters.tenureTracks.map((tenureTrack) => (
              <input key={tenureTrack} type="hidden" name="tenureTrack" value={tenureTrack} />
            ))}
            {draftFilters.researchClassifications.map((research) => (
              <input key={research} type="hidden" name="research" value={research} />
            ))}
            <JobSortInputs sort={sort} />
            <input type="hidden" name="name" value={defaultName} />
            <Button type="submit" className="col-span-2 w-full lg:col-span-1">
              Save filter
            </Button>
          </form>
        ) : (
          <Button asChild className="col-span-2 w-full lg:col-span-1">
            <Link
              href={`/sign-in?returnTo=${encodeURIComponent(draftFilterHref)}`}
              prefetch={false}
            >
              Save filter
            </Link>
          </Button>
        )}
      </div>

      <div className="flex border-t px-3 py-2">
        <ActivePreview filters={draftFilters} basePath={basePath} sort={sort} />
      </div>

      <SavedFilters filters={savedFilters} basePath={basePath} sort={sort} />
    </section>
  );
}

function FilterMenu({
  menuName,
  title,
  count,
  open,
  onToggle,
  align = "start",
  columns = 1,
  children,
}: {
  menuName: FilterMenuName;
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  align?: "start" | "end";
  columns?: 1 | 2;
  children: React.ReactNode;
}) {
  const triggerId = `job-filter-${menuName}-trigger`;
  const panelId = `job-filter-${menuName}-panel`;

  return (
    <div className="job-filter-menu relative min-w-0">
      <Button
        id={triggerId}
        type="button"
        variant="outline"
        aria-label={count > 0 ? `${title}, ${count} selected` : title}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="w-full justify-between"
      >
        <span>
          {title}
          {count > 0 ? <span className="ml-1 text-muted-foreground">({count})</span> : null}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn("h-4 w-4 transition-transform", open && "rotate-180")}
        />
      </Button>
      <div
        id={panelId}
        role="group"
        aria-labelledby={triggerId}
        hidden={!open}
        className={cn(
          "absolute z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-md border bg-card p-2 shadow-lg",
          align === "end" ? "right-0" : "left-0",
        )}
      >
        <div className={cn("grid gap-0.5", columns === 2 && "grid-cols-2 gap-x-2")}>
          {children}
        </div>
      </div>
    </div>
  );
}

function CheckboxOption({
  name,
  value,
  label = value,
  checked,
  onChange,
}: {
  name:
    | "type"
    | "region"
    | "tenureTrack"
    | "research";
  value: string;
  label?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-9 items-center gap-2 rounded px-2 text-sm hover:bg-accent">
      <input
        type="checkbox"
        name={name}
        value={value}
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
        className="h-4 w-4 rounded border-input"
      />
      <span>{label}</span>
    </label>
  );
}

function SavedFilters({
  filters,
  basePath,
  sort,
}: {
  filters: SavedJobFilterRecord[];
  basePath: string;
  sort: JobSort;
}) {
  if (filters.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap gap-2 border-t px-3 py-2">
      {filters.map((filter) => (
        <div key={filter.id} className="inline-flex min-w-0 max-w-full overflow-hidden rounded-md border bg-background">
          <JobResultsLink
            href={buildJobFilterHref(
              {
                q: filter.q,
                types: filter.types,
                regions: filter.regions,
                tenureTracks: filter.tenureTracks,
                researchClassifications: filter.researchClassifications,
              },
              basePath,
              sort,
            )}
            prefetch={false}
            className="min-w-0 truncate px-3 py-1.5 text-sm hover:bg-accent"
          >
            {filter.name}
          </JobResultsLink>
          <form action={deleteSavedJobFilterAction} className="border-l">
            <input type="hidden" name="filterId" value={filter.id} />
            <input type="hidden" name="basePath" value={basePath} />
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              className="h-8 rounded-none px-2"
              aria-label={`Delete ${filter.name}`}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </form>
        </div>
      ))}
    </div>
  );
}

function ActivePreview({
  filters,
  basePath,
  sort,
}: {
  filters: NormalizedJobFilters;
  basePath: string;
  sort: JobSort;
}) {
  const chips = [
    ...(filters.q.trim() ? [{
      key: "search",
      label: `Search: ${filters.q.trim()}`,
      href: buildJobFilterHref({ ...filters, q: "" }, basePath, sort),
    }] : []),
    ...filters.types.map((type) => ({
      key: `type:${type}`,
      label: type,
      href: buildJobFilterHref(
        { ...filters, types: filters.types.filter((candidate) => candidate !== type) },
        basePath,
        sort,
      ),
    })),
    ...filters.regions.map((region) => ({
      key: `region:${region}`,
      label: region,
      href: buildJobFilterHref(
        { ...filters, regions: filters.regions.filter((candidate) => candidate !== region) },
        basePath,
        sort,
      ),
    })),
    ...filters.tenureTracks.map((tenureTrack) => ({
      key: `tenureTrack:${tenureTrack}`,
      label: titleize(tenureTrack),
      href: buildJobFilterHref(
        {
          ...filters,
          tenureTracks: filters.tenureTracks.filter((candidate) => candidate !== tenureTrack),
        },
        basePath,
        sort,
      ),
    })),
    ...filters.researchClassifications.map((research) => ({
      key: `research:${research}`,
      label: universityResearchFilterLabel(research),
      href: buildJobFilterHref(
        {
          ...filters,
          researchClassifications: filters.researchClassifications.filter(
            (candidate) => candidate !== research,
          ),
        },
        basePath,
        sort,
      ),
    })),
  ];

  if (chips.length === 0) {
    return <span className="text-sm text-muted-foreground">All public jobs</span>;
  }

  return (
    <div aria-label="Active filters" className="flex min-w-0 flex-1 flex-wrap gap-1.5">
      {chips.map((chip) => (
        <JobResultsLink
          key={chip.key}
          href={chip.href}
          prefetch={false}
          aria-label={`Remove ${chip.label} filter`}
          className="inline-flex h-7 max-w-full items-center gap-1 rounded-md border bg-background px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <span className="truncate">{chip.label}</span>
          <X aria-hidden="true" className="h-3 w-3 shrink-0" />
        </JobResultsLink>
      ))}
      <Button asChild variant="ghost" size="sm" className="h-7 px-2">
        <JobResultsLink
          href={buildJobFilterHref(
            {
              q: "",
              types: [],
              regions: [],
              tenureTracks: [],
              researchClassifications: [],
            },
            basePath,
            sort,
          )}
          prefetch={false}
        >
          Clear all
        </JobResultsLink>
      </Button>
    </div>
  );
}

function JobSortInputs({ sort }: { sort: JobSort }) {
  return Object.entries(jobSortQuery(sort, publicJobsDefaultSort)).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));
}
