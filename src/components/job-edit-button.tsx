import Link from "next/link";
import { Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";
import { listPublicJobEditAccessForUser } from "@/lib/db/queries";
import { getJobEditHref } from "@/lib/job-edit-access";

export async function getPersonalizedJobEditHref(jobId: string): Promise<string | undefined> {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return undefined;
  }

  const [editAccess] = await listPublicJobEditAccessForUser(currentUser.id, [jobId]);
  if (!editAccess) {
    return undefined;
  }

  return getJobEditHref(editAccess);
}

export async function PersonalizedJobEditButton({
  jobId,
  editHrefPromise,
}: {
  jobId: string;
  editHrefPromise?: Promise<string | undefined>;
}) {
  const editHref = await (editHrefPromise ?? getPersonalizedJobEditHref(jobId));
  if (!editHref) {
    return null;
  }

  return (
    <Button
      asChild
      variant="ghost"
      size="sm"
      className="hidden min-h-10 shrink-0 px-3 text-muted-foreground sm:inline-flex"
    >
      <Link href={editHref}>
        <Pencil aria-hidden="true" className="h-4 w-4" />
        Edit listing
      </Link>
    </Button>
  );
}
