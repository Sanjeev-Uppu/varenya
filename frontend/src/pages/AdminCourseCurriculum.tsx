import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, BookOpen, Save } from "lucide-react";

import {
  api,
  errorMessage,
  type CourseDetail,
} from "../lib/api";
import CourseCurriculumStep, {
  type CurriculumLesson,
  type CurriculumModule,
  type LessonResource,
  type UploadQueueItem,
} from "../components/admin/CourseCurriculumStep";
import { createLessonUploadTask, type UploadTask, type UploadProgress, type UploadStatus } from "../lib/uploadManager";

type CourseWithCurriculum = Omit<CourseDetail, "modules"> & {
  modules?: Array<{
    id?: string;
    title?: string;
    is_locked?: boolean;
    lessons?: Array<{
      id?: string;
      title?: string;
      description?: string;
      video_id?: string | null;
      duration_seconds?: number;
      is_preview?: boolean;
    }>;
  }>;
};

type PendingUpload = UploadQueueItem & { file: File };

const MAX_PARALLEL_UPLOADS = 2;
const formatUploadError = (error: unknown) => error instanceof Error ? error.message : "Upload failed.";

const makeKey = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

export default function AdminCourseCurriculum() {
  const { courseId } = useParams<{ courseId: string }>();
  const navigate = useNavigate();

  const [course, setCourse] = useState<CourseWithCurriculum | null>(null);
  const [modules, setModules] = useState<CurriculumModule[]>([]);
  const [lessonResources, setLessonResources] = useState<
    Record<string, LessonResource[]>
  >({});
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const [deletedModuleIds, setDeletedModuleIds] = useState<string[]>([]);
  const [deletedLessonIds, setDeletedLessonIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const submitLock = useRef(false);
  const uploadTasks = useRef(new Map<string, UploadTask>());

  const pendingUploadView = useMemo<UploadQueueItem[]>(
    () =>
      pendingUploads.map(({ file: _file, ...item }) => ({
        ...item,
        fileName: item.fileName,
        fileSize: item.fileSize,
      })),
    [pendingUploads],
  );

  const loadCurriculum = useCallback(async () => {
    if (!courseId) {
      setError("Course ID is missing.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    try {
      const response = await api.get<CourseWithCurriculum>(
        `/admin/courses/${courseId}`,
      );
      setCourse(response.data);

      const mappedModules: CurriculumModule[] = (response.data.modules ?? []).map(
        (module) => ({
          id: module.id,
          clientKey: `module-${module.id ?? crypto.randomUUID()}`,
          title: module.title ?? "",
          is_locked: module.is_locked ?? true,
          lessons: (module.lessons ?? []).map((lesson) => ({
            id: lesson.id,
            clientKey: `lesson-${lesson.id ?? crypto.randomUUID()}`,
            title: lesson.title ?? "",
            description: lesson.description ?? "",
            video_id: lesson.video_id ?? "",
            duration_seconds: Number(lesson.duration_seconds ?? 0),
            is_preview: Boolean(lesson.is_preview),
          })),
        }),
      );
      setModules(mappedModules);
      setDeletedModuleIds([]);
      setDeletedLessonIds([]);
      setPendingUploads([]);

      const resourceEntries = await Promise.all(
        (response.data.modules ?? []).flatMap((module) =>
          (module.lessons ?? [])
            .filter((lesson) => Boolean(lesson.id))
            .map(async (lesson) => {
              try {
                const resources = await api.get<LessonResource[]>(
                  `/admin/lessons/${lesson.id}/resources`,
                );
                return [lesson.id as string, resources.data ?? []] as const;
              } catch {
                return [lesson.id as string, [] as LessonResource[]] as const;
              }
            }),
        ),
      );
      setLessonResources(Object.fromEntries(resourceEntries));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    void loadCurriculum();
  }, [loadCurriculum]);

  const addModule = () => {
    setModules((previous) => [
      ...previous,
      {
        clientKey: makeKey("module"),
        title: `Module ${previous.length + 1}`,
        is_locked: true,
        lessons: [],
      },
    ]);
  };

  const updateModule = (
    moduleIndex: number,
    patch: Partial<CurriculumModule>,
  ) => {
    setModules((previous) =>
      previous.map((module, index) =>
        index === moduleIndex ? { ...module, ...patch } : module,
      ),
    );
  };

  const removeModule = (moduleIndex: number) => {
    const module = modules[moduleIndex];
    const lessonKeys = new Set(
      module?.lessons.map((lesson) => lesson.clientKey) ?? [],
    );
    if (module?.id) {
      setDeletedModuleIds((previous) => [...previous, module.id!]);
    }
    setPendingUploads((previous) => previous.filter((item) => {
      if (lessonKeys.has(item.lessonKey)) {
        void uploadTasks.current.get(item.id)?.cancel();
        uploadTasks.current.delete(item.id);
        return false;
      }
      return true;
    }));
    setModules((previous) =>
      previous.filter((_, index) => index !== moduleIndex),
    );
  };

  const moveModule = (moduleIndex: number, direction: -1 | 1) => {
    setModules((previous) => {
      const next = [...previous];
      const target = moduleIndex + direction;
      if (target < 0 || target >= next.length) return previous;
      [next[moduleIndex], next[target]] = [next[target], next[moduleIndex]];
      return next;
    });
  };

  const addLesson = (moduleIndex: number) => {
    setModules((previous) =>
      previous.map((module, index) =>
        index === moduleIndex
          ? {
              ...module,
              lessons: [
                ...module.lessons,
                {
                  clientKey: makeKey("lesson"),
                  title: `Lesson ${module.lessons.length + 1}`,
                  description: "",
                  video_id: "",
                  duration_seconds: 0,
                  is_preview: false,
                },
              ],
            }
          : module,
      ),
    );
  };

  const updateLesson = (
    moduleIndex: number,
    lessonIndex: number,
    patch: Partial<CurriculumLesson>,
  ) => {
    setModules((previous) =>
      previous.map((module, index) =>
        index === moduleIndex
          ? {
              ...module,
              lessons: module.lessons.map((lesson, itemIndex) =>
                itemIndex === lessonIndex ? { ...lesson, ...patch } : lesson,
              ),
            }
          : module,
      ),
    );
  };

  const removeLesson = (moduleIndex: number, lessonIndex: number) => {
    const lesson = modules[moduleIndex]?.lessons[lessonIndex];
    if (lesson?.id) {
      setDeletedLessonIds((previous) => [...previous, lesson.id!]);
      setLessonResources((previous) => {
        const next = { ...previous };
        delete next[lesson.id!];
        return next;
      });
    }
    if (lesson) {
      setPendingUploads((previous) => previous.filter((item) => {
        if (item.lessonKey === lesson.clientKey) {
          void uploadTasks.current.get(item.id)?.cancel();
          uploadTasks.current.delete(item.id);
          return false;
        }
        return true;
      }));
    }
    setModules((previous) =>
      previous.map((module, index) =>
        index === moduleIndex
          ? {
              ...module,
              lessons: module.lessons.filter(
                (_, itemIndex) => itemIndex !== lessonIndex,
              ),
            }
          : module,
      ),
    );
  };

  const moveLesson = (
    moduleIndex: number,
    lessonIndex: number,
    direction: -1 | 1,
  ) => {
    setModules((previous) =>
      previous.map((module, index) => {
        if (index !== moduleIndex) return module;
        const lessons = [...module.lessons];
        const target = lessonIndex + direction;
        if (target < 0 || target >= lessons.length) return module;
        [lessons[lessonIndex], lessons[target]] = [
          lessons[target],
          lessons[lessonIndex],
        ];
        return { ...module, lessons };
      }),
    );
  };

  const queueUpload = (
    lessonKey: string,
    kind: "video" | "resource",
    file?: File,
  ) => {
    if (!file) return;
    if (kind === "video" && !file.type.startsWith("video/")) {
      setError("Choose a valid video file.");
      return;
    }
    setPendingUploads((previous) => [
      ...(kind === "video"
        ? previous.filter(
            (item) =>
              !(item.lessonKey === lessonKey && item.kind === "video"),
          )
        : previous),
      {
        id: makeKey("upload"),
        lessonKey,
        kind,
        fileName: file.name,
        fileSize: file.size,
        file,
        status: "queued",
      },
    ]);
    setError("");
    setSuccess(
      `${kind === "video" ? "Video" : "Attachment"} added. Save curriculum to upload it.`,
    );
  };


const cancelUpload = (uploadId: string) => {
  const task = uploadTasks.current.get(uploadId);

  // Cancel the upload and backend session if a task exists.
  if (task) {
    void task.cancel();
    uploadTasks.current.delete(uploadId);
  }

  // Remove the upload entry from the queue immediately.
  setPendingUploads((previous) =>
    previous.filter((item) => item.id !== uploadId)
  );
};


  const pauseUpload = (uploadId: string) => {
    void uploadTasks.current.get(uploadId)?.pause();
  };

  const resumeUpload = (uploadId: string) => {
    uploadTasks.current.get(uploadId)?.resume();
  };

  const retryUpload = (uploadId: string) => {
    setPendingUploads((previous) =>
      previous.map((item) =>
        item.id === uploadId && item.status === "failed"
          ? { ...item, status: "queued", error: undefined, progress: 0 }
          : item,
      ),
    );
    setError("");
  };

  const deleteResource = async (resource: LessonResource) => {
    if (!window.confirm(`Delete resource “${resource.filename}”?`)) return;
    setError("");
    try {
      await api.delete(`/admin/lesson-resources/${resource.id}`);
      setLessonResources((previous) => ({
        ...previous,
        [resource.lesson_id]: (previous[resource.lesson_id] ?? []).filter(
          (item) => item.id !== resource.id,
        ),
      }));
      setSuccess("Lesson resource deleted.");
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const saveCurriculum = async () => {
    if (!courseId || submitLock.current || saving || uploadingKey) return;
    setError("");
    setSuccess("");

    for (let moduleIndex = 0; moduleIndex < modules.length; moduleIndex += 1) {
      const module = modules[moduleIndex];
      if (module.title.trim().length < 3) {
        setError(`Enter a module title with at least 3 characters for Module ${moduleIndex + 1}.`);
        return;
      }
      for (let lessonIndex = 0; lessonIndex < module.lessons.length; lessonIndex += 1) {
        const lesson = module.lessons[lessonIndex];
        if (lesson.title.trim().length < 3) {
          setError(`Enter a lesson title with at least 3 characters for Lesson ${lessonIndex + 1} in Module ${moduleIndex + 1}.`);
          return;
        }
        if (!Number.isInteger(Number(lesson.duration_seconds)) || Number(lesson.duration_seconds) < 0) {
          setError(`Enter a valid duration for Lesson ${lessonIndex + 1} in Module ${moduleIndex + 1}.`);
          return;
        }
      }
    }

    if (pendingUploads.some((item) => item.status === "failed")) {
      setError("Retry or remove failed uploads before saving.");
      return;
    }

    submitLock.current = true;
    setSaving(true);
    try {
      for (const lessonId of deletedLessonIds) {
        await api.delete(`/admin/lessons/${lessonId}`);
      }
      for (const moduleId of deletedModuleIds) {
        await api.delete(`/admin/modules/${moduleId}`);
      }

      const savedModules = modules.map((module) => ({
        ...module,
        lessons: [...module.lessons],
      }));

      for (const module of savedModules) {
        let moduleId = module.id;
        const modulePayload = {
          title: module.title.trim(),
          is_locked: module.is_locked,
        };

        if (moduleId) {
          await api.patch(`/admin/modules/${moduleId}`, modulePayload);
        } else {
          const created = await api.post<{ id: string }>(
            `/admin/courses/${courseId}/modules`,
            modulePayload,
          );
          moduleId = created.data.id;
          module.id = moduleId;
          setModules((previous) =>
            previous.map((item) =>
              item.clientKey === module.clientKey
                ? { ...item, id: moduleId }
                : item,
            ),
          );
        }

        for (const lesson of module.lessons) {
          const payload = {
            title: lesson.title.trim(),
            description: lesson.description,
            video_id: lesson.video_id.trim() || null,
            duration_seconds: Number(lesson.duration_seconds) || 0,
            is_preview: lesson.is_preview,
          };

          if (lesson.id) {
            await api.patch(`/admin/lessons/${lesson.id}`, payload);
          } else {
            const created = await api.post<{ id: string }>(
              `/admin/modules/${moduleId}/lessons`,
              payload,
            );
            lesson.id = created.data.id;
            setModules((previous) =>
              previous.map((currentModule) => ({
                ...currentModule,
                lessons: currentModule.lessons.map((currentLesson) =>
                  currentLesson.clientKey === lesson.clientKey
                    ? { ...currentLesson, id: created.data.id }
                    : currentLesson,
                ),
              })),
            );
          }
        }
      }

      // Keep the order sent to the API consistent with the displayed order.
      for (const module of savedModules) {
        const lessonIds = module.lessons
          .map((lesson) => lesson.id)
          .filter((id): id is string => Boolean(id));
        if (module.id && lessonIds.length) {
          await api.put(`/admin/modules/${module.id}/lessons/reorder`, {
            ids: lessonIds,
          });
        }
      }

      const moduleIds = savedModules
        .map((module) => module.id)
        .filter((id): id is string => Boolean(id));
      if (moduleIds.length) {
        await api.put(`/admin/courses/${courseId}/modules/reorder`, {
          ids: moduleIds,
        });
      }

      // Upload only after all lesson records have been persisted.
      const uploadJobs: Array<{ item: PendingUpload; lesson: CurriculumLesson }> = [];
      for (const module of savedModules) {
        for (const lesson of module.lessons) {
          if (!lesson.id) continue;
          for (const item of pendingUploads) {
            if (item.lessonKey === lesson.clientKey && item.status === "queued") {
              uploadJobs.push({ item, lesson });
            }
          }
        }
      }

      let nextJobIndex = 0;
      let uploadFailure: unknown = null;

      const runUploadWorker = async () => {
        while (nextJobIndex < uploadJobs.length && !uploadFailure) {
          const { item, lesson } = uploadJobs[nextJobIndex++];
          if (!lesson.id) continue;

          setUploadingKey(`${item.kind}:${lesson.id}`);
          setPendingUploads((previous) => previous.map((queued) =>
            queued.id === item.id ? { ...queued, status: "preparing", error: undefined } : queued
          ));

          const task = createLessonUploadTask({
            lessonId: lesson.id,
            file: item.file,
            uploadType: item.kind === "video" ? "video" : "document",
            title: item.kind === "resource" ? item.file.name.replace(/\\.[^.]+$/, "") : lesson.title,
            onStatusChange: (status: UploadStatus) => {
              setPendingUploads((previous) => previous.map((queued) =>
                queued.id === item.id ? { ...queued, status } : queued
              ));
            },
            onProgress: (progress: UploadProgress) => {
              setPendingUploads((previous) => previous.map((queued) =>
                queued.id === item.id
                  ? { ...queued, progress: progress.percentage, speedBytesPerSecond: progress.speedBytesPerSecond, remainingSeconds: progress.remainingSeconds }
                  : queued
              ));
            },
            onError: (uploadError) => {
              setPendingUploads((previous) => previous.map((queued) =>
                queued.id === item.id ? { ...queued, status: "failed", error: uploadError.message } : queued
              ));
            },
          });

          uploadTasks.current.set(item.id, task);

          try {
            await task.start();
            if (task.getStatus() !== "completed") {
              if (task.getStatus() !== "cancelled") throw new Error("Upload did not complete.");
            } else {
              setPendingUploads((previous) => previous.map((queued) =>
                queued.id === item.id ? { ...queued, status: "completed", progress: 100, error: undefined } : queued
              ));
            }
          } catch (uploadError) {
            uploadFailure = uploadError;
            setPendingUploads((previous) => previous.map((queued) =>
              queued.id === item.id
                ? { ...queued, status: "failed", error: formatUploadError(uploadError) }
                : queued
            ));
          } finally {
            uploadTasks.current.delete(item.id);
            setUploadingKey(null);
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(MAX_PARALLEL_UPLOADS, uploadJobs.length) }, () => runUploadWorker()),
      );

      if (uploadFailure) throw uploadFailure;

      setDeletedLessonIds([]);
      setDeletedModuleIds([]);
      setSuccess("Curriculum saved successfully.");
      await loadCurriculum();
      setSuccess("Curriculum saved successfully.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploadingKey(null);
      setSaving(false);
      submitLock.current = false;
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl py-12 text-sm text-ink-muted">
        Loading course curriculum…
      </div>
    );
  }

  if (!course) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 py-8">
        <p className="text-sm text-red-700">{error || "Course could not be loaded."}</p>
        <button
          type="button"
          onClick={() => navigate("/admin/courses")}
          className="text-sm font-medium text-[#800020] underline"
        >
          Back to courses
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => navigate("/admin/courses")}
            className="mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center border border-line text-ink-muted hover:bg-[#F5F0E6]"
            aria-label="Back to courses"
          >
            <ArrowLeft size={16} />
          </button>
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-[#800020]">
              Curriculum management
            </p>
            <h1 className="mt-1 text-xl font-semibold text-ink">
              {course.title}
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Manage modules, lessons, previews, videos and learning resources.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void saveCurriculum()}
          disabled={saving || uploadingKey !== null}
          className="inline-flex items-center justify-center gap-2 bg-[#800020] px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Save size={16} />
          {saving ? "Saving curriculum…" : "Save curriculum"}
        </button>
      </header>

      {error && (
        <div role="alert" className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div role="status" className="border border-[#800020]/20 bg-[#F5F0E6] px-4 py-3 text-sm text-[#800020]">
          {success}
        </div>
      )}

      <div className="flex items-center gap-2 border-b border-line pb-4 text-xs text-ink-muted">
        <BookOpen size={15} />
        <span>Course details are managed separately.</span>
      </div>

      <CourseCurriculumStep
        modules={modules}
        lessonResources={lessonResources}
        uploadingKey={uploadingKey}
        saving={saving}
        onAddModule={addModule}
        onUpdateModule={updateModule}
        onRemoveModule={removeModule}
        onMoveModule={moveModule}
        onAddLesson={addLesson}
        onUpdateLesson={updateLesson}
        onRemoveLesson={removeLesson}
        onMoveLesson={moveLesson}
        onUploadVideo={(lessonKey, file) =>
          queueUpload(lessonKey, "video", file)
        }
        onUploadResource={(lessonKey, file) =>
          queueUpload(lessonKey, "resource", file)
        }
        onDeleteResource={(resource) => void deleteResource(resource)}
        pendingUploads={pendingUploadView}
        onCancelUpload={cancelUpload}
        onRetryUpload={retryUpload}
        onPauseUpload={pauseUpload}
        onResumeUpload={resumeUpload}
      />

      <div className="flex justify-end border-t border-line pt-4">
        <button
          type="button"
          onClick={() => void saveCurriculum()}
          disabled={saving || uploadingKey !== null}
          className="inline-flex items-center gap-2 bg-[#800020] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
        >
          <Save size={16} />
          {saving ? "Saving…" : "Save curriculum"}
        </button>
      </div>
    </div>
  );
}
