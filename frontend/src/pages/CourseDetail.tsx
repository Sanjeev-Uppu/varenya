
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ErrorNote, Price, Spinner } from "../components/ui";
import { useFetch } from "../lib/hooks";
import {
  formatDuration,
  type CourseDetail as CD,
} from "../lib/api";

import course1Image from "../assets/course1-image.png";
import course2Image from "../assets/course2-image.png";

const courseImages: Record<string, string> = {
  "content-creation": course1Image,
  "digital-marketing": course2Image,
};

interface LearningAccess {
  has_full_access: boolean;
}

function CourseList({
  title,
  items,
}: {
  title: string;
  items?: string[];
}) {
  if (!items?.length) return null;

  return (
    <section className="mt-10">
      <h2 className="text-xl font-semibold sm:text-2xl">
        {title}
      </h2>

      <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-7 text-ink-muted">
        {items.map((item, index) => (
          <li key={`${item}-${index}`}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

function LockIcon({ locked }: { locked: boolean }) {
  return locked ? (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  ) : (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0" />
    </svg>
  );
}

export default function CourseDetail() {
  const { slug } = useParams();

  const [expandedModules, setExpandedModules] = useState<Set<string>>(
    new Set()
  );

  const toggleModule = (moduleId: string) => {
    setExpandedModules((previous) => {
      const next = new Set(previous);

      if (next.has(moduleId)) {
        next.delete(moduleId);
      } else {
        next.add(moduleId);
      }

      return next;
    });
  };

  // Public course details
  const {
    data: course,
    error,
    loading,
  } = useFetch<CD>(
    `/courses/${encodeURIComponent(slug ?? "")}`
  );

  // Student's actual enrollment/access status
  const {
    data: learningAccess,
  } = useFetch<LearningAccess>(
    `/me/courses/${encodeURIComponent(slug ?? "")}/learn`
  );

  const hasFullAccess =
    learningAccess?.has_full_access === true;

  if (loading) {
    return (
      <main className="container-page py-16">
        <Spinner />
      </main>
    );
  }

  if (error || !course) {
    return (
      <main className="container-page py-12">
        <ErrorNote message={error ?? "Course not found"} />

        <Link
          to="/courses"
          className="btn-outline mt-6 inline-flex"
        >
          Back to Courses
        </Link>
      </main>
    );
  }

  const image =
    courseImages[course.slug] || course.thumbnail_url;

  const modules = course.modules ?? [];

  const totalLessons = modules.reduce(
    (total, module) => total + module.lessons.length,
    0
  );

  return (
    <main className="container-page min-w-0 py-10 md:py-14">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="mb-7 flex flex-wrap items-center gap-2 text-sm text-ink-muted"
      >
        <Link
          to="/courses"
          className="hover:text-primary hover:underline"
        >
          Courses
        </Link>

        <span>/</span>

        <span className="break-words text-ink">
          {course.title}
        </span>
      </nav>

      <div className="grid min-w-0 grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(280px,320px)] lg:gap-10">
        {/* Main Course Content */}
        <div className="min-w-0">
          {/* Course Heading */}
          <header>
            {course.category && (
              <p className="text-sm font-semibold uppercase tracking-wider text-primary">
                {course.category.name}
              </p>
            )}

            <h1 className="mt-3 break-words text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">
              {course.title}
            </h1>

            {course.short_description && (
              <p className="mt-4 max-w-3xl text-base leading-7 text-ink-muted md:text-lg">
                {course.short_description}
              </p>
            )}
          </header>

          {/* Course Image */}
          {image && (
            <div className="mt-8 overflow-hidden rounded-xl border border-line bg-surface">
              <img
                src={image}
                alt={course.title}
                fetchPriority="high"
                decoding="async"
                className="aspect-video w-full object-cover"
              />
            </div>
          )}

          {/* Course Description */}
          {course.description && (
            <section className="mt-10">
              <h2 className="text-xl font-semibold sm:text-2xl">
                About This Course
              </h2>

              <p className="mt-4 whitespace-pre-line text-sm leading-8 text-ink-muted md:text-base">
                {course.description}
              </p>
            </section>
          )}

          {/* Learning Outcomes */}
          <CourseList
            title="What You Will Learn"
            items={course.learning_outcomes}
          />

          {/* Course Curriculum */}
          <section className="mt-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold sm:text-2xl">
                Course Curriculum
              </h2>

              <span className="text-sm text-ink-muted">
                {modules.length} modules · {totalLessons} lessons
              </span>
            </div>

            {modules.length > 0 ? (
              <div className="mt-5 overflow-hidden rounded-xl border border-line bg-surface divide-y divide-line">
                {modules.map((module, index) => {
                  const isExpanded = expandedModules.has(module.id);

                  // Enrolled students can access every module.
                  // Other students follow the admin's lock setting.
                  const isLocked =
                    module.is_locked && !hasFullAccess;

                  return (
                    <article key={module.id}>
                      {/* Module Header */}
                      <button
                        type="button"
                        onClick={() => toggleModule(module.id)}
                        aria-expanded={isExpanded}
                        aria-controls={`module-lessons-${module.id}`}
                        className="flex w-full min-w-0 items-center justify-between gap-4 p-4 text-left transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:p-5"
                      >
                        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2">
                          <span className="shrink-0 font-semibold text-primary">
                            {String(index + 1).padStart(2, "0")}
                          </span>

                          <span className="font-medium text-ink">
                            {module.title}
                          </span>

                          <span className="text-sm font-normal text-ink-muted">
                            ({module.lessons.length} lessons)
                          </span>

                          {/* Module Lock Status */}
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                              isLocked
                                ? "bg-red-50 text-red-700"
                                : "bg-green-50 text-green-700"
                            }`}
                          >
                            <LockIcon locked={isLocked} />
                            {isLocked ? "Locked" : "Unlocked"}
                          </span>
                        </span>

                        {/* Accordion Icon */}
                        <span
                          aria-hidden="true"
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line text-lg text-ink-muted transition-transform ${
                            isExpanded ? "rotate-180" : ""
                          }`}
                        >
                          {isExpanded ? "−" : "+"}
                        </span>
                      </button>

                      {/* Module Lessons */}
                      {isExpanded && (
                        <div
                          id={`module-lessons-${module.id}`}
                          className="border-t border-line bg-surface-muted/30 px-4 pb-3 sm:px-5"
                        >
                          {module.lessons.length > 0 ? (
                            <ul className="divide-y divide-line">
                              {module.lessons.map(
                                (lesson, lessonIndex) => {
                                  const lessonLocked =
                                    isLocked && !lesson.is_preview;

                                  return (
                                    <li
                                      key={lesson.id}
                                      className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-4"
                                    >
                                      <div className="flex min-w-0 items-center gap-3">
                                        <span className="shrink-0 text-xs font-medium text-ink-muted">
                                          {String(lessonIndex + 1).padStart(2, "0")}
                                        </span>

                                        <span className="min-w-0">
                                          {lessonLocked ? (
                                            <span className="break-words text-sm text-ink-muted">
                                              {lesson.title}
                                            </span>
                                          ) : (
                                            <Link
                                              to={`/learn/${encodeURIComponent(
                                                course.slug
                                              )}/lessons/${lesson.id}`}
                                              className="break-words text-sm text-ink hover:text-primary hover:underline"
                                            >
                                              {lesson.title}
                                            </Link>
                                          )}
                                        </span>
                                      </div>

                                      <div className="flex shrink-0 items-center gap-2">
                                        {lesson.is_preview && (
                                          <span className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-primary">
                                            Preview
                                          </span>
                                        )}

                                        {lessonLocked && (
                                          <span
                                            className="text-ink-muted"
                                            title="This lesson is locked"
                                            aria-label="Locked lesson"
                                          >
                                            <LockIcon locked />
                                          </span>
                                        )}
                                      </div>
                                    </li>
                                  );
                                }
                              )}
                            </ul>
                          ) : (
                            <p className="py-5 text-sm text-ink-muted">
                              No lessons have been added to this module yet.
                            </p>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="mt-5 rounded-xl border border-line p-5 text-sm text-ink-muted">
                Course curriculum will be available soon.
              </p>
            )}
          </section>

          {/* Requirements */}
          <CourseList
            title="Requirements"
            items={course.requirements}
          />

          {/* Target Audience */}
          <CourseList
            title="Who This Course Is For"
            items={course.target_audience}
          />

          {/* Instructor */}
          {course.instructor && (
            <section className="mt-10 border-t border-line pt-8">
              <h2 className="text-xl font-semibold sm:text-2xl">
                Your Instructor
              </h2>

              <div className="mt-4">
                <h3 className="font-semibold">
                  {course.instructor.name}
                </h3>

                {course.instructor.bio && (
                  <p className="mt-2 text-sm leading-7 text-ink-muted">
                    {course.instructor.bio}
                  </p>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Course Overview */}
        <aside className="w-full min-w-0 rounded-xl border border-line bg-surface p-5 sm:p-6 lg:sticky lg:top-24">
          <h2 className="text-xl font-semibold">
            Course Overview
          </h2>

          <div className="mt-5 min-w-0">
            <Price
              course={course}
              className="break-words text-2xl font-semibold"
            />
          </div>

          <div className="mt-5 divide-y divide-line border-y border-line text-sm">
            {course.duration_minutes > 0 && (
              <div className="flex items-center justify-between gap-3 py-3">
                <span className="text-ink-muted">Duration</span>
                <span className="text-right font-medium">
                  {formatDuration(course.duration_minutes)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 py-3">
              <span className="text-ink-muted">Modules</span>
              <span className="font-medium">
                {modules.length}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 py-3">
              <span className="text-ink-muted">Lessons</span>
              <span className="font-medium">
                {totalLessons}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 py-3">
              <span className="text-ink-muted">Level</span>
              <span className="font-medium capitalize">
                {course.level}
              </span>
            </div>
          </div>

          <p className="mt-5 text-sm leading-6 text-ink-muted">
            Explore the complete course curriculum and lesson previews.
            Enrolled students can access all lessons in the course.
          </p>

          <Link
            to="/courses"
            className="btn-outline mt-5 flex w-full justify-center text-center"
          >
            Explore All Courses
          </Link>
        </aside>
      </div>
    </main>
  );
}
