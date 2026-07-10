import type { Metadata } from "next";
import Link from "next/link";
import { Database, Plus } from "lucide-react";

import { moveApplicationStatusAction } from "@/app/actions/applications";
import { TrackerView } from "@/components/tracker-view";
import { Button } from "@/components/ui/button";
import { requirePageUser } from "@/lib/auth";
import { listApplicationsForUser } from "@/lib/db/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Tracker",
  description: "Manage your private job-market application tracker.",
};

export default async function TrackerPage() {
  const user = await requirePageUser("/dashboard/tracker");
  const applications = await listApplicationsForUser(user.id);

  return (
    <div className="grid gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold sm:text-3xl">Tracker</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Private job-market lifecycle table linked to public posts when possible.
          </p>
        </div>
        <div className="grid gap-2 sm:flex sm:flex-wrap">
          <Button asChild className="w-full sm:w-auto">
            <Link href="/jobs">
              <Database className="h-4 w-4" />
              Track public job
            </Link>
          </Button>
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link href="/dashboard/jobs/new?private=true">
              <Plus className="h-4 w-4" />
              Add private job
            </Link>
          </Button>
        </div>
      </div>

      <TrackerView applications={applications} onMoveStatus={moveApplicationStatusAction} />
    </div>
  );
}
