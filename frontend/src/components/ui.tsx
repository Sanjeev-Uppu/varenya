
import {
  Component,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { Star } from "lucide-react";

import {
  formatDuration,
  formatPrice,
  type Course,
} from "../lib/api";

import course1Image from "../assets/course1-image.png";
import course2Image from "../assets/course2-image.png";

// --------------------------------------------------
// SPINNER
// --------------------------------------------------

export const Spinner = () => (
  <div
    role="status"
    aria-label="Loading"
    className="mx-auto my-16 h-8 w-8 animate-spin rounded-full border-2 border-line border-t-primary"
  />
);

// --------------------------------------------------
// ERROR NOTE
// --------------------------------------------------

export const ErrorNote = ({
  message,
}: {
  message: string;
}) => (
  <p
    role="alert"
    className="rounded-md border border-danger/30 bg-danger/5 p-4 text-sm text-danger"
  >
    {message}
  </p>
);

// --------------------------------------------------
// EMPTY STATE
// --------------------------------------------------

export const Empty = ({
  title,
  hint,
}: {
  title: string;
  hint?: string;
}) => (
  <div className="rounded-lg border border-dashed border-line py-14 text-center">
    <p className="font-display text-lg">{title}</p>

    {hint && (
      <p className="mt-1 text-sm text-ink-muted">
        {hint}
      </p>
    )}
  </div>
);

// --------------------------------------------------
// ERROR BOUNDARY
// --------------------------------------------------

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  failed: boolean;
  error: Error | null;
}


export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    failed: false,
    error: null,
  };

  static getDerivedStateFromError(
    error: Error
  ): ErrorBoundaryState {
    return {
      failed: true,
      error,
    };
  }

  componentDidCatch(
    error: Error,
    info: ErrorInfo
  ) {
    console.error(
      "[Varenya Creators] Application rendering error:",
      error
    );

    console.error(
      "[Varenya Creators] Component stack:",
      info.componentStack
    );
  }

  handleRetry = () => {
    this.setState({
      failed: false,
      error: null,
    });
  };

  render() {
    if (this.state.failed) {
      return (
        <main className="min-h-screen bg-bg text-ink">
          <div className="container-page flex min-h-screen flex-col items-center justify-center py-16 text-center">
            <div className="max-w-xl">
              <p className="text-sm font-semibold uppercase tracking-wider text-primary">
                Something went wrong
              </p>

              <h1 className="mt-3 font-display text-3xl font-bold md:text-4xl">
                This page failed to load
              </h1>

              <p className="mt-4 text-sm leading-7 text-ink-muted">
                An unexpected error occurred. Please try again.
              </p>

              <div className="mt-7 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="btn-primary"
                >
                  Try Again
                </button>

                {/* Use a normal anchor because this
                    ErrorBoundary is outside BrowserRouter. */}
                <a
                  href="/"
                  className="btn-outline"
                >
                  Go Home
                </a>
              </div>

              {import.meta.env.DEV && this.state.error && (
                <details className="mt-8 rounded-lg border border-line bg-surface p-4 text-left">
                  <summary className="cursor-pointer text-sm font-semibold">
                    Developer Error Details
                  </summary>

                  <pre className="mt-4 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs text-danger">
                    {this.state.error.stack ||
                      this.state.error.message}
                  </pre>
                </details>
              )}
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}


// --------------------------------------------------
// PRICE
// --------------------------------------------------

export function Price({
  course,
  className = "",
}: {
  course: Pick<
    Course,
    "price" | "discount_price" | "currency"
  >;
  className?: string;
}) {
  const free =
    Number(course.price) === 0 &&
    !course.discount_price;

  if (free) {
    return (
      <span className={className}>
        Price to be announced
      </span>
    );
  }

  return (
    <span className={className}>
      <span className="font-semibold">
        {formatPrice(
          course.discount_price ?? course.price,
          course.currency
        )}
      </span>

      {course.discount_price && (
        <s className="ml-2 text-sm text-ink-muted">
          {formatPrice(
            course.price,
            course.currency
          )}
        </s>
      )}
    </span>
  );
}

// --------------------------------------------------
// COURSE IMAGES
// --------------------------------------------------

const courseImages: Record<string, string> = {
  "content-creation": course1Image,
  "digital-marketing": course2Image,
};

// --------------------------------------------------
// COURSE CARD
// --------------------------------------------------

export function CourseCard({
  course,
}: {
  course: Course;
}) {
  const image =
    courseImages[course.slug] ||
    course.thumbnail_url;

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-line bg-surface">
      {/* Course Image */}
      <div className="h-44 w-full shrink-0 bg-primary-soft">
        {image && (
          <img
            src={image}
            alt={course.title}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        )}
      </div>

      {/* Course Information */}
      <div className="flex flex-1 flex-col p-5">
        {course.category && (
          <p className="text-xs text-ink-muted">
            {course.category.name}
          </p>
        )}

        <h3 className="mt-1 text-lg leading-snug">
          {course.title}
        </h3>

        {course.short_description && (
          <p className="mt-2 line-clamp-2 text-sm text-ink-muted">
            {course.short_description}
          </p>
        )}

        {/* Course Metadata */}
        <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
          {course.instructor && (
            <div>
              {course.instructor.name}
            </div>
          )}

          {course.duration_minutes > 0 && (
            <div>
              {formatDuration(
                course.duration_minutes
              )}
            </div>
          )}

          <div>
            {course.module_count}{" "}
            {course.module_count === 1
              ? "module"
              : "modules"}
          </div>

          <div className="capitalize">
            {course.level}
          </div>

          {course.rating_count > 0 && (
            <div className="flex items-center gap-1">
              <Star
                size={12}
                className="fill-primary text-primary"
                aria-hidden
              />

              {Number(course.rating_avg).toFixed(1)}
            </div>
          )}
        </dl>

        {/* Price and Course Action */}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-4">
          <Price course={course} />

          <Link
            to={`/courses/${encodeURIComponent(
              course.slug
            )}`}
            className="btn-outline shrink-0 px-4"
          >
            View Course
          </Link>
        </div>
      </div>
    </article>
  );
}
