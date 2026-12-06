
import { Link, useParams } from "react-router-dom";
import { ErrorNote, Price, Spinner } from "../components/ui";
import { useFetch } from "../lib/hooks";
import { formatDuration, type CourseDetail as CD } from "../lib/api";

import course1Image from "../assets/course1-image.png";
import course2Image from "../assets/course2-image.png";

const courseImages: Record<string, string> = {
  "content-creation": course1Image,
  "digital-marketing": course2Image,
};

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

export default function CourseDetail() {
  const { slug } = useParams();

  const {
    data: course,
    error,
    loading,
  } = useFetch<CD>(
    `/courses/${encodeURIComponent(slug ?? "")}`
  );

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

        <Link to="/courses" className="btn-outline mt-6 inline-flex">
          Back to Courses
        </Link>
      </main>
    );
  }

  const image =
    courseImages[course.slug] || course.thumbnail_url;

  const modules = course.modules ?? [];

  return (
    <main className="container-page py-10 md:py-14">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="mb-7 text-sm text-ink-muted"
      >
        <Link to="/courses" className="hover:underline">
          Courses
        </Link>

        <span className="mx-2">/</span>

        <span className="text-ink">{course.title}</span>
      </nav>

      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-12">
        {/* Main Course Content */}
        <div className="min-w-0">
          {/* Course Heading */}
          <header>
            {course.category && (
              <p className="text-sm font-semibold uppercase tracking-wider text-primary">
                {course.category.name}
              </p>
            )}

            <h1 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">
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
            <div className="mt-8 overflow-hidden rounded-lg border border-line bg-surface">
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

          {/* Curriculum */}
          {modules.length > 0 && (
            <section className="mt-10">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold sm:text-2xl">
                  Course Curriculum
                </h2>

                <span className="text-sm text-ink-muted">
                  {modules.length} modules
                </span>
              </div>

              <div className="mt-5 divide-y divide-line rounded-lg border border-line bg-surface">
                {modules.map((module, index) => (
                  <details
                    key={module.id}
                    className="group p-4 sm:p-5"
                    open={index === 0}
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                      <span>
                        <span className="mr-2 text-primary">
                          {String(index + 1).padStart(2, "0")}
                        </span>

                        {module.title}

                        <span className="ml-2 text-sm font-normal text-ink-muted">
                          ({module.lessons.length} lessons)
                        </span>
                      </span>

                      <span
                        aria-hidden="true"
                        className="shrink-0 text-lg text-ink-muted"
                      >
                        +
                      </span>
                    </summary>

                    <ul className="mt-4 space-y-3 border-t border-line pt-4 text-sm text-ink-muted">
                      {module.lessons.map((lesson) => (
                        <li
                          key={lesson.id}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <span>{lesson.title}</span>

                          {lesson.is_preview && (
                            <span className="rounded border border-line px-2 py-1 text-xs font-medium text-primary">
                              Preview
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
              </div>
            </section>
          )}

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
        <aside className="h-fit rounded-lg border border-line bg-surface p-5 sm:p-6 lg:sticky lg:top-24">
          <h2 className="text-xl font-semibold">
            Course Overview
          </h2>

          <div className="mt-5">
            <Price course={course} className="text-2xl font-semibold" />
          </div>

          <div className="mt-5 divide-y divide-line border-y border-line text-sm">
            {course.duration_minutes > 0 && (
              <div className="flex items-center justify-between gap-3 py-3">
                <span className="text-ink-muted">Duration</span>
                <span className="font-medium">
                  {formatDuration(course.duration_minutes)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 py-3">
              <span className="text-ink-muted">Modules</span>
              <span className="font-medium">
                {course.module_count}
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
            Course enrollment and access will be available soon.
          </p>

          <Link
            to="/courses"
            className="btn-outline mt-5 flex w-full justify-center"
          >
            Explore All Courses
          </Link>
        </aside>
      </div>
    </main>
  );
}
