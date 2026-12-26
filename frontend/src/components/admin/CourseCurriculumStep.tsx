
import React, { useEffect, useRef, useState } from "react";
import {
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Lock,
  Unlock,
  Video,
  Upload,
  Pause,
  Play,
  FileText,
  Layers3,
  BookOpen,
  Clock3,
  Info,
  X,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  LoaderCircle,
} from "lucide-react";

export type LessonResource = {
  id: string;
  lesson_id: string;
  title: string;
  filename: string;
  content_type: string;
  size_bytes: number;
};

export type CurriculumLesson = {
  id?: string;
  clientKey: string;
  title: string;
  description: string;
  video_id: string;
  duration_seconds: number;
  is_preview: boolean;
};

export type CurriculumModule = {
  id?: string;
  clientKey: string;
  title: string;
  is_locked: boolean;
  lessons: CurriculumLesson[];
};

export type UploadQueueItem = {
  id: string;
  lessonKey: string;
  kind: "video" | "resource";
  fileName: string;
  fileSize: number;
  status:
    | "queued"
    | "preparing"
    | "uploading"
    | "paused"
    | "finalizing"
    | "completed"
    | "failed"
    | "cancelled";
  error?: string;
  progress?: number;
  speedBytesPerSecond?: number;
  remainingSeconds?: number | null;
};

type CourseCurriculumStepProps = {
  modules: CurriculumModule[];
  lessonResources: Record<string, LessonResource[]>;
  uploadingKey: string | null;
  saving?: boolean;

  onAddModule: () => void;
  onUpdateModule: (
    moduleIndex: number,
    patch: Partial<CurriculumModule>,
  ) => void;
  onRemoveModule: (moduleIndex: number) => void;
  onMoveModule: (moduleIndex: number, direction: -1 | 1) => void;

  onAddLesson: (moduleIndex: number) => void;
  onUpdateLesson: (
    moduleIndex: number,
    lessonIndex: number,
    patch: Partial<CurriculumLesson>,
  ) => void;
  onRemoveLesson: (moduleIndex: number, lessonIndex: number) => void;
  onMoveLesson: (
    moduleIndex: number,
    lessonIndex: number,
    direction: -1 | 1,
  ) => void;

  onUploadVideo: (lessonKey: string, file?: File) => void;
  onUploadResource: (lessonKey: string, file?: File) => void;
  pendingUploadCount?: number;
  onDeleteResource: (resource: LessonResource) => void;

  // Optional queue props. AdminCourses will provide these when updated.
  pendingUploads?: UploadQueueItem[];
  onCancelUpload?: (uploadId: string) => void;
  onRetryUpload?: (uploadId: string) => void;
  onPauseUpload?: (uploadId: string) => void;
  onResumeUpload?: (uploadId: string) => void;
};

const inputClass =
  "w-full min-w-0 rounded-md border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none focus:border-[#800020] focus:ring-2 focus:ring-[#800020]/10 disabled:cursor-not-allowed disabled:opacity-60";

const labelClass = "mb-1.5 block text-sm font-medium text-ink";

function Field({
  label,
  htmlFor,
  help,
  children,
}: {
  label: string;
  htmlFor?: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label className={labelClass} htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {help && <p className="mt-1.5 text-xs text-ink-muted">{help}</p>}
    </div>
  );
}

function formatFileSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function formatDuration(seconds: number) {
  const minutes = Math.max(0, Number(seconds) || 0) / 60;
  return `${Number.isInteger(minutes) ? minutes : minutes.toFixed(1)} min`;
}

