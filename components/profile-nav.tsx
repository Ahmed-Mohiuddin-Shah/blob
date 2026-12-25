"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import {
  ChevronDown,
  Clock,
  Flag,
  Heart,
  History,
  ImageIcon,
  LayoutDashboard,
  Link2,
  PanelsTopLeft,
  Pencil,
  Printer,
  ScrollText,
  Server,
  Settings,
  Smartphone,
  Sparkles,
  Upload,
  Users,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import { BranchedMenu, type BranchedItem } from "@/components/branched-menu";

type Props = {
  canUpload: boolean;
  isAdmin: boolean;
  isSuperadmin: boolean;
  pendingCount: number;
  needsEditCount: number;
  claimsCount: number;
  blobberEditsCount: number;
  blobberAssocCount: number;
};

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  active: (pathname: string) => boolean;
  badge?: number;
  admin?: boolean;
  superadmin?: boolean;
};

type NavSection = {
  title: string;
  items: NavItem[];
};

export function ProfileNav({
  canUpload,
  isAdmin,
  isSuperadmin,
  pendingCount,
  needsEditCount,
  claimsCount,
  blobberEditsCount,
  blobberAssocCount,
}: Props) {
  const pathname = usePathname();

  const sections: NavSection[] = useMemo(
    () => [
      {
        title: "Library",
        items: [
          {
            href: "/profile",
            label: "Overview",
            icon: LayoutDashboard,
            active: (p) => p === "/profile",
          },
          {
            href: "/profile/uploads",
            label: "Uploads",
            icon: ImageIcon,
            active: (p) => p.startsWith("/profile/uploads"),
          },
          {
            href: "/profile/favourites",
            label: "Favourites",
            icon: Heart,
            active: (p) => p.startsWith("/profile/favourites"),
          },
          {
            href: "/profile/prints",
            label: "Prints",
            icon: Printer,
            active: (p) => p.startsWith("/profile/prints"),
          },
        ],
      },
      {
        title: "Moderation",
        items: [
          {
            href: "/profile/pending",
            label: "Pending",
            icon: Clock,
            active: (p) => p.startsWith("/profile/pending"),
            badge: pendingCount,
          },
          {
            href: "/profile/edits",
            label: "Edits",
            icon: Pencil,
            active: (p) => p.startsWith("/profile/edits"),
            badge: needsEditCount,
          },
          {
            href: "/profile/claims",
            label: "Claims",
            icon: Flag,
            active: (p) => p.startsWith("/profile/claims"),
            badge: claimsCount,
            admin: true,
          },
          {
            href: "/profile/blobber-edits",
            label: "Blobber edits",
            icon: Pencil,
            active: (p) => p.startsWith("/profile/blobber-edits"),
            badge: blobberEditsCount,
            admin: true,
          },
        ],
      },
      {
        title: "Blobber",
        items: [
          {
            href: "/profile/blobber",
            label: "Blobber",
            icon: Sparkles,
            active: (p) =>
              p === "/profile/blobber" || p.startsWith("/profile/blobber/"),
          },
          {
            href: "/profile/blobber-associations",
            label: "Associations",
            icon: Link2,
            active: (p) => p.startsWith("/profile/blobber-associations"),
            badge: blobberAssocCount,
            admin: true,
          },
          {
            href: "/profile/unlinked-blobbers",
            label: "Unlinked",
            icon: Users,
            active: (p) => p.startsWith("/profile/unlinked-blobbers"),
            admin: true,
          },
        ],
      },
      {
        title: "Account",
        items: [
          {
            href: "/profile/settings",
            label: "Settings",
            icon: Settings,
            active: (p) => p.startsWith("/profile/settings"),
          },
        ],
      },
      {
        title: "System",
        items: [
          {
            href: "/profile/history",
            label: "History",
            icon: History,
            active: (p) => p.startsWith("/profile/history"),
            admin: true,
          },
          {
            href: "/profile/workers",
            label: "Workers",
            icon: Server,
            active: (p) => p.startsWith("/profile/workers"),
            admin: true,
          },
          {
            href: "/profile/logs",
            label: "Logs",
            icon: ScrollText,
            active: (p) => p.startsWith("/profile/logs"),
            superadmin: true,
          },
          {
            href: "/profile/prompts",
            label: "Prompts",
            icon: Wand2,
            active: (p) => p.startsWith("/profile/prompts"),
            superadmin: true,
          },
          {
            href: "/profile/landing",
            label: "Landing",
            icon: PanelsTopLeft,
            active: (p) => p.startsWith("/profile/landing"),
            superadmin: true,
          },
          {
            href: "/profile/app-version",
            label: "App version",
            icon: Smartphone,
            active: (p) => p.startsWith("/profile/app-version"),
            superadmin: true,
          },
          {
            href: "/profile/users",
            label: "Manage users",
            icon: Users,
            active: (p) => p.startsWith("/profile/users"),
            admin: true,
          },
        ],
      },
    ],
    [
      pendingCount,
      needsEditCount,
      claimsCount,
      blobberEditsCount,
      blobberAssocCount,
    ],
  );

  const visibleSections = sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (item.superadmin) return isSuperadmin;
        if (item.admin) return isAdmin;
        return true;
      }),
    }))
    .filter((s) => s.items.length);

  const branchedItems: BranchedItem[] = visibleSections.map((section) => ({
    label: section.title,
    children: section.items.map((item) => ({
      value: item.href,
      label: item.label,
      href: item.href,
      icon: item.icon,
      badge: item.badge,
    })),
  }));

  const activeValue =
    visibleSections
      .flatMap((s) => s.items)
      .find((item) => item.active(pathname))?.href ?? "";

  const defaultOpen = visibleSections
    .map((s, i) => (s.items.some((item) => item.active(pathname)) ? i : -1))
    .filter((i) => i >= 0);

  const here = visibleSections
    .flatMap((s) => s.items)
    .find((item) => item.href === activeValue);
  const waiting = visibleSections
    .flatMap((s) => s.items)
    .reduce((n, item) => n + (item.badge ?? 0), 0);

  const menu = (
    <BranchedMenu
      items={branchedItems}
      defaultOpen={defaultOpen.length ? defaultOpen : 0}
      activeValue={activeValue}
    />
  );

  return (
    <aside className="w-full shrink-0 sm:w-56">
      {/* On a phone the page comes first: the menu folds into one row, and closes on every move. */}
      <details key={pathname} className="group sm:hidden">
        <summary className="btn btn-quiet w-full cursor-pointer list-none justify-between [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2">
            {here ? (
              <here.icon className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            ) : null}
            {here?.label ?? "Profile menu"}
          </span>
          <span className="flex items-center gap-2">
            {waiting ? (
              <span className="rounded-full bg-foreground px-2 py-0.5 text-xs text-background">
                {waiting} waiting
              </span>
            ) : null}
            <ChevronDown
              className="h-4 w-4 transition-transform duration-200 group-open:rotate-180"
              strokeWidth={1.75}
              aria-hidden
            />
          </span>
        </summary>
        <nav aria-label="Profile" className="pt-4">
          {menu}
        </nav>
      </details>

      <nav aria-label="Profile" className="hidden sm:block">
        {menu}
        {canUpload ? (
          <Link href="/upload" className="btn btn-quiet mt-4">
            <Upload className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            Upload sticker
          </Link>
        ) : null}
      </nav>
    </aside>
  );
}
