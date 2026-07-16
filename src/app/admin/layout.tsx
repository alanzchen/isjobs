import { DashboardShell } from "@/components/dashboard-shell";
import { requirePageAdmin } from "@/lib/auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageAdmin("/admin/users");
  return (
    <DashboardShell user={user} showModeration>
      {children}
    </DashboardShell>
  );
}
