
import { Link, NavLink, Outlet } from "react-router-dom";
import {
  LayoutDashboard,
  BookOpen,
  Users,
  MessageSquare,
  ExternalLink,
  LogOut,
} from "lucide-react";
import { useAuth } from "../features/auth/AuthContext";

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

export default function AdminLayout() {
  const { signOut } = useAuth();

  return (
    <div className="min-h-screen bg-bg text-ink md:flex">
      <aside className="flex w-full flex-col border-b border-line bg-surface md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-b-0 md:border-r">
        <div className="border-b border-line px-6 py-5">
          <Link to="/admin" className="font-display text-xl font-semibold text-primary">
            Varenya <span className="text-ink">Creators</span>
          </Link>
          <p className="mt-1 text-xs text-ink-muted">
            Administration
          </p>
        </div>

        <div className="px-4 pt-6">
          <p className="px-3 pb-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Workspace
          </p>

          <nav className="flex gap-1 overflow-x-auto md:flex-col">
            {navItems.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  [
                    "flex shrink-0 items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium",
                    isActive
                      ? "bg-primary/10 text-primary"
                      : "text-ink-muted hover:bg-bg hover:text-ink",
                  ].join(" ")
                }
              >
                <Icon size={18} strokeWidth={1.8} />
                {label}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line p-4">
          <Link
            to="/"
            className="flex flex-1 items-center justify-center gap-2 rounded-md border border-line px-3 py-2 text-sm text-ink-muted hover:text-primary"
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

      <div className="min-w-0 flex-1">
        <header className="border-b border-line bg-surface px-5 py-4 md:px-8">
          <h1 className="text-lg font-semibold text-ink">
            Admin Dashboard
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Manage your learning platform.
          </p>
        </header>

        <main className="p-5 md:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
