import type { Metadata } from "next";
import Link from "next/link";
import { Check, Database } from "lucide-react";
import { notFound } from "next/navigation";

import { updateApplicationStatusAction } from "@/app/actions/applications";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { requirePageUser } from "@/lib/auth";
import { getApplicationForUser, listApplicationEvents } from "@/lib/db/queries";
import { applicationStatuses } from "@/lib/domain";
import { coalesceTimelineEvents, splitStatusChangeBody } from "@/lib/timeline";
import { formatDate, titleize } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Application details",
  description: "Review status, notes, and history for a private tracked application.",
};

export default async function TrackerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requirePageUser(`/dashboard/tracker/${id}`);
  const [application, events] = await Promise.all([
    getApplicationForUser(id, user.id),
    listApplicationEvents(id, user.id),
  ]);
  if (!application) {
    notFound();
  }

  const title = application.job?.positionName || application.externalTitle;
  const organization = application.job?.university || application.externalOrganization;
  const timelineEntries = coalesceTimelineEvents(events);

  return (
    <div className="grid gap-5">
      <section className="rounded-md border bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold sm:text-3xl">{title}</h1>
            <p className="mt-1 text-muted-foreground">{organization || "External opportunity"}</p>
          </div>
          <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
            {application.job ? (
              <Button asChild variant="outline" size="sm" className="w-full sm:w-auto">
                <Link href={`/jobs/${application.job.slug}`}>
                  <Database className="h-4 w-4" />
                  Public post
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
        <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Detail label="Status" value={titleize(application.status)} />
          <Detail label="Priority" value={titleize(application.priority)} />
          <Detail label="Deadline" value={formatDate(application.deadline)} />
          <Detail label="Created" value={formatDate(application.createdAt.slice(0, 10))} />
        </dl>
      </section>

      <form action={updateApplicationStatusAction} className="rounded-md border bg-muted/15">
        <input type="hidden" name="applicationId" value={application.id} />
        <div className="grid gap-3 p-4 lg:grid-cols-[220px_minmax(0,1fr)]">
          <div className="grid gap-1.5">
            <Label htmlFor="status" className="text-xs font-semibold uppercase text-muted-foreground">
              Status
            </Label>
            <Select id="status" name="status" defaultValue={application.status} className="h-10 bg-background">
              {applicationStatuses.map((status) => (
                <option key={status} value={status}>
                  {titleize(status)}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="note" className="text-xs font-semibold uppercase text-muted-foreground">
              Note
            </Label>
            <Textarea
              id="note"
              name="note"
              rows={2}
              className="min-h-16 resize-y bg-background"
              placeholder="Add context, follow-up, or decision notes..."
            />
          </div>
        </div>
        <div className="flex justify-end border-t px-4 py-3">
          <Button type="submit" className="h-10 w-full px-4 sm:w-auto">
            <Check className="h-4 w-4" />
            Update
          </Button>
        </div>
      </form>

      <section className="rounded-md border bg-card p-4 sm:p-5">
        <h2 className="font-semibold">Timeline</h2>
        <div className="mt-4 grid gap-3">
          {timelineEntries.map((event) => (
            <TimelineEventCard key={event.id} event={event} />
          ))}
          {timelineEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground">No timeline events yet.</p>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function TimelineEventCard({
  event,
}: {
  event: ReturnType<typeof coalesceTimelineEvents>[number];
}) {
  const statusEvent = event.eventType === "status_changed" ? splitStatusChangeBody(event.body) : null;
  const note = event.note || statusEvent?.note || "";
  const body = statusEvent ? statusEvent.statusChange : event.body;

  return (
    <div className="rounded-md border bg-background p-3">
      <div className="flex items-center justify-between gap-3">
        <Badge variant="neutral">{titleize(event.eventType)}</Badge>
        <time className="text-xs text-muted-foreground">{new Date(event.occurredAt).toLocaleString()}</time>
      </div>
      {body ? <p className="mt-2 text-sm text-muted-foreground">{body}</p> : null}
      {note ? (
        <p className="mt-2 whitespace-pre-line text-sm text-foreground">{note}</p>
      ) : null}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm">{value}</dd>
    </div>
  );
}
