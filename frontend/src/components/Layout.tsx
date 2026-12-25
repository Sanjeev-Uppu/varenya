
import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import {
  Menu,
  X,
  MessageSquare,
  Bell,
  UserRound,
  ChevronDown,
  type LucideIcon,
} from "lucide-react";

import { useAuth } from "../features/auth/AuthContext";
import { useFetch } from "../lib/hooks";
import type { Section } from "../lib/api";
import { useMessagingUnread } from "../lib/useMessagingUnread";

const links = [
  ["/", "Home"],
  ["/about", "About us"],
  ["/courses", "Courses"],
  ["/testimonials", "Testimonials"],
  ["/contact", "Contact us"],
];

interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  phone: string | null;
  roles: string[];
}

// --------------------------------------------------
// PROFILE AVATAR
// --------------------------------------------------

function ProfileAvatar({
  name,
  avatar,
}: {
  name: string;
  avatar?: string | null;
}) {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join("") || "U";

  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-primary/10 text-sm font-semibold text-primary">
      {avatar ? (
        <img
          src={avatar}
          alt={`${name}'s profile`}
          className="h-full w-full object-cover"
        />
      ) : (
        initials
      )}
    </span>
  );
}

// --------------------------------------------------
// HEADER ICON LINK
// --------------------------------------------------

function HeaderIconLink({
  to,
  label,
  icon: Icon,
  count,
}: {
  to: string;
  label: string;
  icon: LucideIcon;
  count: number;
}) {
  return (
    <NavLink
      to={to}
      aria-label={`${label}${count > 0 ? `, ${count} unread` : ""}`}
      title={label}
      className={({ isActive }) =>
        `relative inline-flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
          isActive
            ? "bg-primary/10 text-primary"
            : "text-ink-muted hover:bg-primary/5 hover:text-primary"
        }`
      }
    >
      <Icon size={24} strokeWidth={2.5} />

      {count > 0 && (
        <span className="absolute -right-1 -top-1 flex h-[21px] min-w-[21px] items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white ring-2 ring-bg">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </NavLink>
  );
}

// --------------------------------------------------
// GUEST PROFILE MENU
// --------------------------------------------------

function GuestProfileMenu() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((previous) => !previous)}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm text-ink-muted hover:bg-surface-muted"
      >
        <ProfileAvatar name="Guest" />
        <span>Guest</span>
        <ChevronDown size={16} />
      </button>

      {menuOpen && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-48 rounded-xl border border-line bg-bg p-2 shadow-lg"
        >
          <Link
            to="/login"
            role="menuitem"
            onClick={() => setMenuOpen(false)}
            className="block rounded-lg px-3 py-2.5 text-sm hover:bg-surface-muted"
          >
            Log in
          </Link>

          <Link
            to="/register"
            role="menuitem"
            onClick={() => setMenuOpen(false)}
            className="block rounded-lg px-3 py-2.5 text-sm text-primary hover:bg-surface-muted"
          >
            Create account
          </Link>
        </div>
      )}
    </div>
  );
}

// --------------------------------------------------
// AUTHENTICATED PROFILE MENU
// --------------------------------------------------