function QueueStatus({ status }: { status: UploadQueueItem["status"] }) {
  const config: Record<UploadQueueItem["status"], { label: string; className: string; icon: React.ReactNode }> = {
    queued: { label: "Queued", className: "text-ink-muted", icon: <Clock3 size={13} /> },
    preparing: { label: "Preparing", className: "text-ink-muted", icon: <LoaderCircle size={13} /> },
    uploading: { label: "Uploading", className: "text-[#800020]", icon: <LoaderCircle size={13} /> },
    paused: { label: "Paused", className: "text-amber-700", icon: <Pause size={13} /> },
    finalizing: { label: "Finalizing", className: "text-[#800020]", icon: <LoaderCircle size={13} /> },
    completed: { label: "Completed", className: "text-green-700", icon: <CheckCircle2 size={13} /> },
    failed: { label: "Failed", className: "text-red-700", icon: <AlertCircle size={13} /> },
    cancelled: { label: "Cancelled", className: "text-ink-muted", icon: <X size={13} /> },
  };

  const item = config[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${item.className}`}>
      {item.icon}
      {item.label}
    </span>
  );
}

function formatTransferRate(bytesPerSecond: number) {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return "—";
  const mbps = bytesPerSecond / (1024 * 1024);
  return `${mbps >= 1 ? mbps.toFixed(2) : (bytesPerSecond / 1024).toFixed(0)} ${mbps >= 1 ? "MB/s" : "KB/s"}`;
}

function formatRemaining(seconds?: number | null) {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "Calculating time…";
  const safe = Math.ceil(seconds);
  if (safe < 60) return `${safe}s remaining`;
  const minutes = Math.floor(safe / 60);
  const remaining = safe % 60;
  return remaining ? `${minutes}m ${remaining}s remaining` : `${minutes}m remaining`;
}

export default function CourseCurriculumStep({
  modules,
  lessonResources,
  uploadingKey,
  saving = false,
  onAddModule,
  onUpdateModule,
  onRemoveModule,
  onMoveModule,
  onAddLesson,
  onUpdateLesson,
  onRemoveLesson,
  onMoveLesson,
  onUploadVideo,
  onUploadResource,
  pendingUploadCount = 0,
  onDeleteResource,
  pendingUploads = [],
  onCancelUpload,
  onRetryUpload,
  onPauseUpload,
  onResumeUpload,
}: CourseCurriculumStepProps) {
  const [openModuleKey, setOpenModuleKey] = useState<string | null>(
    modules[0]?.clientKey ?? null,
  );
  const previousModuleCount = useRef(modules.length);
  const [openLessonKeys, setOpenLessonKeys] = useState<Set<string>>(
    () => new Set(modules.flatMap((module) => module.lessons.map((lesson) => lesson.clientKey))),
  );

  useEffect(() => {
    setOpenLessonKeys((current) => {
      const next = new Set(current);
      modules.forEach((module) => module.lessons.forEach((lesson) => {
        if (!next.has(lesson.clientKey) && !lesson.id) next.add(lesson.clientKey);
      }));
      return next;
    });
  }, [modules]);

  useEffect(() => {
    if (modules.length > previousModuleCount.current) {
      setOpenModuleKey(
        modules[modules.length - 1]?.clientKey ?? null,
      );
    } else if (modules.length < previousModuleCount.current) {
      setOpenModuleKey((current) =>
        modules.some((module) => module.clientKey === current)
          ? current
          : modules[modules.length - 1]?.clientKey ?? null,
      );
    } else if (
      openModuleKey &&
      !modules.some((module) => module.clientKey === openModuleKey)
    ) {
      setOpenModuleKey(modules[0]?.clientKey ?? null);
    }

    previousModuleCount.current = modules.length;
  }, [modules, openModuleKey]);

  const totalLessons = modules.reduce(
    (total, module) => total + module.lessons.length,
    0,
  );

  const lockedModules = modules.filter((module) => module.is_locked).length;

  const queueCount = pendingUploads.length || pendingUploadCount;
  const queuedCount = pendingUploads.filter(
    (item) => item.status === "queued",
  ).length;
  const failedCount = pendingUploads.filter(
    (item) => item.status === "failed",
  ).length;
  const uploadingCount = pendingUploads.filter(
    (item) => item.status === "uploading" || item.status === "preparing" || item.status === "finalizing",
  ).length;
  const pausedCount = pendingUploads.filter(
    (item) => item.status === "paused",
  ).length;
  const completedCount = pendingUploads.filter(
    (item) => item.status === "completed",
  ).length;

  const getLessonUploads = (lessonKey: string) =>
    pendingUploads.filter((item) => item.lessonKey === lessonKey);

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#F5F0E6] text-[#800020]">
            <Layers3 size={20} />
          </span>

          <div>
            <h3 className="font-semibold text-ink">Course curriculum</h3>
            <p className="text-xs text-ink-muted">
              Organise your course into modules and lessons.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onAddModule}
          disabled={saving}
          className="btn-primary inline-flex items-center justify-center gap-2"
        >
          <Plus size={16} />
          Add module
        </button>
      </div>

      {/* Upload queue summary */}
      {queueCount > 0 && (
        <div className="sticky top-16 z-40 -mx-1 rounded-md border border-[#800020]/20 bg-[#F5F0E6]/95 p-4 shadow-md backdrop-blur-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-[#800020]">
                Upload queue
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Selected files are uploaded after the course and lesson
                records are saved.
              </p>
            </div>

            <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#800020]">
              {queueCount} {queueCount === 1 ? "file" : "files"}
            </span>
          </div>

          {pendingUploads.length > 0 && (
            <>
              <div className="mt-3 flex flex-wrap gap-3 text-xs">
                {queuedCount > 0 && (
                  <span className="text-ink-muted">
                    {queuedCount} queued
                  </span>
                )}
                {uploadingCount > 0 && (
                  <span className="font-medium text-[#800020]">
                    {uploadingCount} uploading
                  </span>
                )}
                {pausedCount > 0 && (
                  <span className="font-medium text-amber-700">{pausedCount} paused</span>
                )}
                {completedCount > 0 && (
                  <span className="font-medium text-green-700">{completedCount} completed</span>
                )}
                {failedCount > 0 && (
                  <span className="font-medium text-red-700">
                    {failedCount} failed
                  </span>
                )}
              </div>

              {failedCount > 0 && (
                <p className="mt-2 text-xs leading-5 text-red-700">
                  Some files failed to upload. Use Retry to add them back to
                  the queue, then save the course again.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {/* Curriculum summary */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-md border border-line bg-surface p-3">
          <p className="text-xs text-ink-muted">Modules</p>
          <p className="mt-1 text-xl font-semibold text-ink">
            {modules.length}
          </p>
        </div>

        <div className="rounded-md border border-line bg-surface p-3">
          <p className="text-xs text-ink-muted">Lessons</p>
          <p className="mt-1 text-xl font-semibold text-ink">
            {totalLessons}
          </p>
        </div>

        <div className="rounded-md border border-line bg-surface p-3">
          <p className="text-xs text-ink-muted">Locked modules</p>
          <p className="mt-1 text-xl font-semibold text-ink">
            {lockedModules}
          </p>
        </div>
      </div>

      {/* Access information */}
      <div className="flex items-start gap-3 rounded-md border border-[#800020]/15 bg-[#F5F0E6]/50 p-4">
        <Info
          size={17}
          className="mt-0.5 shrink-0 text-[#800020]"
        />
        <div>
          <p className="text-sm font-medium text-ink">
            Module access settings
          </p>
          <p className="mt-1 text-xs leading-5 text-ink-muted">
            Unlocked modules are available according to your existing
            course-access rules. Locked modules require the appropriate
            student access or purchase. Preview lessons retain their existing
            preview setting.
          </p>
        </div>
      </div>

      {/* Empty state */}
      {modules.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-surface px-5 py-12 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#F5F0E6] text-[#800020]">
            <BookOpen size={23} />
          </span>

          <h4 className="mt-4 font-semibold text-ink">
            No modules added yet
          </h4>

          <p className="mx-auto mt-1 max-w-sm text-sm text-ink-muted">
            Start building your curriculum by creating your first module.
            You can add lessons and videos inside each module.
          </p>

          <button
            type="button"
            onClick={onAddModule}
            disabled={saving}
            className="btn-primary mt-5 inline-flex items-center gap-2"
          >
            <Plus size={16} />
            Create first module
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {modules.map((module, moduleIndex) => {
            const moduleKey =
              module.clientKey || module.id || `module-${moduleIndex}`;
            const isOpen = openModuleKey === moduleKey;
            const moduleTitleError =
              module.title.trim().length > 0 &&
              module.title.trim().length < 3;

            return (
              <section
                key={moduleKey}
                className="overflow-hidden rounded-lg border border-line bg-surface"
              >
                {/* Accordion trigger */}
                <button
                  type="button"
                  onClick={() =>
                    setOpenModuleKey(isOpen ? null : moduleKey)
                  }
                  className="flex w-full items-center justify-between gap-4 p-4 text-left hover:bg-[#F5F0E6]/30"
                  aria-expanded={isOpen}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#F5F0E6] text-sm font-semibold text-[#800020]">
                      {String(moduleIndex + 1).padStart(2, "0")}
                    </span>

                    <div className="min-w-0">
                      <p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-ink">
                        <span className="truncate">{module.title || `Module ${moduleIndex + 1}`}</span>
                        {module.title.trim().length >= 3 && module.lessons.length > 0 &&
                          module.lessons.every((lesson) => lesson.title.trim().length >= 3) && (
                            <CheckCircle2 size={15} className="shrink-0 text-green-600" aria-label="Module details valid" />
                          )}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {module.lessons.length}{" "}
                        {module.lessons.length === 1 ? "lesson" : "lessons"} ·{" "}
                        {module.is_locked ? "Locked" : "Unlocked"}
                      </p>
                    </div>
                  </div>

                  <ChevronDown
                    size={18}
                    className={`shrink-0 ${isOpen ? "rotate-180" : ""}`}
                  />
                </button>

                {isOpen && (
                  <>
                    {/* Module header */}
                    <div className="border-b border-line bg-[#F5F0E6]/30 p-4">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#F5F0E6] text-sm font-semibold text-[#800020]">
                          {String(moduleIndex + 1).padStart(2, "0")}
                        </div>

                        <div className="min-w-0 flex-1">
                          <Field
                            label="Module title"
                            htmlFor={`module-title-${moduleKey}`}
                          >
                            <input
                              id={`module-title-${moduleKey}`}
                              className={`${inputClass} ${
                                moduleTitleError
                                  ? "border-red-500 focus:border-red-500 focus:ring-red-500/10"
                                  : ""
                              }`}
                              value={module.title}
                              onChange={(event) =>
                                onUpdateModule(moduleIndex, {
                                  title: event.target.value,
                                })
                              }
                              placeholder="Enter module title"
                              maxLength={250}
                              disabled={saving}
                              aria-invalid={moduleTitleError}
                            />
                          </Field>

                          {moduleTitleError && (
                            <p className="mt-1.5 text-xs text-red-600">
                              Module title must contain at least 3 characters.
                            </p>
                          )}

                          <p className="mt-2 text-xs text-ink-muted">
                            {module.lessons.length}{" "}
                            {module.lessons.length === 1
                              ? "lesson"
                              : "lessons"}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateModule(moduleIndex, {
                                is_locked: !module.is_locked,
                              })
                            }
                            disabled={saving}
                            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium disabled:opacity-50 ${
                              module.is_locked
                                ? "border-amber-200 bg-amber-50 text-amber-800"
                                : "border-green-200 bg-green-50 text-green-700"
                            }`}
                          >
                            {module.is_locked ? (
                              <Lock size={14} />
                            ) : (
                              <Unlock size={14} />
                            )}
                            {module.is_locked ? "Locked" : "Unlocked"}
                          </button>

                          <button
                            type="button"
                            onClick={() => onMoveModule(moduleIndex, -1)}
                            disabled={saving || moduleIndex === 0}
                            className="btn-outline p-2"
                            aria-label="Move module up"
                          >
                            <ChevronUp size={16} />
                          </button>

                          <button
                            type="button"
                            onClick={() => onMoveModule(moduleIndex, 1)}
                            disabled={
                              saving || moduleIndex === modules.length - 1
                            }
                            className="btn-outline p-2"
                            aria-label="Move module down"
                          >
                            <ChevronDown size={16} />
                          </button>

                          <button
                            type="button"
                            onClick={() => onRemoveModule(moduleIndex)}
                            disabled={saving}
                            className="inline-flex items-center gap-1.5 rounded-md border border-red-200 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            <Trash2 size={14} />
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Lessons */}
                    <div className="p-4">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <h4 className="text-sm font-semibold text-ink">
                          Lessons
                          <span className="ml-2 rounded-full bg-[#F5F0E6] px-2 py-0.5 text-xs text-[#800020]">
                            {module.lessons.length}
                          </span>
                        </h4>

                        <button
                          type="button"
                          onClick={() => onAddLesson(moduleIndex)}
                          disabled={saving}
                          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#800020] hover:underline"
                        >
                          <Plus size={15} />
                          Add lesson
                        </button>
                      </div>

                      {module.lessons.length === 0 ? (
                        <div className="rounded-md border border-dashed border-line bg-[#F5F0E6]/20 p-6 text-center">
                          <BookOpen
                            size={22}
                            className="mx-auto text-ink-muted"
                          />
                          <p className="mt-2 text-sm text-ink-muted">
                            No lessons in this module.
                          </p>
                          <button
                            type="button"
                            onClick={() => onAddLesson(moduleIndex)}
                            disabled={saving}
                            className="mt-2 text-sm font-medium text-[#800020] hover:underline"
                          >
                            Add your first lesson
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {module.lessons.map((lesson, lessonIndex) => {
                            const lessonKey = lesson.clientKey;
                            const isLessonOpen = openLessonKeys.has(lessonKey);
                            const resources =
                              lessonResources[lesson.id ?? ""] ?? [];
                            const lessonUploads =
                              getLessonUploads(lessonKey);

                            const videoUploadKey = `video:${lesson.id}`;
                            

                            const lessonTitleError =
                              lesson.title.trim().length > 0 &&
                              lesson.title.trim().length < 3;

                            const lessonTitleId = `lesson-title-${lessonKey}`;
                            const durationId = `lesson-duration-${lessonKey}`;
                            const descriptionId = `lesson-description-${lessonKey}`;
                            const videoId = `lesson-video-${lessonKey}`;

                            return (
                              <article
                                key={lessonKey || lesson.id || `lesson-${moduleIndex}-${lessonIndex}`}
                                className="rounded-md border border-line p-4"
                              >
                                {/* Lesson heading */}
                                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                                  <button
                                    type="button"
                                    onClick={() => setOpenLessonKeys((current) => {
                                      const next = new Set(current);
                                      if (next.has(lessonKey)) next.delete(lessonKey);
                                      else next.add(lessonKey);
                                      return next;
                                    })}
                                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                    aria-expanded={isLessonOpen}
                                  >
                                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[#F5F0E6] text-xs font-semibold text-[#800020]">
                                      {lessonIndex + 1}
                                    </span>
                                    <span className="min-w-0">
                                      <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                                        <span className="truncate">{lesson.title || `Lesson ${lessonIndex + 1}`}</span>
                                        {lesson.title.trim().length >= 3 && (
                                          <CheckCircle2 size={15} className="shrink-0 text-green-600" aria-label="Lesson details valid" />
                                        )}
                                      </span>
                                      <span className="block text-xs text-ink-muted">
                                        Lesson {lessonIndex + 1} · {formatDuration(lesson.duration_seconds)}
                                      </span>
                                    </span>
                                    <ChevronDown size={16} className={`shrink-0 transition-transform ${isLessonOpen ? "rotate-180" : ""}`} />
                                  </button>

                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onMoveLesson(
                                          moduleIndex,
                                          lessonIndex,
                                          -1,
                                        )
                                      }
                                      disabled={
                                        saving || lessonIndex === 0
                                      }
                                      className="rounded border border-line p-1.5 text-ink-muted disabled:opacity-40"
                                      aria-label="Move lesson up"
                                    >
                                      <ChevronUp size={14} />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        onMoveLesson(
                                          moduleIndex,
                                          lessonIndex,
                                          1,
                                        )
                                      }
                                      disabled={
                                        saving ||
                                        lessonIndex ===
                                          module.lessons.length - 1
                                      }
                                      className="rounded border border-line p-1.5 text-ink-muted disabled:opacity-40"
                                      aria-label="Move lesson down"
                                    >
                                      <ChevronDown size={14} />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        onRemoveLesson(
                                          moduleIndex,
                                          lessonIndex,
                                        )
                                      }
                                      disabled={saving}
                                      className="rounded border border-red-200 p-1.5 text-red-700 hover:bg-red-50 disabled:opacity-50"
                                      aria-label="Remove lesson"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </div>

                                {isLessonOpen && (
                                <div className="grid gap-4 sm:grid-cols-2">
                                  <Field
                                    label="Lesson title"
                                    htmlFor={lessonTitleId}
                                  >
                                    <input
                                      id={lessonTitleId}
                                      className={`${inputClass} ${
                                        lessonTitleError
                                          ? "border-red-500 focus:border-red-500 focus:ring-red-500/10"
                                          : ""
                                      }`}
                                      value={lesson.title}
                                      onChange={(event) =>
                                        onUpdateLesson(
                                          moduleIndex,
                                          lessonIndex,
                                          {
                                            title: event.target.value,
                                          },
                                        )
                                      }
                                      placeholder="Enter lesson title"
                                      maxLength={250}
                                      disabled={saving}
                                      aria-invalid={lessonTitleError}
                                    />
                                    {lessonTitleError && (
                                      <p className="mt-1.5 text-xs text-red-600">
                                        Lesson title must contain at least 3
                                        characters.
                                      </p>
                                    )}
                                  </Field>

                                  <Field
                                    label="Duration (minutes)"
                                    htmlFor={durationId}
                                    help="Enter the lesson duration in minutes. It is saved in seconds automatically."
                                  >
                                    <input
  id={durationId}
  className={inputClass}
  type="number"
  min="0"
  step="0.1"
  value={Number((lesson.duration_seconds / 60).toFixed(2))}
  onChange={(event) => {
    const minutes = Number(event.target.value);

    onUpdateLesson(moduleIndex, lessonIndex, {
      duration_seconds:
        Number.isFinite(minutes) && minutes >= 0
          ? Math.round(minutes * 60)
          : 0,
    });
  }}
  disabled={saving}
/>
                                  </Field>

                                  <div className="sm:col-span-2">
                                    <Field
                                      label="Lesson description"
                                      htmlFor={descriptionId}
                                    >
                                      <textarea
                                        id={descriptionId}
                                        className={inputClass}
                                        rows={2}
                                        value={lesson.description}
                                        onChange={(event) =>
                                          onUpdateLesson(
                                            moduleIndex,
                                            lessonIndex,
                                            {
                                              description:
                                                event.target.value,
                                            },
                                          )
                                        }
                                        placeholder="What will students learn in this lesson?"
                                        disabled={saving}
                                      />
                                    </Field>
                                  </div>

                                  {/* Video */}
                                  <div className="space-y-3 sm:col-span-2">
                                    <Field
                                      label="Lesson video"
                                      htmlFor={videoId}
                                      help="Paste an existing Bunny Stream video ID or select a video file to upload after saving this lesson."
                                    >
                                      <div className="relative">
                                        <Video
                                          size={16}
                                          className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                                        />
                                        <input
                                          id={videoId}
                                          className={`${inputClass} pl-9`}
                                          value={lesson.video_id}
                                          onChange={(event) =>
                                            onUpdateLesson(
                                              moduleIndex,
                                              lessonIndex,
                                              {
                                                video_id:
                                                  event.target.value,
                                              },
                                            )
                                          }
                                          placeholder="Bunny Stream video ID"
                                          disabled={saving}
                                        />
                                      </div>
                                    </Field>

                                    <div className="flex flex-wrap items-center gap-2">
                                      <label
                                        className={`inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-xs font-medium ${
                                          !saving && uploadingKey === null
                                            ? "cursor-pointer text-ink hover:bg-[#F5F0E6]/50"
                                            : "cursor-not-allowed opacity-50"
                                        }`}
                                      >
                                        <Upload size={14} />
                                        {uploadingKey === videoUploadKey
                                          ? "Uploading video..."
                                          : "Select video"}

                                        <input
                                          type="file"
                                          accept="video/*"
                                          className="sr-only"
                                          disabled={
                                            saving || uploadingKey !== null
                                          }
                                          onChange={(event) => {
                                            onUploadVideo(
                                              lesson.clientKey,
                                              event.target.files?.[0],
                                            );
                                            event.currentTarget.value = "";
                                          }}
                                        />
                                      </label>

                                      {!lesson.id && (
                                        <span className="text-xs text-ink-muted">
                                          The selected video will upload after
                                          this lesson is saved.
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Attachments */}
                                  <div className="space-y-3 rounded-md bg-[#F5F0E6]/30 p-3 sm:col-span-2">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                      <div>
                                        <p className="text-sm font-medium text-ink">
                                          Lesson attachments
                                        </p>
                                        <p className="mt-0.5 text-xs text-ink-muted">
                                          PDFs, documents, spreadsheets and
                                          other learning resources.
                                        </p>
                                      </div>

                                      <label
                                        className={`inline-flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-xs font-medium ${
                                          !saving && uploadingKey === null
                                            ? "cursor-pointer hover:bg-[#F5F0E6]/60"
                                            : "cursor-not-allowed opacity-50"
                                        }`}
                                      >
                                        <Upload size={14} />
                                        Add attachment

                                        <input
                                          type="file"
                                          accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip"
                                          className="sr-only"
                                          disabled={
                                            saving || uploadingKey !== null
                                          }
                                          onChange={(event) => {
                                            onUploadResource(
                                              lesson.clientKey,
                                              event.target.files?.[0],
                                            );
                                            event.currentTarget.value = "";
                                          }}
                                        />
                                      </label>
                                    </div>

                                    {/* Per-file upload queue */}
                                    {lessonUploads.length > 0 && (
                                      <div className="space-y-2">
                                        {lessonUploads.map((upload) => (
                                          <div
                                            key={upload.id}
                                            className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-md border border-[#800020]/15 bg-white px-3 py-2.5"
                                          >
                                            <div className="flex min-w-0 flex-1 items-start gap-2">
                                              {upload.kind === "video" ? (
                                                <Video
                                                  size={16}
                                                  className="mt-0.5 shrink-0 text-[#800020]"
                                                />
                                              ) : (
                                                <FileText
                                                  size={16}
                                                  className="mt-0.5 shrink-0 text-[#800020]"
                                                />
                                              )}

                                              <div className="min-w-0 flex-1">
                                                <p className="break-all text-xs font-medium text-ink">
                                                  {upload.fileName}
                                                </p>
                                                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                                                  <span className="text-xs text-ink-muted">
                                                    {formatFileSize(upload.fileSize)}
                                                  </span>
                                                  <QueueStatus status={upload.status} />
                                                  {(upload.status === "uploading" || upload.status === "paused" || upload.status === "finalizing") && (
                                                    <span className="text-xs text-ink-muted">
                                                      {Math.max(0, Math.min(100, upload.progress ?? 0)).toFixed(1)}%
                                                    </span>
                                                  )}
                                                </div>

                                                {(upload.status === "uploading" || upload.status === "paused" || upload.status === "finalizing") && (
                                                  <div className="mt-2 h-1.5 w-full overflow-hidden bg-[#F5F0E6]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(upload.progress ?? 0)}>
                                                    <div className="h-full bg-[#800020] transition-[width] duration-200" style={{ width: `${Math.max(0, Math.min(100, upload.progress ?? 0))}%` }} />
                                                  </div>
                                                )}

                                                {upload.status === "uploading" && (
                                                  <p className="mt-1 text-xs text-ink-muted">
                                                    {formatTransferRate(upload.speedBytesPerSecond ?? 0)} · {formatRemaining(upload.remainingSeconds)}
                                                  </p>
                                                )}

                                                {upload.error && (
                                                  <p className="mt-1 text-xs leading-5 text-red-600">
                                                    {upload.error}
                                                  </p>
                                                )}
                                              </div>
                                            </div>

                                            <div className="flex shrink-0 items-center gap-2">
                                              {upload.status === "uploading" && onPauseUpload && (
                                                <button type="button" onClick={() => onPauseUpload(upload.id)} disabled={saving} className="inline-flex items-center gap-1 text-xs font-medium text-ink hover:underline disabled:opacity-50" aria-label={`Pause ${upload.fileName}`}>
                                                  <Pause size={13} /> Pause
                                                </button>
                                              )}
                                              {upload.status === "paused" && onResumeUpload && (
                                                <button type="button" onClick={() => onResumeUpload(upload.id)} disabled={saving} className="inline-flex items-center gap-1 text-xs font-medium text-[#800020] hover:underline disabled:opacity-50" aria-label={`Resume ${upload.fileName}`}>
                                                  <Play size={13} /> Resume
                                                </button>
                                              )}
                                              {upload.status === "failed" &&
                                                onRetryUpload && (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      onRetryUpload(upload.id)
                                                    }
                                                    disabled={saving}
                                                    className="inline-flex items-center gap-1 text-xs font-medium text-[#800020] hover:underline disabled:opacity-50"
                                                  >
                                                    <RotateCcw size={13} />
                                                    Retry
                                                  </button>
                                                )}

                                              {!["uploading", "preparing", "finalizing", "completed"].some((status) => status === upload.status) &&
                                                onCancelUpload && (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      onCancelUpload(upload.id)
                                                    }
                                                    disabled={saving}
                                                    className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline disabled:opacity-50"
                                                  >
                                                    <X size={13} />
                                                    Remove
                                                  </button>
                                                )}
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    {/* Saved resources */}
                                    {resources.length > 0 ? (
                                      <ul className="space-y-2">
                                        {resources.map((resource) => (
                                          <li
                                            key={resource.id}
                                            className="flex min-w-0 items-center justify-between gap-3 rounded-md border border-line bg-surface px-3 py-2"
                                          >
                                            <div className="flex min-w-0 items-center gap-2">
                                              <FileText
                                                size={16}
                                                className="shrink-0 text-[#800020]"
                                              />

                                              <div className="min-w-0">
                                                <p className="truncate text-xs font-medium text-ink">
                                                  {resource.title ||
                                                    resource.filename}
                                                </p>
                                                <p className="text-xs text-ink-muted">
                                                  {formatFileSize(
                                                    resource.size_bytes,
                                                  )}
                                                </p>
                                              </div>
                                            </div>

                                            <button
                                              type="button"
                                              onClick={() =>
                                                onDeleteResource(resource)
                                              }
                                              disabled={
                                                saving ||
                                                uploadingKey !== null
                                              }
                                              className="shrink-0 text-xs font-medium text-red-700 hover:underline disabled:opacity-50"
                                            >
                                              Remove
                                            </button>
                                          </li>
                                        ))}
                                      </ul>
                                    ) : lesson.id &&
                                      lessonUploads.filter(
                                        (item) => item.kind === "resource",
                                      ).length === 0 ? (
                                      <p className="text-xs text-ink-muted">
                                        No attachments uploaded.
                                      </p>
                                    ) : null}

                                    <p className="text-xs leading-5 text-ink-muted">
                                      Student access to private attachments
                                      continues to follow your existing
                                      resource-access implementation.
                                    </p>
                                  </div>
                                </div>
                                )}
                              </article>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Add module bottom action */}
      {modules.length > 0 && (
        <button
          type="button"
          onClick={onAddModule}
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-[#800020]/40 bg-[#F5F0E6]/20 px-4 py-4 text-sm font-medium text-[#800020] hover:bg-[#F5F0E6]/50 disabled:opacity-50"
        >
          <Plus size={17} />
          Add another module
        </button>
      )}

      {/* Footer guidance */}
      <div className="flex items-start gap-2 border-t border-line pt-4">
        {failedCount > 0 ? (
          <AlertCircle
            size={15}
            className="mt-0.5 shrink-0 text-red-600"
          />
        ) : (
          <CheckCircle2
            size={15}
            className="mt-0.5 shrink-0 text-ink-muted"
          />
        )}

        <p className="text-xs leading-5 text-ink-muted">
          {failedCount > 0
            ? "Resolve failed uploads using Retry, then save the course again. Successfully uploaded files should not need to be uploaded again."
            : "You can select videos and attachments while building the course. They upload after the course and lesson records are created. Save your course to persist curriculum changes."}
        </p>
      </div>
    </div>
  );
}
