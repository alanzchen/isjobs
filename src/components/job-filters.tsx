"use client";

import Link from "next/link";
import { useState } from "react";
import { SlidersHorizontal, Search, Trash2 } from "lucide-react";

import { deleteSavedJobFilterAction, saveJobFilterAction } from "@/app/actions/job-filters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { jobTypes, regions, tenureTracks } from "@/lib/domain-values";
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
import { titleize } from "@/lib/utils";

export function JobFilters({
  q,
  types,
  regions: selectedRegions,
  tenureTracks: selectedTenureTracks,
  savedFilters = [],
  canSave = false,
  basePath = "/jobs",
  sort = publicJobsDefaultSort,
}: {
  q?: string;
  types?: NormalizedJobFilters["types"];
  regions?: NormalizedJobFilters["regions"];
  tenureTracks?: NormalizedJobFilters["tenureTracks"];
  savedFilters?: SavedJobFilterRecord[];
  canSave?: boolean;
  basePath?: string;
  sort?: JobSort;
}) {
  const [open, setOpen] = useState(false);
  const filters = {
    q: q ?? "",
    types: types ?? [],
    regions: selectedRegions ?? [],
    tenureTracks: selectedTenureTracks ?? [],
  };
  const activeCount = filters.types.length
    + filters.regions.length
    + filters.tenureTracks.length
    + (filters.q.trim() ? 1 : 0);
  const defaultName = generateJobFilterName(filters);
  const appliedFilterHref = buildJobFilterHref(filters, basePath, sort);

  return (
    <section className="rounded-md border bg-card">
      <noscript>
        <style>{`
          #job-filter-disclosure { display: none !important; }
          #job-filter-panel[hidden] { display: block !important; }
          body > [hidden]:has(#job-filter-panel) { display: contents !important; }
        `}</style>
      </noscript>
      <div className="flex flex-col gap-3 p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button
            id="job-filter-disclosure"
            type="button"
            variant="outline"
            className="shrink-0"
            aria-expanded={open}
            aria-controls="job-filter-panel"
            onClick={() => setOpen((current) => !current)}
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filters
            {activeCount > 0 ? <span className="text-muted-foreground">({activeCount})</span> : null}
          </Button>
          <ActivePreview filters={filters} basePath={basePath} sort={sort} />
        </div>

        {canSave ? (
          <form action={saveJobFilterAction} className="flex flex-wrap gap-2 lg:justify-end">
            <input type="hidden" name="basePath" value={basePath} />
            <input type="hidden" name="q" value={q ?? ""} />
            {types?.map((jobType) => (
              <input key={jobType} type="hidden" name="type" value={jobType} />
            ))}
            {selectedRegions?.map((jobRegion) => (
              <input key={jobRegion} type="hidden" name="region" value={jobRegion} />
            ))}
            {selectedTenureTracks?.map((tenureTrack) => (
              <input key={tenureTrack} type="hidden" name="tenureTrack" value={tenureTrack} />
            ))}
            <JobSortInputs sort={sort} />
            <input type="hidden" name="name" value={defaultName} />
            <Button type="submit" variant="outline" className="w-full sm:w-auto">
              Save filter
            </Button>
          </form>
        ) : (
          <Button asChild variant="outline" className="w-full justify-self-start sm:w-auto lg:justify-self-end">
            <Link href={`/sign-in?returnTo=${encodeURIComponent(appliedFilterHref)}`}>Sign in to save filters</Link>
          </Button>
        )}
      </div>

      <SavedFilters filters={savedFilters} basePath={basePath} sort={sort} />

      <div id="job-filter-panel" hidden={!open} className="border-t">
        <form key={appliedFilterHref} action={basePath} method="get" className="grid gap-3 px-3 py-3">
          <div className="grid gap-2 lg:grid-cols-[1fr_auto] lg:items-start">
            <div className="relative">
              <label htmlFor="job-search" className="sr-only">Search jobs</label>
              <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                id="job-search"
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Search position, university, department..."
                className="pl-8"
              />
            </div>
            <Button type="submit" className="w-full lg:w-auto">Show results</Button>
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            <FilterGroup title="Types">
              {jobTypes.map((jobType) => (
                <CheckboxOption
                  key={jobType}
                  name="type"
                  value={jobType}
                  defaultChecked={filters.types.includes(jobType)}
                />
              ))}
            </FilterGroup>
            <FilterGroup title="Locations">
              {regions.map((jobRegion) => (
                <CheckboxOption
                  key={jobRegion}
                  name="region"
                  value={jobRegion}
                  defaultChecked={filters.regions.includes(jobRegion)}
                />
              ))}
            </FilterGroup>
            <FilterGroup title="Tenure track">
              {tenureTracks.map((tenureTrack) => (
                <CheckboxOption
                  key={tenureTrack}
                  name="tenureTrack"
                  value={tenureTrack}
                  label={titleize(tenureTrack)}
                  defaultChecked={filters.tenureTracks.includes(tenureTrack)}
                />
              ))}
            </FilterGroup>
          </div>
          <JobSortInputs sort={sort} />
        </form>
      </div>
    </section>
  );
}

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-md border bg-background p-3">
      <legend className="px-1 text-xs font-semibold uppercase text-muted-foreground">{title}</legend>
      <div className="mt-1 grid grid-cols-2 gap-2 xl:grid-cols-3">{children}</div>
    </fieldset>
  );
}

function CheckboxOption({
  name,
  value,
  label = value,
  defaultChecked,
}: {
  name: "type" | "region" | "tenureTrack";
  value: string;
  label?: string;
  defaultChecked: boolean;
}) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input
        type="checkbox"
        name={name}
        value={value}
        defaultChecked={defaultChecked}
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
          <Link
            href={buildJobFilterHref(
              {
                q: filter.q,
                types: filter.types,
                regions: filter.regions,
                tenureTracks: filter.tenureTracks,
              },
              basePath,
              sort,
            )}
            className="min-w-0 truncate px-3 py-1.5 text-sm hover:bg-accent"
          >
            {filter.name}
          </Link>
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
  const labels = [
    filters.q.trim() ? `Search: ${filters.q.trim()}` : "",
    ...filters.types,
    ...filters.regions,
    ...filters.tenureTracks.map(titleize),
  ].filter(Boolean);

  if (labels.length === 0) {
    return <span className="text-sm text-muted-foreground">All public jobs</span>;
  }

  return (
    <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
      {labels.map((label) => (
        <span key={label} className="max-w-full truncate rounded-md border bg-background px-2 py-1 text-xs text-muted-foreground">
          {label}
        </span>
      ))}
      <Button asChild variant="ghost" size="sm" className="h-7 px-2">
        <Link href={buildJobFilterHref({ q: "", types: [], regions: [], tenureTracks: [] }, basePath, sort)}>Clear</Link>
      </Button>
    </div>
  );
}

function JobSortInputs({ sort }: { sort: JobSort }) {
  return Object.entries(jobSortQuery(sort, publicJobsDefaultSort)).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));
}
