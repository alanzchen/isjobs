import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CollectionPagination } from "@/components/collection-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  buildAdminUserListHref,
  normalizeAdminUserFilters,
} from "@/lib/admin-user-management";
import { requirePageAdmin } from "@/lib/auth";
import { listAdminUsers } from "@/lib/db/queries";
import { userRoles } from "@/lib/domain-values";
import { normalizeJobPage, type SearchParamValue } from "@/lib/job-filter-utils";
import { formatDate, titleize } from "@/lib/utils";

export const metadata: Metadata = {
  title: "User administration",
  description: "Manage IS Jobs accounts, access, roles, and moderator grants.",
};

const adminPageSize = 50;
const maximumCollectionPage = 200;

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  await requirePageAdmin("/admin/users");
  const params = await searchParams;
  const filters = normalizeAdminUserFilters(params);
  const page = normalizeJobPage(params.page);
  if (page > maximumCollectionPage) notFound();
  const rows = await listAdminUsers({
    ...filters,
    limit: adminPageSize + 1,
    offset: (page - 1) * adminPageSize,
  });
  const hasNextPage = rows.length > adminPageSize;
  const users = rows.slice(0, adminPageSize);
  if (page > 1 && users.length === 0) notFound();

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">User administration</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage account access, site roles, and community moderator assignments.
        </p>
      </div>
      <form method="get" className="grid gap-3 rounded-md border bg-card p-3 md:grid-cols-[minmax(0,1fr)_180px_180px_auto]">
        <Input name="q" type="search" defaultValue={filters.q} placeholder="Name, username, or user ID" aria-label="Search users" />
        <Select name="role" defaultValue={filters.role ?? ""} aria-label="Filter by role">
          <option value="">All roles</option>
          {userRoles.map((role) => <option key={role} value={role}>{titleize(role)}</option>)}
        </Select>
        <Select name="status" defaultValue={filters.status ?? ""} aria-label="Filter by status">
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </Select>
        <Button type="submit">Apply filters</Button>
      </form>
      <div className="overflow-hidden rounded-md border bg-card">
        <Table className="block sm:table">
          <caption className="sr-only">User accounts</caption>
          <TableHeader className="hidden sm:table-header-group">
            <TableRow>
              <TableHead>User</TableHead><TableHead>Role</TableHead><TableHead>Status</TableHead>
              <TableHead>Sign-in</TableHead><TableHead>Created</TableHead><TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="block divide-y sm:table-row-group sm:divide-y-0">
            {users.map((user) => (
              <TableRow key={user.id} className="grid gap-3 p-3 sm:table-row sm:p-0">
                <TableCell className="block p-0 sm:table-cell sm:px-3 sm:py-2">
                  <div className="font-medium">{user.name}</div>
                  <div className="max-w-64 truncate font-mono text-xs text-muted-foreground" title={user.id}>{user.id}</div>
                  {user.passwordUsername ? <div className="text-xs text-muted-foreground">@{user.passwordUsername}</div> : null}
                </TableCell>
                <ResponsiveCell label="Role"><Badge variant="neutral">{titleize(user.role)}</Badge></ResponsiveCell>
                <ResponsiveCell label="Status"><Badge variant={user.suspendedAt ? "warning" : "success"}>{user.suspendedAt ? "Suspended" : "Active"}</Badge></ResponsiveCell>
                <ResponsiveCell label="Sign-in">{[user.hasPasskey ? "Passkey" : "", user.passwordUsername ? "Password" : ""].filter(Boolean).join(" + ") || "None"}</ResponsiveCell>
                <ResponsiveCell label="Created">{formatDate(user.createdAt.slice(0, 10))}</ResponsiveCell>
                <TableCell className="block p-0 sm:table-cell sm:px-3 sm:py-2 sm:text-right">
                  <Button asChild variant="outline" size="sm"><Link href={`/admin/users/${user.id}`}>Manage</Link></Button>
                </TableCell>
              </TableRow>
            ))}
            {users.length === 0 ? <TableRow className="block sm:table-row"><TableCell colSpan={6} className="block py-10 text-center text-muted-foreground sm:table-cell">No accounts match these filters.</TableCell></TableRow> : null}
          </TableBody>
        </Table>
      </div>
      <CollectionPagination basePath={buildAdminUserListHref(filters)} currentPage={page} hasNextPage={hasNextPage} />
    </div>
  );
}

function ResponsiveCell({ label, children }: { label: string; children: React.ReactNode }) {
  return <TableCell className="flex items-center justify-between gap-3 p-0 text-xs sm:table-cell sm:px-3 sm:py-2 sm:text-sm"><span className="font-semibold uppercase text-muted-foreground sm:hidden">{label}: </span><span>{children}</span></TableCell>;
}
