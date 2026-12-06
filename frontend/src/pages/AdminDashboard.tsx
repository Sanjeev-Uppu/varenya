
import {
  Users,
  BookOpen,
  GraduationCap,
  IndianRupee,
  Mail,
} from "lucide-react";

import { useFetch } from "../lib/hooks";

interface AdminStats {
  students: number;
  courses: number;
  enrollments: number;
  revenue: number;
  unread_messages: number;
}

const numberFormat = new Intl.NumberFormat("en-IN");

const currency = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);

export default function AdminDashboard() {
  const { data, loading, error } = useFetch<AdminStats>("/admin/stats");

  const stats = [
    {
      label: "Total Students",
      value: data ? numberFormat.format(data.students) : "—",
      icon: Users,
    },
    {
      label: "Total Courses",
      value: data ? numberFormat.format(data.courses) : "—",
      icon: BookOpen,
    },
    {
      label: "Total Enrollments",
      value: data ? numberFormat.format(data.enrollments) : "—",
      icon: GraduationCap,
    },
    {
      label: "Total Revenue",
      value: data ? currency(data.revenue) : "—",
      icon: IndianRupee,
    },
    {
      label: "Unread Messages",
      value: data ? numberFormat.format(data.unread_messages) : "—",
      icon: Mail,
    },
  ];

  return (
    <div className="space-y-6">
      <section className="border-b border-line pb-5">
        <h2 className="text-2xl font-semibold text-ink">
          Overview
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          Here's an overview of your platform.
        </p>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          Unable to load dashboard statistics: {error}
        </div>
      )}

      <section>
        <div className="mb-4">
          <h3 className="text-base font-semibold text-ink">
            Platform Statistics
          </h3>
          <p className="mt-1 text-sm text-ink-muted">
            Summary of your platform activity.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {stats.map(({ label, value, icon: Icon }) => (
            <article
              key={label}
              className="flex min-h-28 items-center justify-between gap-4 rounded-md border border-line bg-surface p-5"
            >
              <div className="min-w-0">
                <p className="text-sm text-ink-muted">
                  {label}
                </p>

                <p className="mt-2 break-words text-2xl font-semibold text-ink">
                  {loading ? "—" : value}
                </p>
              </div>

              <Icon
                size={22}
                strokeWidth={1.7}
                className="shrink-0 text-primary"
                aria-hidden="true"
              />
            </article>
          ))}
        </div>
      </section>

      {!loading && !error && (
        <section className="rounded-md border border-line bg-surface p-5">
          <h3 className="text-base font-semibold text-ink">
            Platform Summary
          </h3>

          <p className="mt-2 text-sm leading-6 text-ink-muted">
            Your platform currently has{" "}
            <span className="font-medium text-ink">
              {numberFormat.format(data?.students ?? 0)} students
            </span>
            ,{" "}
            <span className="font-medium text-ink">
              {numberFormat.format(data?.courses ?? 0)} courses
            </span>
            {" "}and{" "}
            <span className="font-medium text-ink">
              {numberFormat.format(data?.enrollments ?? 0)} enrollments
            </span>
            .
          </p>
        </section>
      )}
    </div>
  );
}
