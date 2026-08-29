import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { notFound } from "next/navigation";

import { UniversityPagination } from "@/components/university-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  deferPublicDataToRequestWhenDatabaseUnavailable,
  listPublicUniversitiesPage,
} from "@/lib/public-data";
import {
  maximumUniversitySearchLength,
  normalizeUniversityDirectoryFilters,
  publicUniversitiesPageSize,
  type UniversityClassificationRecord,
  type UniversityDirectoryRecord,
  type UniversityResearchFilter,
} from "@/lib/university-records";

type UniversitySearchParams = Record<
  string,
  string | string[] | undefined
>;

const researchOptions: Array<{
  label: string;
  value: UniversityResearchFilter;
}> = [
  { value: "r1", label: "R1" },
  { value: "r2", label: "R2" },
  { value: "rcu", label: "Research Colleges and Universities" },
  { value: "none", label: "No research designation" },
  { value: "unavailable", label: "Not available" },
];

const universityDirectoryDescription =
  "Browse universities represented across IS Jobs seasons, including Carnegie classifications when available.";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<UniversitySearchParams>;
}): Promise<Metadata> {
  const filters = normalizeUniversityDirectoryFilters(await searchParams);
  const hasFilters = Boolean(filters.q || filters.research);
  const canonical = !hasFilters && filters.page > 1
    ? `/universities?page=${filters.page}`
    : "/universities";

  return {
    title: "Universities",
    description: universityDirectoryDescription,
    alternates: { canonical },
    ...(hasFilters ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function UniversitiesPage({
  searchParams,
}: {
  searchParams: Promise<UniversitySearchParams>;
}) {
  return UniversitiesPageContent({ searchParams });
}

export async function UniversitiesPageContent({
  searchParams,
}: {
  searchParams: Promise<UniversitySearchParams>;
}) {
  await deferPublicDataToRequestWhenDatabaseUnavailable();
  const filters = normalizeUniversityDirectoryFilters(await searchParams);
  const { universities, totalCount } = await listPublicUniversitiesPage(filters);
  if (filters.page > 1 && universities.length === 0) notFound();

  const firstResult = universities.length > 0
    ? (filters.page - 1) * publicUniversitiesPageSize + 1
    : 0;
  const lastResult = firstResult + universities.length - 1;
  const hasFilters = Boolean(filters.q || filters.research);
  const summary = universities.length === 0
    ? hasFilters
      ? "No universities match your search."
      : "No universities with published IS Jobs records are available."
    : `Showing ${firstResult}–${lastResult} of ${totalCount} ${
        totalCount === 1 ? "university" : "universities"
      }${hasFilters ? " matching your search" : ""}.`;

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6"
    >
      <div className="border-b pb-5">
        <h1 className="text-2xl font-semibold sm:text-3xl">Universities</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
          Explore institutions represented in published IS Jobs records across every
          season. Carnegie classifications are shown as separate research and
          institutional dimensions when available.
        </p>
      </div>

      <form
        action="/universities"
        method="get"
        className="mt-5 grid gap-3 rounded-md border bg-card p-4 md:grid-cols-[minmax(0,1fr)_minmax(14rem,20rem)_auto] md:items-end"
      >
        <div>
          <label htmlFor="university-search" className="text-sm font-medium">
            Search universities
          </label>
          <Input
            id="university-search"
            name="q"
            defaultValue={filters.q}
            maxLength={maximumUniversitySearchLength}
            placeholder="Name, alias, or location"
            className="mt-1.5"
          />
        </div>
        <div>
          <label htmlFor="university-research" className="text-sm font-medium">
            Research designation
          </label>
          <Select
            id="university-research"
            name="research"
            defaultValue={filters.research ?? ""}
            className="mt-1.5"
          >
            <option value="">All designations</option>
            {researchOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-2 md:flex">
          <Button type="submit">
            <Search aria-hidden="true" className="h-4 w-4" />
            Search
          </Button>
          {hasFilters ? (
            <Button asChild variant="outline">
              <Link href="/universities">Clear</Link>
            </Button>
          ) : null}
        </div>
      </form>

      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="mt-4 text-sm text-muted-foreground"
      >
        {summary}
      </p>

      {universities.length > 0 ? (
        <div className="mt-3 rounded-md border bg-card">
          <Table
            className="min-w-[48rem]"
            scrollRegionLabel="University directory table"
          >
            <caption className="sr-only">
              Universities with published IS Jobs records
            </caption>
            <TableHeader>
              <TableRow>
                <TableHead>University</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Research designation</TableHead>
                <TableHead>Institutional classification</TableHead>
                <TableHead className="text-right">Seasons</TableHead>
                <TableHead className="text-right">Openings</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {universities.map((university) => (
                <UniversityRow key={university.slug} university={university} />
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="mt-3 rounded-md border bg-card px-4 py-10 text-center">
          <h2 className="text-base font-semibold">
            {hasFilters
              ? "No universities match your search."
              : "No universities are available yet."}
          </h2>
          {hasFilters ? (
            <p className="mt-1 text-sm text-muted-foreground">
              Try a different name or remove the research designation filter.
            </p>
          ) : null}
        </div>
      )}

      <UniversityPagination
        ariaLabel="University directory pages"
        basePath="/universities"
        currentPage={filters.page}
        pageSize={publicUniversitiesPageSize}
        query={{ q: filters.q, research: filters.research ?? "" }}
        totalCount={totalCount}
      />
    </main>
  );
}

function UniversityRow({ university }: { university: UniversityDirectoryRecord }) {
  return (
    <TableRow>
      <TableCell>
        <Link
          href={`/universities/${encodeURIComponent(university.slug)}`}
          prefetch={false}
          className="font-medium text-primary hover:underline"
        >
          {university.name}
        </Link>
      </TableCell>
      <TableCell>{formatUniversityLocation(university)}</TableCell>
      <TableCell>
        <ClassificationLabel classification={university.researchClassification} />
      </TableCell>
      <TableCell>
        <ClassificationLabel classification={university.institutionalClassification} />
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {university.publishedSeasonCount}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {university.publishedJobCount}
      </TableCell>
    </TableRow>
  );
}

function ClassificationLabel({
  classification,
}: {
  classification: UniversityClassificationRecord | null;
}) {
  return classification ? (
    <Badge variant="neutral" className="whitespace-normal">
      {classification.label}
    </Badge>
  ) : (
    <span className="text-muted-foreground">Not available</span>
  );
}

function formatUniversityLocation(
  university: Pick<
    UniversityDirectoryRecord,
    "city" | "stateProvince" | "country"
  >,
): string {
  return [university.city, university.stateProvince, university.country]
    .filter(Boolean)
    .join(", ") || "Not provided";
}
