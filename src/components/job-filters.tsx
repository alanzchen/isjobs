"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SlidersHorizontal, Search, Trash2 } from "lucide-react";

import { deleteSavedJobFilterAction, saveJobFilterAction } from "@/app/actions/job-filters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { jobTypes, regions, type JobType, type Region } from "@/lib/domain";
import type { SavedJobFilterRecord } from "@/lib/db/types";
import {
  buildJobFilterHref,
  generateJobFilterName,
  type NormalizedJobFilters,
} from "@/lib/job-filter-utils";

export function JobFilters({
  q,
  types,
  regions: selectedRegions,
  savedFilters = [],
  canSave = false,
  basePath = "/jobs",
}: {
  q?: string;
  types?: string[];
  regions?: string[];
  savedFilters?: SavedJobFilterRecord[];
  canSave?: boolean;
  basePath?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const filters = {
    q: q ?? "",
    types: (types ?? []) as JobType[],
    regions: (selectedRegions ?? []) as Region[],
  };
  const activeCount = filters.types.length + filters.regions.length + (filters.q.trim() ? 1 : 0);
  const defaultName = generateJobFilterName(filters);

  function applyFilters(nextFilters: NormalizedJobFilters) {
    router.push(buildJobFilterHref(nextFilters, basePath));
  }

  function toggleType(jobType: JobType, checked: boolean) {
    applyFilters({
      ...filters,
      types: checked
        ? [...filters.types, jobType]
        : filters.types.filter((type) => type !== jobType),
    });
  }

  function toggleRegion(jobRegion: Region, checked: boolean) {
    applyFilters({
      ...filters,
      regions: checked
        ? [...filters.regions, jobRegion]
        : filters.regions.filter((region) => region !== jobRegion),
    });
  }

  return (
    <section className="rounded-md border bg-card">
      <div className="flex flex-col gap-3 p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button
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
          <ActivePreview filters={filters} basePath={basePath} />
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
            <input type="hidden" name="name" value={defaultName} />
            <Button type="submit" variant="outline" className="w-full sm:w-auto">
              Save filter
            </Button>
          </form>
        ) : (
          <Button asChild variant="outline" className="w-full justify-self-start sm:w-auto lg:justify-self-end">
            <Link href={`/sign-in?returnTo=${encodeURIComponent(basePath)}`}>Sign in to save filters</Link>
          </Button>
        )}
      </div>

      <SavedFilters filters={savedFilters} basePath={basePath} />

      <div id="job-filter-panel" hidden={!open} className="border-t">
        <div className="grid gap-3 px-3 py-3">
          <form action={basePath} className="grid gap-2 lg:grid-cols-[1fr_auto] lg:items-start">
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
            {types?.map((jobType) => (
              <input key={jobType} type="hidden" name="type" value={jobType} />
            ))}
            {selectedRegions?.map((jobRegion) => (
              <input key={jobRegion} type="hidden" name="region" value={jobRegion} />
            ))}
            <Button type="submit" className="w-full lg:w-auto">Search</Button>
          </form>
          <div className="grid gap-3 lg:grid-cols-2">
            <FilterGroup title="Types">
              {jobTypes.map((jobType) => (
                <CheckboxOption
                  key={`${jobType}-${filters.types.includes(jobType)}`}
                  value={jobType}
                  checked={filters.types.includes(jobType)}
                  onChange={(checked) => toggleType(jobType, checked)}
                />
              ))}
            </FilterGroup>
            <FilterGroup title="Locations">
              {regions.map((jobRegion) => (
                <CheckboxOption
                  key={`${jobRegion}-${filters.regions.includes(jobRegion)}`}
                  value={jobRegion}
                  checked={filters.regions.includes(jobRegion)}
                  onChange={(checked) => toggleRegion(jobRegion, checked)}
                />
              ))}
            </FilterGroup>
          </div>
        </div>
      </div>
    </section>
  );
}

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-md border bg-background p-3">
      <legend className="px-1 text-xs font-semibold uppercase text-muted-foreground">{title}</legend>
      <div className="mt-1 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
    </fieldset>
  );
}

function CheckboxOption({
  value,
  checked,
  onChange,
}: {
  value: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const [localChecked, setLocalChecked] = useState(checked);

  return (
    <label className="flex min-h-7 items-center gap-2 text-sm">
      <input
        type="checkbox"
        value={value}
        checked={localChecked}
        onChange={(event) => {
          const nextChecked = event.currentTarget.checked;
          setLocalChecked(nextChecked);
          onChange(nextChecked);
        }}
        className="h-4 w-4 rounded border-input"
      />
      <span>{value}</span>
    </label>
  );
}

function SavedFilters({ filters, basePath }: { filters: SavedJobFilterRecord[]; basePath: string }) {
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
              },
              basePath,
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

function ActivePreview({ filters, basePath }: { filters: NormalizedJobFilters; basePath: string }) {
  const labels = [
    filters.q.trim() ? `Search: ${filters.q.trim()}` : "",
    ...filters.types,
    ...filters.regions,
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
        <Link href={buildJobFilterHref({ q: "", types: [], regions: [] }, basePath)}>Clear</Link>
      </Button>
    </div>
  );
}
