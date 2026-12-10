
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ErrorNote, Spinner } from "../components/ui";
import BunnyPlayer from "../components/BunnyPlayer";
import { useFetch } from "../lib/hooks";
import { api } from "../lib/api";
import { supabase } from "../lib/supabase";

interface LearningResource {
  id: string;
  title: string;
}

interface LearningLesson {
  id: string;
  title: string;
  description: string | null;
  has_video: boolean;
  duration_seconds: number;
  is_preview: boolean;
  is_locked: boolean;
  resources: LearningResource[];
  position_seconds: number;
  completed: boolean;
}

interface LearningModule {
  id: string;
  title: string;
  sort_order: number;
  is_locked: boolean;
  lessons: LearningLesson[];
}

interface LearningCourse {
  id: string;
  title: string;
  has_full_access: boolean;
  modules: LearningModule[];
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return "0 min";

  const minutes = Math.ceil(seconds / 60);

  if (minutes < 60) {
    return `${minutes} min`;
  }

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  return remainingMinutes
    ? `${hours} hr ${remainingMinutes} min`
    : `${hours} hr`;
}

function formatProgress(seconds: number): string {
  if (!seconds || seconds <= 0) return "Not started";

  return `${Math.floor(seconds / 60)} min watched`;
}

export default function LessonPlayer() {
  const { courseSlug, lessonId } = useParams();
  const [openingResourceId, setOpeningResourceId] = useState<string | null>(
    null
  );

  const {
    data: course,
    loading,
    error,
  } = useFetch<LearningCourse>(
    `/courses/${encodeURIComponent(courseSlug ?? "")}/learn`
  );

  // Open a lesson resource using a secure, short-lived signed URL.

async function openLessonResource(resourceId: string) {
  const newTab = window.open("about:blank", "_blank");

  if (newTab) {
    newTab.opener = null;
  }

  setOpeningResourceId(resourceId);

  try {
    // Get the current Supabase session.
    const { data, error: sessionError } =
      await supabase.auth.getSession();

    if (sessionError) {
      throw sessionError;
    }

    const accessToken = data.session?.access_token;

    // Stop if the user is not authenticated.
    if (!accessToken) {
      throw new Error("Your session has expired. Please log in again.");
    }

    console.log("PDF authentication check:", {
      hasSession: !!data.session,
      hasAccessToken: !!accessToken,
      resourceId,
    });

    // Explicitly send the Bearer token.
    const response = await api.get<{
      url: string;
      filename?: string;
      content_type?: string;
    }>(
      `/me/lesson-resources/${encodeURIComponent(resourceId)}/download`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    const resourceUrl = response.data?.url;

    if (!resourceUrl) {
      throw new Error("The resource URL was not returned by the server.");
    }

    if (newTab) {
      newTab.location.href = resourceUrl;
    } else {
      window.location.assign(resourceUrl);
    }
  } catch (err) {
    newTab?.close();

    console.error("Unable to open lesson resource:", err);

    window.alert(
      err instanceof Error
        ? err.message
        : "Unable to open this resource. Please try again."
    );
  } finally {
    setOpeningResourceId(null);
  }
}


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

  const modules = [...(course.modules ?? [])].sort(
    (a, b) => a.sort_order - b.sort_order
  );

  const lessons = modules.flatMap((module) =>
    module.lessons.map((lesson) => ({
      ...lesson,
      moduleId: module.id,
      moduleTitle: module.title,
    }))
  );

  const currentIndex = lessons.findIndex(
    (lesson) => lesson.id === lessonId
  );

  const lessonUrl = (id: string) =>
    `/learn/${encodeURIComponent(courseSlug ?? "")}/lessons/${id}`;

  if (currentIndex === -1) {
    return (
      <main className="container-page py-12">
        <h1 className="text-2xl font-semibold">
          Lesson not found
        </h1>

        <Link
          to={`/courses/${courseSlug}`}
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

  const accessibleLessons = lessons.filter(
    (lesson) => !lesson.is_locked
  );

  const completedLessons = accessibleLessons.filter(
    (lesson) => lesson.completed
  ).length;

  const isCurrentLessonLocked = currentLesson.is_locked;

  return (
    <main className="container-page py-8 md:py-10">
      {/* COURSE HEADER */}

      <div className="mb-6">
        <Link
          to={`/courses/${courseSlug}`}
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

        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-ink-muted">
          <span>
            {formatDuration(currentLesson.duration_seconds)}
          </span>

          {currentLesson.is_preview && (
            <span className="rounded-full bg-primary/10 px-3 py-1 font-medium text-primary">
              Preview lesson
            </span>
          )}

          {currentLesson.completed && (
            <span className="font-medium text-green-600">
              ✓ Completed
            </span>
          )}
        </div>
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_350px]">
        {/* MAIN LESSON AREA */}

        <section className="min-w-0">
          {isCurrentLessonLocked ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center rounded-xl border border-line bg-surface p-8 text-center">
              <span className="text-5xl" aria-hidden="true">
                🔒
              </span>

              <h2 className="mt-5 text-xl font-bold">
                This lesson is locked
              </h2>

              <p className="mt-3 max-w-md text-sm leading-6 text-ink-muted">
                Enroll in this course to unlock this lesson and access
                the complete learning content.
              </p>

              <Link
                to={`/courses/${courseSlug}`}
                className="btn-primary mt-6"
              >
                View Course
              </Link>
            </div>
          ) : currentLesson.has_video ? (
             <BunnyPlayer
  key={currentLesson.id}
  lessonId={currentLesson.id}
  initialPosition={currentLesson.position_seconds}
/>
          ) : (
            <div className="flex min-h-[280px] flex-col items-center justify-center rounded-xl border border-line bg-surface p-8 text-center">
              <span className="text-4xl" aria-hidden="true">
                🎬
              </span>

              <h2 className="mt-4 text-lg font-semibold">
                Video not available
              </h2>

              <p className="mt-2 text-sm text-ink-muted">
                The video for this lesson has not been uploaded yet.
              </p>
            </div>
          )}

          {/* LESSON DESCRIPTION */}

          {!isCurrentLessonLocked && (
            <>
              <div className="mt-6">
                <h2 className="text-xl font-semibold">
                  About This Lesson
                </h2>

                <p className="mt-3 whitespace-pre-line text-sm leading-7 text-ink-muted">
                  {currentLesson.description ||
                    "No lesson description is available yet."}
                </p>
              </div>

              {/* RESOURCES */}

              {currentLesson.resources.length > 0 && (
                <div className="mt-8">
                  <h2 className="text-lg font-semibold">
                    Lesson Resources
                  </h2>

                  <div className="mt-3 space-y-2">
                    {currentLesson.resources.map((resource) => {
                      const isOpening =
                        openingResourceId === resource.id;

                      return (
                        <div
                          key={resource.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span aria-hidden="true">📄</span>

                            <span className="break-words text-sm font-medium">
                              {resource.title}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              openLessonResource(resource.id)
                            }
                            disabled={isOpening}
                            className="btn-outline shrink-0 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {isOpening ? "Opening..." : "Open PDF"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* PROGRESS */}

              <div className="mt-6 rounded-lg border border-line p-4">
                <p className="text-sm font-medium">
                  Lesson Progress
                </p>

                <p className="mt-1 text-sm text-ink-muted">
                  {currentLesson.completed
                    ? "Completed"
                    : formatProgress(currentLesson.position_seconds)}
                </p>
              </div>
            </>
          )}

          {/* PREVIOUS / NEXT NAVIGATION */}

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

        {/* COURSE CURRICULUM SIDEBAR */}

        <aside className="overflow-hidden rounded-xl border border-line bg-surface">
          <div className="border-b border-line p-5">
            <h2 className="font-semibold">
              Course Content
            </h2>

            <p className="mt-1 text-sm text-ink-muted">
              {lessons.length} lessons · {modules.length} modules
            </p>

            <div className="mt-4">
              <div className="mb-2 flex justify-between text-xs text-ink-muted">
                <span>Accessible lesson completion</span>

                <span>
                  {completedLessons}/{accessibleLessons.length}
                </span>
              </div>

              <div className="h-2 overflow-hidden rounded-full bg-surface-secondary">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{
                    width:
                      accessibleLessons.length > 0
                        ? `${(completedLessons / accessibleLessons.length) * 100}%`
                        : "0%",
                  }}
                />
              </div>
            </div>

            {course.has_full_access ? (
              <p className="mt-3 text-xs font-medium text-green-600">
                ✓ Full course access
              </p>
            ) : (
              <p className="mt-3 text-xs text-ink-muted">
                Preview and unlocked lessons are available.
              </p>
            )}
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

                    {module.is_locked && (
                      <span
                        className="ml-auto text-xs"
                        title="Module contains locked content"
                      >
                        🔒
                      </span>
                    )}
                  </div>

                  <p className="mt-1 text-xs text-ink-muted">
                    {module.lessons.length} lessons
                    {" · "}
                    {module.is_locked
                      ? "Locked module"
                      : "Unlocked module"}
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

                        <span className="mt-1 block text-xs text-ink-muted">
                          {formatDuration(lesson.duration_seconds)}
                        </span>

                        {lesson.is_preview && (
                          <span className="mt-1 inline-block text-xs font-medium text-primary">
                            Preview
                          </span>
                        )}

                        {lesson.completed && (
                          <span className="mt-1 ml-2 inline-block text-xs text-green-600">
                            ✓ Completed
                          </span>
                        )}
                      </span>

                      {lesson.is_locked ? (
                        <span
                          className="text-sm text-ink-muted"
                          title="Lesson locked"
                          aria-label="Lesson locked"
                        >
                          🔒
                        </span>
                      ) : lesson.completed ? (
                        <span
                          className="text-sm text-green-600"
                          title="Completed"
                        >
                          ✓
                        </span>
                      ) : active ? (
                        <span className="text-xs font-medium text-primary">
                          Current
                        </span>
                      ) : (
                        <span className="text-xs text-ink-muted">
                          ▶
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
