import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, FilePlus2, ListChecks, TableProperties } from "lucide-react";

import { listApplicationsForUser, listSubmittedJobsForUser } from "@/lib/db/queries";
import { requirePageUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Dashboard",
  description: "Manage your private application tracker and public job submissions.",
};

export default async function DashboardPage() {
  const user = await requirePageUser("/dashboard");
  const [applications, submissions] = await Promise.all([
    listApplicationsForUser(user.id),
    listSubmittedJobsForUser(user.id),
  ]);

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A private control panel for job market tracking and public database contributions.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <Panel icon={ListChecks} label="Tracker" value={String(applications.length)} href="/dashboard/tracker" />
        <Panel icon={TableProperties} label="Submitted jobs" value={String(submissions.length)} href="/dashboard/submissions" />
        <Panel icon={FilePlus2} label="New posting" value="Submit" href="/dashboard/jobs/new" />
      </div>
      <section className="rounded-md border bg-card p-4 sm:p-5">
        <h2 className="font-semibold">Recommended workflow</h2>
        <ol className="mt-3 grid gap-2 text-sm text-muted-foreground">
          <li>1. Browse the public job board and add relevant postings to the tracker.</li>
          <li>2. Add private lifecycle notes as you prepare, apply, interview, and receive outcomes.</li>
          <li>3. Submit missing IS postings back to the public database.</li>
        </ol>
      </section>
    </div>
  );
}

function Panel({
  icon: Icon,
  label,
  value,
  href,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  href: string;
}) {
  return (
    <Link href={href} className="rounded-md border bg-card p-4 hover:bg-accent/40">
      <div className="flex items-center justify-between">
        <Icon className="h-4 w-4 text-primary" />
        <ArrowRight className="h-4 w-4 text-muted-foreground" />
      </div>
      <div className="mt-4 text-2xl font-semibold">{value}</div>
      <div className="text-sm text-muted-foreground">{label}</div>
    </Link>
  );
}
