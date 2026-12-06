
import { Link, useParams } from "react-router-dom";
import { ErrorNote, Spinner } from "../components/ui";
import BunnyPlayer from "../components/BunnyPlayer";
import { useFetch } from "../lib/hooks";
import type { CourseDetail as CD } from "../lib/api";

export default function LessonPlayer() {
  const { courseSlug, lessonId } = useParams();

  const {
    data: course,
    loading,
    error,
  } = useFetch<CD>(
    `/courses/${encodeURIComponent(courseSlug ?? "")}`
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

  const modules = course.modules ?? [];

  const lessons = modules.flatMap((module) =>
    module.lessons.map((lesson) => ({
      ...lesson,
      moduleId: module.id,
      moduleTitle: module.title,
      isLocked: module.is_locked,
    }))
  );

  const currentIndex = lessons.findIndex(
    (lesson) => lesson.id === lessonId
  );

  if (currentIndex === -1) {
    return (
      <main className="container-page py-12">
        <h1 className="text-2xl font-semibold">
          Lesson not found
        </h1>
        <Link
          to={`/courses/${course.slug}`}
          className="btn-outline mt-6 inline-flex"
        >
          Back to Course
        </Link>
      </main>
    );
  }

  const currentLesson = lessons[currentIndex];
  const previousLesson = lessons[currentIndex - 1];
  const nextLesson = lessons[currentIndex + 1];

  const lessonUrl = (id: string) =>
    `/learn/${encodeURIComponent(course.slug)}/lessons/${id}`;

  return (
    <main className="container-page py-8 md:py-10">
      <div className="mb-6">
        <Link
          to={`/courses/${course.slug}`}
          className="text-sm text-ink-muted hover:text-primary"
        >
          ← Back to {course.title}
        </Link>

        <p className="mt-4 text-sm font-medium text-primary">
          {currentLesson.moduleTitle}
        </p>

        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
          {currentLesson.title}
        </h1>
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_350px]">
        <section className="min-w-0">
          <BunnyPlayer lessonId={currentLesson.id} />

          <div className="mt-6">
            <h2 className="text-xl font-semibold">
              About This Lesson
            </h2>

            <p className="mt-3 whitespace-pre-line text-sm leading-7 text-ink-muted">
              {currentLesson.description ||
                "No lesson description is available yet."}
            </p>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            {previousLesson ? (
              <Link
                to={lessonUrl(previousLesson.id)}
                className="btn-outline"
              >
                ← Previous Lesson
              </Link>
            ) : (
              <span />
            )}

            {nextLesson && (
              <Link
                to={lessonUrl(nextLesson.id)}
                className="btn-primary"
              >
                Next Lesson →
              </Link>
            )}
          </div>
        </section>

        <aside className="overflow-hidden rounded-xl border border-line bg-surface">
          <div className="border-b border-line p-5">
            <h2 className="font-semibold">Course Content</h2>
            <p className="mt-1 text-sm text-ink-muted">
              {lessons.length} lessons · {modules.length} modules
            </p>
          </div>

          <div className="max-h-[650px] overflow-y-auto">
            {modules.map((module, moduleIndex) => (
              <div key={module.id}>
                <div className="border-b border-line bg-surface-secondary px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-primary">
                      {String(moduleIndex + 1).padStart(2, "0")}
                    </span>
                    <span className="text-sm font-medium">
                      {module.title}
                    </span>
                  </div>

                  <p className="mt-1 text-xs text-ink-muted">
                    {module.lessons.length} lessons
                    {" · "}
                    {module.is_locked ? "Locked module" : "Unlocked module"}
                  </p>
                </div>

                {module.lessons.map((lesson, lessonIndex) => {
                  const active = lesson.id === lessonId;

                  return (
                    <Link
                      key={lesson.id}
                      to={lessonUrl(lesson.id)}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-start gap-3 border-b border-line px-4 py-3 transition-colors ${
                        active
                          ? "bg-primary/10"
                          : "hover:bg-surface-secondary"
                      }`}
                    >
                      <span className="mt-0.5 text-xs text-ink-muted">
                        {String(lessonIndex + 1).padStart(2, "0")}
                      </span>

                      <span className="min-w-0 flex-1">
                        <span
                          className={`block text-sm ${
                            active
                              ? "font-semibold text-primary"
                              : "text-ink"
                          }`}
                        >
                          {lesson.title}
                        </span>

                        {lesson.is_preview && (
                          <span className="mt-1 inline-block text-xs text-primary">
                            Preview
                          </span>
                        )}
                      </span>

                      {module.is_locked && (
                        <span
                          className="text-ink-muted"
                          title="Module is locked"
                          aria-label="Module is locked"
                        >
                          🔒
                        </span>
                      )}

                      {active && (
                        <span className="text-xs font-medium text-primary">
                          Playing
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        </aside>
      </div>
    </main>
  );
}
