
import { Link } from "react-router-dom";

import { ErrorNote, Spinner } from "../components/ui";
import { useFetch } from "../lib/hooks";
import type { Course } from "../lib/api";

interface LastAccessedLesson {
  id: string;
  title: string;
  module_title: string | null;
  position_seconds: number;
  completed: boolean;
  updated_at: string | null;
}

interface DashboardCourse {
  course: Course;
  lessons_total: number;
  lessons_completed: number;
  progress_percentage: number;
  last_accessed_lesson: LastAccessedLesson | null;
  enrolled_at: string | null;
  completed_at: string | null;
}

function getSafeNumber(value: number | null | undefined): number {
  return Number.isFinite(value) ? Math.max(0, value ?? 0) : 0;
}

function getProgress(total: number, completed: number): number {
  const safeTotal = getSafeNumber(total);
  const safeCompleted = getSafeNumber(completed);

  if (safeTotal === 0) return 0;

  return Math.min(
    100,
    Math.round((safeCompleted / safeTotal) * 100)
  );
}

function formatPosition(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds || 0));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;

  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;

    return `${hours}h ${remainingMinutes}m`;
  }

  return `${minutes}m ${remainingSeconds}s`;
}

export default function Dashboard() {
  const {
    data,
    error,
    loading,
  } = useFetch<DashboardCourse[]>("/me/courses");

  const courses = Array.isArray(data) ? data : [];

  const totalCourses = courses.length;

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

  const completedCourses = courses.filter((item) => {
    const total = getSafeNumber(item.lessons_total);
    const completed = getSafeNumber(item.lessons_completed);

    return total > 0 && completed >= total;
  }).length;

  const overallProgress = getProgress(
    totalLessons,
    completedLessons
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
        {error ? (
          <div className="rounded-lg border border-line bg-surface p-6">
            <ErrorNote message={error} />
          </div>
        ) : loading ? (
          <div
            className="flex min-h-64 items-center justify-center rounded-lg border border-line bg-surface"
            aria-label="Loading your courses"
            aria-busy="true"
          >
            <Spinner />
          </div>
        ) : courses.length === 0 ? (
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
            {/* Overall Learning Progress */}
            <section
              aria-labelledby="learning-overview"
              className="rounded-lg border border-line bg-surface p-6 md:p-8"
            >
              <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
                <div>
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
                    Your overall progress across all enrolled courses.
                  </p>
                </div>

                <div className="sm:text-right">
                  <p className="text-4xl font-bold tabular-nums text-primary">
                    {overallProgress}%
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    Overall completed
                  </p>
                </div>
              </div>

              <div
                className="mt-7 h-3 overflow-hidden rounded-full bg-primary-soft"
                role="progressbar"
                aria-label="Overall learning progress"
                aria-valuenow={overallProgress}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-300"
                  style={{ width: `${overallProgress}%` }}
                />
              </div>

              <p className="mt-3 text-sm text-ink-muted">
                {completedLessons} of {totalLessons} lessons completed
              </p>

              <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-primary bg-primary p-5 text-bg">
                  <p className="text-sm text-bg">Enrolled Courses</p>
                  <p className="mt-4 text-4xl font-bold tabular-nums">
                    {totalCourses}
                  </p>
                  <p className="mt-2 text-xs text-bg">
                    Your learning programs
                  </p>
                </div>

                <div className="rounded-lg border border-line p-5">
                  <p className="text-sm text-ink-muted">
                    Completed Courses
                  </p>
                  <p className="mt-4 text-4xl font-bold tabular-nums">
                    {completedCourses}
                  </p>
                  <p className="mt-2 text-xs text-ink-muted">
                    Courses completed
                  </p>
                </div>

                <div className="rounded-lg border border-line p-5">
                  <p className="text-sm text-ink-muted">
                    Completed Lessons
                  </p>
                  <p className="mt-4 text-4xl font-bold tabular-nums">
                    {completedLessons}
                  </p>
                  <p className="mt-2 text-xs text-ink-muted">
                    Lessons completed
                  </p>
                </div>

                <div className="rounded-lg border border-line p-5">
                  <p className="text-sm text-ink-muted">
                    Total Lessons
                  </p>
                  <p className="mt-4 text-4xl font-bold tabular-nums">
                    {totalLessons}
                  </p>
                  <p className="mt-2 text-xs text-ink-muted">
                    Across enrolled courses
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

                  const lastLesson = item.last_accessed_lesson;

const continueUrl = lastLesson
  ? `/learn/${encodeURIComponent(
      item.course.slug
    )}/lessons/${encodeURIComponent(lastLesson.id)}`
  : `/courses/${encodeURIComponent(item.course.slug)}`;

                  const isCourseCompleted =
                    total > 0 && completed >= total;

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
                      <div className="mt-7">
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

                      {/* Last Accessed Lesson */}
                      <div className="mt-6 min-h-20 rounded-md bg-bg p-4">
                        <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                          {isCourseCompleted
                            ? "Course completed"
                            : "Pick up where you left off"}
                        </p>

                        {lastLesson ? (
                          <>
                            <p className="mt-2 text-sm font-semibold leading-6">
                              {lastLesson.title}
                            </p>

                            {lastLesson.module_title && (
                              <p className="mt-1 text-xs text-ink-muted">
                                {lastLesson.module_title}
                              </p>
                            )}

                            {!lastLesson.completed &&
                              lastLesson.position_seconds > 0 && (
                                <p className="mt-2 text-xs text-ink-muted">
                                  Last saved at{" "}
                                  {formatPosition(
                                    lastLesson.position_seconds
                                  )}
                                </p>
                              )}
                          </>
                        ) : (
                          <p className="mt-2 text-sm text-ink-muted">
                            No lessons are available in this course yet.
                          </p>
                        )}
                      </div>

                      {/* Course Action */}
                      <div className="mt-auto border-t border-line pt-5">
                        <Link
                          to={continueUrl}
                          className="btn-primary flex w-full items-center justify-between"
                        >
                          <span>
                            {isCourseCompleted
                              ? "Review Course"
                              : lastLesson
                                ? "Continue Learning"
                                : "View Course"}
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
