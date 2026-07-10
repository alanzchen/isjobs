import type { Metadata } from "next";

import { archiveJobAction, approveJobAction, rejectJobAction } from "@/app/actions/jobs";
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
import { requirePageModerator } from "@/lib/auth";
import { listModerationJobs } from "@/lib/db/queries";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Job moderation",
  description: "Review and manage submitted Information Systems job listings.",
};

export default async function ModerationJobsPage() {
  const user = await requirePageModerator("/moderation/jobs");
  const jobs = await listModerationJobs(user);

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6">
      <div className="mb-5 border-b pb-4">
        <h1 className="text-2xl font-semibold sm:text-3xl">Job moderation</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Approve pending submissions, archive stale openings, and keep the public database clean.
        </p>
      </div>
      <div className="overflow-hidden rounded-md border bg-card">
        <div className="divide-y sm:hidden">
          {jobs.map((job) => (
            <article key={job.id} className="grid gap-3 p-3">
              <div className="min-w-0">
                <h2 className="line-clamp-2 text-sm font-semibold leading-5">{job.positionName}</h2>
                <a href={job.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex text-xs text-primary hover:underline">
                  Open source posting
                </a>
                <p className="mt-2 text-sm font-medium leading-5">{job.university}</p>
                <p className="text-xs leading-5 text-muted-foreground">
                  {job.schoolDepartment || "Department not specified"}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant={job.status === "published" ? "success" : "warning"}>{job.status}</Badge>
                <Badge variant="neutral">{job.seasonName}</Badge>
              </div>

              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="font-semibold uppercase text-muted-foreground">Deadline</dt>
                  <dd className="mt-0.5">{formatDate(job.deadline)}</dd>
                </div>
              </dl>

              <ModerationActions jobId={job.id} status={job.status} mobile />
            </article>
          ))}
          {jobs.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">
              No jobs require moderation.
            </div>
          ) : null}
        </div>

        <div className="hidden sm:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Position</TableHead>
                <TableHead>Institution</TableHead>
                <TableHead>Season</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Deadline</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {jobs.map((job) => (
                <TableRow key={job.id}>
                  <TableCell>
                    <div className="font-medium">{job.positionName}</div>
                    <a href={job.url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">
                      Open source posting
                    </a>
                  </TableCell>
                  <TableCell>
                    <div>{job.university}</div>
                    <div className="text-xs text-muted-foreground">{job.schoolDepartment}</div>
                  </TableCell>
                  <TableCell>{job.seasonName}</TableCell>
                  <TableCell>
                    <Badge variant={job.status === "published" ? "success" : "warning"}>{job.status}</Badge>
                  </TableCell>
                  <TableCell>{formatDate(job.deadline)}</TableCell>
                  <TableCell>
                    <ModerationActions jobId={job.id} status={job.status} />
                  </TableCell>
                </TableRow>
              ))}
              {jobs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                    No jobs require moderation.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      </div>
    </main>
  );
}

function ModerationActions({
  jobId,
  status,
  mobile = false,
}: {
  jobId: string;
  status: string;
  mobile?: boolean;
}) {
  const buttonClassName = mobile ? "w-full" : "";
  return (
    <div className={mobile ? "grid grid-cols-2 gap-2" : "flex justify-end gap-2"}>
      {status === "pending" ? (
        <>
          <form action={approveJobAction}>
            <input type="hidden" name="jobId" value={jobId} />
            <Button type="submit" size="sm" className={buttonClassName}>
              Approve
            </Button>
          </form>
          <form action={rejectJobAction}>
            <input type="hidden" name="jobId" value={jobId} />
            <Button type="submit" size="sm" variant="outline" className={buttonClassName}>
              Reject
            </Button>
          </form>
        </>
      ) : null}
      <form action={archiveJobAction} className={mobile ? "col-span-2" : undefined}>
        <input type="hidden" name="jobId" value={jobId} />
        <Button type="submit" size="sm" variant={mobile ? "outline" : "ghost"} className={buttonClassName}>
          Archive
        </Button>
      </form>
    </div>
  );
}
