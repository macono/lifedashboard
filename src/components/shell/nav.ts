import { LayoutDashboard, ListTodo, NotebookPen, Grid2X2, Presentation, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Overview", shortLabel: "Overview", icon: LayoutDashboard },
  { href: "/tasks", label: "Tasks", shortLabel: "Tasks", icon: ListTodo },
  { href: "/journal", label: "Daily Journal", shortLabel: "Journal", icon: NotebookPen },
  { href: "/briefing", label: "Briefing Mode", shortLabel: "Briefing", icon: Presentation },
  { href: "/sections", label: "All sections", shortLabel: "Sections", icon: Grid2X2 },
];

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
