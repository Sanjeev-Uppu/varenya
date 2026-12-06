import { Link } from "react-router-dom";

import { ErrorNote, Spinner } from "../components/ui";
import { useFetch } from "../lib/hooks";
import type { Course } from "../lib/api";

interface DashboardCourse {
  course: Course;
  lessons_total: number;
  lessons_completed: number;
}

function getSafeNumber(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function getProgress(total: number, completed: number): number {
  const safeTotal = getSafeNumber(total);
  const safeCompleted = getSafeNumber(completed);

  if (safeTotal === 0) {
    return 0;
  }

  return Math.min(
    100,
    Math.round((safeCompleted / safeTotal) * 100)
  );
}

export default function Dashboard() {
  const {
    data,
    error,
    loading,
  } = useFetch<DashboardCourse[]>("/me/courses");

  const courses = Array.isArray(data) ? data : [];

  const totalCourses = courses.length;

  const completedCourses = courses.filter((item) => {
    const total = getSafeNumber(item.lessons_total);
    const completed = getSafeNumber(item.lessons_completed);

    return total > 0 && completed >= total;
  }).length;

  const totalLessons = courses.reduce(
    (sum, item) => sum + getSafeNumber(item.lessons_total),
    0
  );

  const completedLessons = courses.reduce(
    (sum, item) =>
      sum +
      Math.min(
        getSafeNumber(item.lessons_completed),
        getSafeNumber(item.lessons_total)
      ),
    0
  );

  return (
    <main className="min-h-screen bg-bg text-ink">
      {/* Dashboard Header */}
      <section className="border-b border-line">
        <div className="container-page py-12 md:py-16">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold uppercase tracking-wider text-primary">
                Student Dashboard
              </p>

              <h1 className="mt-3 text-4xl font-bold md:text-5xl">
                My Learning
              </h1>

              <p className="mt-4 max-w-xl text-sm leading-7 text-ink-muted md:text-base">
                Every lesson takes you one step closer to your goals.
                Continue your learning journey with Varenya Creators.
              </p>
            </div>

            <Link to="/courses" className="btn-primary w-fit">
              Explore Courses
            </Link>
          </div>
        </div>
      </section>

      {/* Dashboard Content */}
      <section className="container-page py-10 md:py-14">
        {/* Error State */}
        {error ? (
          <div className="rounded-lg border border-line bg-surface p-6">
            <ErrorNote message={error} />
          </div>
        ) : loading ? (
          /* Loading State */
          <div
            className="flex min-h-64 items-center justify-center rounded-lg border border-line bg-surface"
            aria-label="Loading your courses"
            aria-busy="true"
          >
            <Spinner />
          </div>
        ) : courses.length === 0 ? (
          /* Empty State */
          <div className="rounded-lg border border-line bg-surface px-6 py-16 text-center md:py-20">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-line text-2xl text-primary">
              ♡
            </div>

            <div className="mx-auto mt-6 max-w-lg">
              <p className="text-sm font-semibold uppercase tracking-wider text-primary">
                Your Journey Starts Here
              </p>

              <h2 className="mt-3 text-2xl font-bold md:text-3xl">
                Your Learning Space Is Waiting
              </h2>

              <p className="mt-4 text-sm leading-7 text-ink-muted">
                You haven't enrolled in a course yet. Explore our learning
                programs and find the right place to begin.
              </p>

              <Link to="/courses" className="btn-primary mt-7 inline-flex">
                Discover Courses
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Learning Overview */}
            <section aria-labelledby="learning-overview">
              <div className="mb-6">
                <p className="text-sm font-semibold uppercase tracking-wider text-primary">
                  Your Progress
                </p>

                <h2
                  id="learning-overview"
                  className="mt-2 text-2xl font-bold md:text-3xl"
                >
                  Learning Overview
                </h2>

                <p className="mt-3 text-sm text-ink-muted">
                  A summary of your enrolled courses and completed lessons.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {/* Enrolled Courses */}
                <div className="rounded-lg border border-primary bg-primary p-6 text-bg">
                  <p className="text-sm text-bg">
                    Enrolled Courses
                  </p>

                  <p className="mt-5 text-4xl font-bold tabular-nums">
                    {totalCourses}
                  </p>

                  <p className="mt-2 text-xs text-bg">
                    Your learning programs
                  </p>
                </div>

                {/* Completed Courses */}
                <div className="rounded-lg border border-line bg-surface p-6">
                  <p className="text-sm text-ink-muted">
                    Completed Courses
                  </p>

                  <p className="mt-5 text-4xl font-bold tabular-nums">
                    {completedCourses}
                  </p>

                  <p className="mt-2 text-xs text-ink-muted">
                    Courses completed
                  </p>
                </div>

                {/* Completed Lessons */}
                <div className="rounded-lg border border-line bg-surface p-6">
                  <p className="text-sm text-ink-muted">
                    Completed Lessons
                  </p>

                  <p className="mt-5 text-4xl font-bold tabular-nums">
                    {completedLessons}
                  </p>

                  <p className="mt-2 text-xs text-ink-muted">
                    Lessons completed across courses
                  </p>
                </div>

                {/* Total Lessons */}
                <div className="rounded-lg border border-line bg-surface p-6">
                  <p className="text-sm text-ink-muted">
                    Total Lessons
                  </p>

                  <p className="mt-5 text-4xl font-bold tabular-nums">
                    {totalLessons}
                  </p>

                  <p className="mt-2 text-xs text-ink-muted">
                    Lessons in your enrolled courses
                  </p>
                </div>
              </div>
            </section>

            {/* Enrolled Courses */}
            <section className="mt-12" aria-labelledby="my-courses">
              <div className="mb-7 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-wider text-primary">
                    Continue Your Journey
                  </p>

                  <h2
                    id="my-courses"
                    className="mt-2 text-2xl font-bold md:text-3xl"
                  >
                    Your Courses
                  </h2>
                </div>

                <p className="text-sm text-ink-muted">
                  {totalCourses}{" "}
                  {totalCourses === 1 ? "course" : "courses"} enrolled
                </p>
              </div>

              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {courses.map((item) => {
                  const total = getSafeNumber(item.lessons_total);
                  const completed = Math.min(
                    getSafeNumber(item.lessons_completed),
                    total
                  );

                  const progress = getProgress(total, completed);

                  return (
                    <article
                      key={item.course.id}
                      className="flex min-w-0 flex-col rounded-lg border border-line bg-surface p-5 md:p-6"
                    >
                      {/* Course Information */}
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                            Learning Program
                          </p>

                          <h3 className="mt-3 break-words text-xl font-bold leading-snug">
                            {item.course.title}
                          </h3>
                        </div>

                        <span
                          className="shrink-0 rounded-md border border-line px-3 py-1.5 text-sm font-semibold tabular-nums"
                          aria-label={`${progress}% completed`}
                        >
                          {progress}%
                        </span>
                      </div>

                      {/* Course Progress */}
                      <div className="mt-8">
                        <div className="mb-3 flex items-center justify-between gap-3 text-sm">
                          <span className="text-ink-muted">
                            Course Progress
                          </span>

                          <span className="font-semibold tabular-nums">
                            {progress}%
                          </span>
                        </div>

                        <div
                          className="h-2 overflow-hidden rounded-full bg-primary-soft"
                          role="progressbar"
                          aria-label={`${item.course.title} progress`}
                          aria-valuenow={progress}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${progress}%` }}
                          />
                        </div>

                        <p className="mt-3 text-xs text-ink-muted">
                          {completed} of {total} lessons completed
                        </p>
                      </div>

                      {/* Course Action */}
                      <div className="mt-7 border-t border-line pt-5">
                        <Link
                          to={`/courses/${encodeURIComponent(item.course.slug)}`}
                          className="btn-primary flex w-full items-center justify-between"
                        >
                          <span>
                            {progress === 100
                              ? "Review Course"
                              : "Continue Learning"}
                          </span>

                          <span aria-hidden="true">→</span>
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </section>
    </main>
  );
}