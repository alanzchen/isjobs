"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { formatSeasonLabel } from "@/lib/seasons";

type TrackerSeasonOption = {
  slug: string;
};

export function TrackerSeasonSwitcher({
  seasons,
  selectedSeasonSlug,
  currentSeasonSlug,
}: {
  seasons: TrackerSeasonOption[];
  selectedSeasonSlug: string;
  currentSeasonSlug: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <div className="grid w-full gap-1.5 sm:w-52">
      <Label htmlFor="tracker-season">Season</Label>
      <Select
        id="tracker-season"
        value={selectedSeasonSlug}
        disabled={isPending}
        aria-busy={isPending}
        onChange={(event) => {
          const seasonSlug = event.currentTarget.value;
          startTransition(() => {
            router.push(`/dashboard/tracker?season=${encodeURIComponent(seasonSlug)}`);
          });
        }}
      >
        {seasons.map((season) => (
          <option key={season.slug} value={season.slug}>
            {formatSeasonLabel(season.slug)}
            {season.slug === currentSeasonSlug ? " (Current)" : ""}
          </option>
        ))}
      </Select>
    </div>
  );
}