function AuthenticatedProfileMenu({
  signOut,
}: {
  signOut: () => Promise<void>;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  const { data: profile } = useFetch<UserProfile>("/me");

  const displayName =
    profile?.full_name?.trim() || "My Account";

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((previous) => !previous)}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        className="flex max-w-[210px] items-center gap-2 rounded-xl border border-line px-2.5 py-2 hover:bg-surface-muted"
      >
        <ProfileAvatar
          name={displayName}
          avatar={profile?.avatar_url}
        />

        <span className="max-w-[115px] truncate text-sm font-medium text-ink">
          {displayName}
        </span>

        <ChevronDown
          size={16}
          className="shrink-0 text-ink-muted"
        />
      </button>

      {menuOpen && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-56 rounded-xl border border-line bg-bg p-2 shadow-lg"
        >
          <div className="border-b border-line px-3 py-3">
            <p className="truncate text-sm font-semibold text-ink">
              {displayName}
            </p>

            <p className="mt-1 truncate text-xs text-ink-muted">
              {profile?.email ?? ""}
            </p>
          </div>

          <Link
            to="/profile"
            role="menuitem"
            onClick={() => setMenuOpen(false)}
            className="block rounded-lg px-3 py-2.5 text-sm hover:bg-surface-muted"
          >
            My Profile
          </Link>

          <Link
            to="/dashboard"
            role="menuitem"
            onClick={() => setMenuOpen(false)}
            className="block rounded-lg px-3 py-2.5 text-sm hover:bg-surface-muted"
          >
            My Learning
          </Link>

          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              setSignOutError("");

              try {
                await signOut();
                setMenuOpen(false);
              } catch (error) {
                console.error("Logout failed:", error);
                setSignOutError(
                  "Unable to log out. Please try again."
                );
              }
            }}
            className="block w-full rounded-lg px-3 py-2.5 text-left text-sm text-red-600 hover:bg-red-50"
          >
            Log out
          </button>

          {signOutError && (
            <p
              className="px-3 py-2 text-xs text-red-600"
              role="alert"
            >
              {signOutError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// --------------------------------------------------
// LAYOUT
// --------------------------------------------------

export function Layout() {
  const [open, setOpen] = useState(false);

  const { session, signOut } = useAuth();
  const { counts } = useMessagingUnread();

  const { data: sections } = useFetch<Section[]>("/content");

  const footer = sections?.find(
    (s) => s.key === "footer"
  )?.content;

  const contact = sections?.find(
    (s) => s.key === "contact_info"
  )?.content;

  const cls = ({ isActive }: { isActive: boolean }) =>
    `text-sm ${
      isActive
        ? "text-primary font-medium"
        : "text-ink-muted hover:text-ink"
    }`;

  return (
    <div className="flex min-h-screen flex-col">
      {/* HEADER */}
      <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
        <div className="container-page flex h-16 items-center justify-between">
          <Link
            to="/"
            className="font-display text-xl font-semibold text-primary"
          >
            Varenya <span className="text-ink">Creators</span>
          </Link>

          {/* DESKTOP NAVIGATION */}
          <nav
            aria-label="Main"
            className="hidden items-center gap-7 md:flex"
          >
            {links.map(([to, label]) => (
              <NavLink
                key={to}
                to={to}
                end
                className={cls}
              >
                {label}
              </NavLink>
            ))}
          </nav>

          {/* DESKTOP AUTHENTICATION */}
          <div className="hidden items-center gap-3 md:flex">
            {session ? (
              <>
                <Link
                  to="/dashboard"
                  className="btn-outline"
                >
                  My learning
                </Link>

                <HeaderIconLink
                  to="/messages"
                  label="Messages"
                  icon={MessageSquare}
                  count={counts.unread_messages}
                />

                <HeaderIconLink
                  to="/notifications"
                  label="Notifications"
                  icon={Bell}
                  count={counts.unread_notifications}
                />

                <AuthenticatedProfileMenu signOut={signOut} />
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="text-sm text-ink-muted hover:text-ink"
                >
                  Log in
                </Link>

                <Link
                  to="/register"
                  className="btn-primary"
                >
                  Get started
                </Link>

                <GuestProfileMenu />
              </>
            )}
          </div>

          {/* MOBILE MENU BUTTON */}
          <button
            type="button"
            className="md:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>

        {/* MOBILE NAVIGATION */}
        {open && (
          <div className="border-t border-line md:hidden">
            <nav
              aria-label="Mobile"
              className="container-page flex flex-col gap-4 py-4"
              onClick={() => setOpen(false)}
            >
              {links.map(([to, label]) => (
                <NavLink
                  key={to}
                  to={to}
                  end
                  className={cls}
                >
                  {label}
                </NavLink>
              ))}

              {session ? (
                <>
                  <Link
                    to="/dashboard"
                    className="btn-outline"
                  >
                    My learning
                  </Link>

                  <Link
                    to="/profile"
                    className="flex items-center gap-2 text-sm text-ink-muted hover:text-primary"
                  >
                    <UserRound size={18} />
                    My Profile
                  </Link>

                  <div className="flex items-center gap-4">
                    <HeaderIconLink
                      to="/messages"
                      label="Messages"
                      icon={MessageSquare}
                      count={counts.unread_messages}
                    />

                    <HeaderIconLink
                      to="/notifications"
                      label="Notifications"
                      icon={Bell}
                      count={counts.unread_notifications}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      void signOut().catch((error) => {
                        console.error("Logout failed:", error);
                      });
                    }}
                    className="text-left text-sm text-ink-muted hover:text-ink"
                  >
                    Log out
                  </button>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <ProfileAvatar name="Guest" />
                    <span className="text-sm font-medium">
                      Guest
                    </span>
                  </div>

                  <Link
                    to="/login"
                    className="btn-outline"
                  >
                    Log in
                  </Link>

                  <Link
                    to="/register"
                    className="btn-primary"
                  >
                    Get started
                  </Link>
                </>
              )}
            </nav>
          </div>
        )}
      </header>

      {/* PAGE CONTENT */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* FOOTER */}
      <footer className="border-t border-line bg-[#eee7df]">
        <div className="container-page py-12 md:py-14">
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-[1.5fr_0.8fr_1fr]">
            {/* BRAND */}
            <div className="max-w-md">
              <Link
                to="/"
                className="font-display text-2xl font-semibold text-primary"
              >
                Varenya <span className="text-ink">Creators</span>
              </Link>

              <p className="mt-4 max-w-sm text-sm leading-7 text-ink-muted">
                {footer?.blurb ||
                  "Practical learning for creative minds. Learn new skills, create with confidence and grow."}
              </p>

              <Link
                to="/courses"
                className="btn-primary mt-6 inline-flex"
              >
                Explore courses
              </Link>
            </div>

            {/* NAVIGATION */}
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-primary">
                Explore
              </h2>

              <nav
                aria-label="Footer navigation"
                className="mt-5 flex flex-col items-start gap-3"
              >
                {links.slice(1).map(([to, label]) => (
                  <Link
                    key={to}
                    to={to}
                    className="text-sm text-ink-muted hover:text-primary"
                  >
                    {label}
                  </Link>
                ))}
              </nav>
            </div>

            {/* CONTACT */}
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-primary">
                Get in touch
              </h2>

              <div className="mt-5 space-y-4 text-sm text-ink-muted">
                {contact?.email && (
                  <div>
                    <p className="mb-1 text-xs text-ink-muted">
                      Email
                    </p>

                    <a
                      href={`mailto:${contact.email}`}
                      className="break-all text-ink hover:text-primary"
                    >
                      {contact.email}
                    </a>
                  </div>
                )}

                {contact?.phone && (
                  <div>
                    <p className="mb-1 text-xs text-ink-muted">
                      Phone
                    </p>

                    <a
                      href={`tel:${String(contact.phone).replace(/[^\d+]/g, "")}`}
                      className="text-ink hover:text-primary"
                    >
                      {contact.phone}
                    </a>
                  </div>
                )}

                {contact?.address && (
                  <div>
                    <p className="mb-1 text-xs text-ink-muted">
                      Address
                    </p>

                    <p className="whitespace-pre-line leading-6 text-ink">
                      {contact.address}
                    </p>
                  </div>
                )}

                {Object.entries(contact?.socials ?? {}).map(
                  ([name, url]) => (
                    <a
                      key={name}
                      href={String(url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mr-4 inline-block capitalize text-primary hover:underline"
                    >
                      {name}
                    </a>
                  )
                )}
              </div>
            </div>
          </div>
        </div>

        {/* BOTTOM BAR */}
        <div className="border-t border-line">
          <div className="container-page flex flex-col gap-2 py-5 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between">
            <p>
              © {new Date().getFullYear()} Varenya Creators. All rights reserved.
            </p>

            <p className="font-medium tracking-wide">
              Learn. Create. Grow.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
