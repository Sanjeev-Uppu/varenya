import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  BookOpen,
  Users,
  MessageSquare,
  ExternalLink,
  LogOut,
  Bell,
} from "lucide-react";

import { useAuth } from "../features/auth/AuthContext";
import { useMessagingUnread } from "../lib/useMessagingUnread";

const navItems = [
  {
    to: "/admin",
    label: "Overview",
    icon: LayoutDashboard,
    end: true,
  },
  {
    to: "/admin/courses",
    label: "Courses",
    icon: BookOpen,
    end: false,
  },
  {
    to: "/admin/students",
    label: "Students",
    icon: Users,
    end: false,
  },
  {
    to: "/admin/messages",
    label: "Messages",
    icon: MessageSquare,
    end: false,
  },
];

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;

  return (
    <span className="absolute -right-2 -top-2 flex h-[21px] min-w-[21px] items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white ring-2 ring-surface">
      {count > 99 ? "99+" : count}
    </span>
  );
}

function getPageHeading(pathname: string) {
  if (pathname === "/admin") {
    return {
      title: "Admin overview",
      description: "Monitor and manage your learning platform.",
    };
  }

  if (pathname === "/admin/courses/new") {
    return {
      title: "Create course",
      description: "Build a course and organise its learning content.",
    };
  }

  if (/^\/admin\/courses\/[^/]+\/edit\/?$/.test(pathname)) {
    return {
      title: "Edit course",
      description: "Update course information and curriculum.",
    };
  }

  if (/^\/admin\/courses\/[^/]+\/curriculum\/?$/.test(pathname)) {
    return {
      title: "Course curriculum",
      description: "Organise modules, lessons and learning resources.",
    };
  }

  if (pathname.startsWith("/admin/courses")) {
    return {
      title: "Courses",
      description: "Create, organise and manage your courses.",
    };
  }

  if (pathname.startsWith("/admin/students")) {
    return {
      title: "Students",
      description: "View and manage student accounts.",
    };
  }

  if (pathname.startsWith("/admin/messages")) {
    return {
      title: "Messages",
      description: "Review and respond to student queries.",
    };
  }

  if (pathname.startsWith("/admin/notifications")) {
    return {
      title: "Notifications",
      description: "View platform updates and notifications.",
    };
  }

  return {
    title: "Administration",
    description: "Manage your learning platform.",
  };
}

export default function AdminLayout() {
  const { signOut } = useAuth();
  const { counts } = useMessagingUnread();
  const { pathname } = useLocation();
  const pageHeading = getPageHeading(pathname);

  return (
    <div className="min-h-screen bg-bg text-ink md:flex">
      {/* SIDEBAR */}
      <aside className="flex w-full flex-col border-b border-line bg-surface md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-b-0 md:border-r">
        {/* BRAND */}
        <div className="border-b border-line px-6 py-5">
          <Link
            to="/admin"
            className="font-display text-xl font-semibold text-primary"
          >
            Varenya <span className="text-ink">Creators</span>
          </Link>

          <p className="mt-1 text-xs text-ink-muted">Administration</p>
        </div>

        {/* NAVIGATION */}
        <div className="px-4 pt-6">
          <p className="px-3 pb-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Workspace
          </p>

          <nav
            aria-label="Admin navigation"
            className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible"
          >
            {navItems.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  [
                    "flex shrink-0 items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
                    isActive
                      ? "bg-primary/10 text-primary"
                      : "text-ink-muted hover:bg-bg hover:text-ink",
                  ].join(" ")
                }
              >
                <span className="relative flex items-center justify-center">
                  <Icon
                    size={label === "Messages" ? 24 : 19}
                    strokeWidth={label === "Messages" ? 2.5 : 1.9}
                  />

                  {to === "/admin/messages" && (
                    <UnreadBadge count={counts.unread_messages} />
                  )}
                </span>

                {label}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* SIDEBAR FOOTER */}
        <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line p-4">
          <Link
            to="/"
            className="flex flex-1 items-center justify-center gap-2 rounded-md border border-line px-3 py-2 text-sm text-ink-muted hover:border-primary/30 hover:text-primary"
          >
            <ExternalLink size={16} />
            View website
          </Link>

          <button
            type="button"
            onClick={() => void signOut()}
            className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-ink-muted hover:bg-bg hover:text-ink"
          >
            <LogOut size={16} />
            Log out
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <div className="min-w-0 flex-1">
        {/* STICKY CONTEXTUAL ADMIN HEADER */}
        <header className="sticky top-0 z-40 flex min-h-[76px] items-center justify-between gap-4 border-b border-line bg-surface px-5 py-4 md:px-8">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold text-ink">
              {pageHeading.title}
            </h1>

            <p className="mt-1 hidden text-sm text-ink-muted sm:block">
              {pageHeading.description}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <NavLink
              to="/admin/messages"
              aria-label={`Student queries, ${counts.unread_messages} unread messages`}
              title="Student queries"
              className={({ isActive }) =>
                [
                  "relative flex h-10 w-10 items-center justify-center rounded-lg",
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-ink-muted hover:bg-primary/5 hover:text-primary",
                ].join(" ")
              }
            >
              <MessageSquare size={21} strokeWidth={2.2} />
              <UnreadBadge count={counts.unread_messages} />
            </NavLink>

            <NavLink
              to="/admin/notifications"
              aria-label={`Notifications, ${counts.unread_notifications} unread`}
              title="Notifications"
              className={({ isActive }) =>
                [
                  "relative flex h-10 w-10 items-center justify-center rounded-lg",
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-ink-muted hover:bg-primary/5 hover:text-primary",
                ].join(" ")
              }
            >
              <Bell size={21} />
              <UnreadBadge count={counts.unread_notifications} />
            </NavLink>
          </div>
        </header>

        {/* PAGE CONTENT
            Keep this wrapper free of fixed heights and overflow-y-auto.
            The document should provide the single natural page scrollbar. */}
        <main className="min-w-0 p-4 md:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
