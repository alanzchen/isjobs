import Link from "next/link";

import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";
import { listPublicJobEditAccessForUser } from "@/lib/db/queries";
import { getJobEditHref } from "@/lib/job-edit-access";

export async function PersonalizedJobEditButton({ jobId }: { jobId: string }) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return null;
  }

  const [editAccess] = await listPublicJobEditAccessForUser(currentUser.id, [jobId]);
  if (!editAccess) {
    return null;
  }

  return (
    <Button asChild variant="outline" className="w-full sm:w-auto">
      <Link href={getJobEditHref(editAccess)}>Edit</Link>
    </Button>
  );
}
