import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { useAuth } from "../features/auth/AuthContext";
import { useFetch } from "../lib/hooks";
import type { Section } from "../lib/api";

const links = [
  ["/", "Home"],
  ["/about", "About us"],
  ["/courses", "Courses"],
  ["/testimonials", "Testimonials"],
  ["/contact", "Contact us"],
];

export function Layout() {
  const [open, setOpen] = useState(false);
  const { session, signOut } = useAuth();
  const { data: sections } = useFetch<Section[]>("/content");
  const footer = sections?.find((s) => s.key === "footer")?.content;
  const contact = sections?.find((s) => s.key === "contact_info")?.content;
  const cls = ({ isActive }: { isActive: boolean }) => `text-sm ${isActive ? "text-primary font-medium" : "text-ink-muted hover:text-ink"}`;
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
        <div className="container-page flex h-16 items-center justify-between">
          <Link to="/" className="font-display text-xl font-semibold text-primary">Varenya <span className="text-ink">Creators</span></Link>
          <nav aria-label="Main" className="hidden items-center gap-7 md:flex">
            {links.map(([to, label]) => <NavLink key={to} to={to} end className={cls}>{label}</NavLink>)}
          </nav>
          <div className="hidden items-center gap-3 md:flex">
            {session ? (<>
              <Link to="/dashboard" className="btn-outline">My learning</Link>
              <button onClick={signOut} className="text-sm text-ink-muted hover:text-ink">Log out</button>
            </>) : (<>
              <Link to="/login" className="text-sm text-ink-muted hover:text-ink">Log in</Link>
              <Link to="/register" className="btn-primary">Get started</Link>
            </>)}
          </div>
          <button className="md:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? <X /> : <Menu />}
          </button>
        </div>
        {open && (
          <div className="border-t border-line md:hidden">
            <nav aria-label="Mobile" className="container-page flex flex-col gap-4 py-4" onClick={() => setOpen(false)}>
              {links.map(([to, label]) => <NavLink key={to} to={to} end className={cls}>{label}</NavLink>)}
              {session ? <Link to="/dashboard" className="btn-outline">My learning</Link>
                : <><Link to="/login" className="btn-outline">Log in</Link><Link to="/register" className="btn-primary">Get started</Link></>}
            </nav>
          </div>
        )}
      </header>
      <main className="flex-1"><Outlet /></main>

<footer className="border-t border-line bg-[#eee7df]">
  <div className="container-page py-12 md:py-14">
    <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-[1.5fr_0.8fr_1fr]">

      {/* Brand */}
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

      {/* Navigation */}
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

      {/* Contact */}
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wider text-primary">
          Get in touch
        </h2>

        <div className="mt-5 space-y-4 text-sm text-ink-muted">
          {contact?.email && (
            <div>
              <p className="mb-1 text-xs text-ink-muted">Email</p>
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
              <p className="mb-1 text-xs text-ink-muted">Phone</p>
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
              <p className="mb-1 text-xs text-ink-muted">Address</p>
              <p className="whitespace-pre-line leading-6 text-ink">
                {contact.address}
              </p>
            </div>
          )}

          {Object.entries(contact?.socials ?? {}).map(([name, url]) => (
            <a
              key={name}
              href={String(url)}
              target="_blank"
              rel="noopener noreferrer"
              className="mr-4 inline-block capitalize text-primary hover:underline"
            >
              {name}
            </a>
          ))}
        </div>
      </div>
    </div>
  </div>

  {/* Bottom Bar */}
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
