import type { Metadata } from "next";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requirePageUser } from "@/lib/auth";
import { listSubmittedJobsForUser } from "@/lib/db/queries";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Submissions",
  description: "Review the moderation status of jobs you submitted.",
};

export default async function SubmissionsPage() {
  const user = await requirePageUser("/dashboard/submissions");
  const jobs = await listSubmittedJobsForUser(user.id);

  return (
    <div className="grid gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold sm:text-3xl">Submissions</h1>
          <p className="mt-1 text-sm text-muted-foreground">Review state for jobs you added to the database.</p>
        </div>
        <Button asChild className="w-full sm:w-auto">
          <Link href="/dashboard/jobs/new">Submit job</Link>
        </Button>
      </div>
      <div className="overflow-hidden rounded-md border bg-card">
        <div className="divide-y sm:hidden">
          {jobs.map((job) => (
            <article key={job.id} className="grid gap-3 p-3">
              <div className="min-w-0">
                <h2 className="line-clamp-2 text-sm font-semibold leading-5">{job.positionName}</h2>
                <div className="mt-2">
                  <Badge variant={job.status === "published" ? "success" : "warning"}>{job.status}</Badge>
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="font-semibold uppercase text-muted-foreground">Deadline</dt>
                  <dd className="mt-0.5">{formatDate(job.deadline)}</dd>
                </div>
                <div>
                  <dt className="font-semibold uppercase text-muted-foreground">Created</dt>
                  <dd className="mt-0.5">{formatDate(job.createdAt.slice(0, 10))}</dd>
                </div>
              </dl>
            </article>
          ))}
          {jobs.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">No submissions yet.</div>
          ) : null}
        </div>

        <div className="hidden sm:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Position</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Deadline</TableHead>
                <TableHead>Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {jobs.map((job) => (
                <TableRow key={job.id}>
                  <TableCell>{job.positionName}</TableCell>
                  <TableCell>
                    <Badge variant={job.status === "published" ? "success" : "warning"}>{job.status}</Badge>
                  </TableCell>
                  <TableCell>{formatDate(job.deadline)}</TableCell>
                  <TableCell>{formatDate(job.createdAt.slice(0, 10))}</TableCell>
                </TableRow>
              ))}
              {jobs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                    No submissions yet.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
