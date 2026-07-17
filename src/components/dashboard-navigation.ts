import {
  ClipboardList,
  LayoutDashboard,
  ShieldCheck,
  TableProperties,
  UserRound,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

import type { PublicUser } from "@/lib/db/types";

export type DashboardNavigationItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
};

const workspaceItems: DashboardNavigationItem[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/tracker", label: "Tracker", icon: ClipboardList },
  { href: "/dashboard/submissions", label: "Submissions", icon: TableProperties },
  { href: "/dashboard/settings", label: "Account", icon: UserRound },
];

const moderationItem: DashboardNavigationItem = {
  href: "/moderation/jobs",
  label: "Moderation",
  icon: ShieldCheck,
};

const userAdminItem: DashboardNavigationItem = {
  href: "/admin/users",
  label: "User admin",
  icon: UsersRound,
};

export function getDashboardNavigationItems(
  user: PublicUser,
  showModeration = false,
): DashboardNavigationItem[] {
  const canShowModeration =
    showModeration || user.role === "moderator" || user.role === "admin";

  return [
    ...workspaceItems,
    ...(canShowModeration ? [moderationItem] : []),
    ...(user.role === "admin" ? [userAdminItem] : []),
  ];
}
