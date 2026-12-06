
import { useSearchParams } from "react-router-dom";
import {
  CourseCard,
  Empty,
  ErrorNote,
  Spinner,
} from "../components/ui";
import { useFetch } from "../lib/hooks";
import type { Category, Course, Page } from "../lib/api";

import course1Image from "../assets/course1-image.png";
import course2Image from "../assets/course2-image.png";

const courseImages: Record<string, string> = {
  "content-creation": course1Image,
  "digital-marketing": course2Image,
};

function UpcomingCourseCard({ course }: { course: Course }) {
  const image = courseImages[course.slug] || course.thumbnail_url;

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-lg border border-line bg-surface">
      {image && (
        <div className="aspect-video overflow-hidden bg-primary-soft">
          <img
            src={image}
            alt={course.title}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        </div>
      )}

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-3">
          {course.category && (
            <span className="text-sm text-ink-muted">
              {course.category.name}
            </span>
          )}

          <span className="shrink-0 rounded border border-line px-3 py-1 text-xs font-medium text-primary">
            Coming Soon
          </span>
        </div>

        <h3 className="mt-3 text-xl font-semibold leading-snug">
          {course.title}
        </h3>

        {course.short_description && (
          <p className="mt-2 line-clamp-3 text-sm leading-6 text-ink-muted">
            {course.short_description}
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-muted">
          <span>{course.module_count} modules</span>
          <span className="capitalize">{course.level}</span>
        </div>

        <div className="mt-auto border-t border-line pt-4 mt-5">
          <p className="text-sm font-medium text-primary">
            Course details will be announced soon.
          </p>
        </div>
      </div>
    </article>
  );
}

export default function Courses() {
  const [searchParams, setSearchParams] = useSearchParams();

  const params = Object.fromEntries(searchParams.entries());

  const parsedPage = Number(params.page || 1);
  const page =
    Number.isFinite(parsedPage) && parsedPage > 0
      ? Math.floor(parsedPage)
      : 1;

  const filters = {
    q: params.q || undefined,
    category: params.category || undefined,
    level: params.level || undefined,
    sort: params.sort || "order",
  };

  const {
    data: ongoingData,
    error: ongoingError,
    loading: ongoingLoading,
  } = useFetch<Page<Course>>("/courses", {
    ...filters,
    status: "published",
    page,
    page_size: 9,
  });

  const {
    data: upcomingData,
    error: upcomingError,
    loading: upcomingLoading,
  } = useFetch<Page<Course>>("/courses", {
    ...filters,
    status: "draft",
    page: 1,
    page_size: 50,
  });

  const { data: categories } = useFetch<Category[]>("/categories");

  const updateFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);

    if (value) {
      next.set(key, value);
    } else {
      next.delete(key);
    }

    next.delete("page");
    setSearchParams(next);
  };

  const totalPages = ongoingData
    ? Math.max(
        1,
        Math.ceil(ongoingData.total / ongoingData.page_size)
      )
    : 1;

  const loading = ongoingLoading || upcomingLoading;
  const error = ongoingError || upcomingError;

  return (
    <main className="container-page py-10 md:py-14">
      {/* Page Header */}
      <header className="max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-wider text-primary">
          Learn and Grow
        </p>

        <h1 className="mt-3 text-4xl font-bold sm:text-5xl">
          Our Courses
        </h1>

        <p className="mt-4 text-base leading-7 text-ink-muted">
          Explore practical learning programs designed to help you
          develop skills and move forward.
        </p>
      </header>

      {/* Filters */}
      <section
        aria-label="Course filters"
        className="mt-8 rounded-lg border border-line bg-surface p-4 md:p-5"
      >
        <form
          role="search"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
          onSubmit={(event) => event.preventDefault()}
        >
          <input
            className="input min-w-0 lg:col-span-2"
            aria-label="Search courses"
            placeholder="Search courses..."
            value={params.q ?? ""}
            onChange={(event) => updateFilter("q", event.target.value)}
          />

          <select
            className="input min-w-0"
            aria-label="Category"
            value={params.category ?? ""}
            onChange={(event) =>
              updateFilter("category", event.target.value)
            }
          >
            <option value="">All categories</option>
            {categories?.map((category) => (
              <option key={category.id} value={category.slug}>
                {category.name}
              </option>
            ))}
          </select>

          <select
            className="input min-w-0"
            aria-label="Level"
            value={params.level ?? ""}
            onChange={(event) =>
              updateFilter("level", event.target.value)
            }
          >
            <option value="">All levels</option>
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>

          <select
            className="input min-w-0"
            aria-label="Sort by"
            value={params.sort ?? "order"}
            onChange={(event) =>
              updateFilter("sort", event.target.value)
            }
          >
            <option value="order">Featured</option>
            <option value="popular">Most popular</option>
            <option value="newest">Recently added</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
          </select>
        </form>
      </section>

      {/* Course Results */}
      {loading ? (
        <div className="py-16">
          <Spinner />
        </div>
      ) : error ? (
        <div className="mt-8">
          <ErrorNote message={error} />
        </div>
      ) : (
        <>
          {/* Ongoing Courses */}
          <section className="mt-12" aria-labelledby="ongoing-courses">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-sm font-semibold uppercase tracking-wider text-primary">
                  Available Now
                </p>

                <h2
                  id="ongoing-courses"
                  className="mt-2 text-2xl font-bold sm:text-3xl"
                >
                  Ongoing Courses
                </h2>

                <p className="mt-2 text-sm text-ink-muted">
                  Explore our currently published programs.
                </p>
              </div>

              {ongoingData?.total ? (
                <span className="text-sm text-ink-muted">
                  {ongoingData.total} courses
                </span>
              ) : null}
            </div>

            {!ongoingData?.items?.length ? (
              <Empty
                title="No ongoing courses"
                hint="Check back soon for available courses."
              />
            ) : (
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {ongoingData.items.map((course) => (
                  <CourseCard key={course.id} course={course} />
                ))}
              </div>
            )}

            {totalPages > 1 && (
              <nav
                aria-label="Ongoing courses pagination"
                className="mt-10 flex flex-wrap items-center justify-center gap-4 text-sm"
              >
                <button
                  type="button"
                  className="btn-outline"
                  disabled={page <= 1}
                  onClick={() =>
                    updateFilter("page", String(page - 1))
                  }
                >
                  Previous
                </button>

                <span className="text-ink-muted">
                  Page {page} of {totalPages}
                </span>

                <button
                  type="button"
                  className="btn-outline"
                  disabled={page >= totalPages}
                  onClick={() =>
                    updateFilter("page", String(page + 1))
                  }
                >
                  Next
                </button>
              </nav>
            )}
          </section>

          {/* Upcoming Courses */}
          <section
            className="mt-16 border-t border-line pt-12"
            aria-labelledby="upcoming-courses"
          >
            <div className="mb-6">
              <p className="text-sm font-semibold uppercase tracking-wider text-primary">
                Coming Soon
              </p>

              <h2
                id="upcoming-courses"
                className="mt-2 text-2xl font-bold sm:text-3xl"
              >
                Upcoming Courses
              </h2>

              <p className="mt-2 text-sm text-ink-muted">
                Take a look at the programs we are preparing.
              </p>
            </div>

            {!upcomingData?.items?.length ? (
              <Empty
                title="No upcoming courses"
                hint="New courses will appear here when announced."
              />
            ) : (
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {upcomingData.items.map((course) => (
                  <UpcomingCourseCard
                    key={course.id}
                    course={course}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
