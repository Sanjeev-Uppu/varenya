
import { useEffect, useMemo, useState } from "react";
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  BookOpen,
  X,
  RefreshCw,
  Lock,
  Unlock,
  ChevronUp,
  ChevronDown,
  Video,
  Upload,
  FileText,
} from "lucide-react";

import {
  api,
  errorMessage,
  formatPrice,
  type Course,
  type Category,
  type Page,
  type CourseDetail,
} from "../lib/api";

type AdminCourse = Course & {
  status: "draft" | "published" | string;
  enrollment_count?: number;
};

type LessonResource = {
  id: string;
  lesson_id: string;
  title: string;
  filename: string;
  content_type: string;
  size_bytes: number;
};

type CurriculumLesson = {
  id?: string;
  title: string;
  description: string;
  video_id: string;
  duration_seconds: number;
  is_preview: boolean;
};

type CurriculumModule = {
  id?: string;
  title: string;
  is_locked: boolean;
  lessons: CurriculumLesson[];
};

type AdminCourseDetail = Omit<CourseDetail, "modules"> & {
  modules?: CurriculumModule[];
  instructor?: {
    id?: string;
    name: string;
    bio: string;
  } | null;
};

type CourseForm = {
  title: string;
  slug: string;
  short_description: string;
  description: string;
  thumbnail_url: string;
  intro_video_id: string;
  category_id: string;
  instructor_id: string;
  level: string;
  price: string;
  discount_price: string;
  duration_minutes: string;
  learning_outcomes: string;
  requirements: string;
  target_audience: string;
  sort_order: string;
};

const emptyForm: CourseForm = {
  title: "",
  slug: "",
  short_description: "",
  description: "",
  thumbnail_url: "",
  intro_video_id: "",
  category_id: "",
  instructor_id: "",
  level: "beginner",
  price: "0",
  discount_price: "",
  duration_minutes: "0",
  learning_outcomes: "",
  requirements: "",
  target_audience: "",
  sort_order: "0",
};

const inputClass =
  "input w-full min-w-0";

const labelClass =
  "mb-1.5 block text-sm font-medium text-ink";

function toLines(value: string): string[] {
  return value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
}

function makePayload(form: CourseForm) {
  return {
    title: form.title.trim(),
    slug: form.slug.trim(),
    short_description: form.short_description.trim(),
    description: form.description,
    thumbnail_url: form.thumbnail_url.trim() || null,
    intro_video_id: form.intro_video_id.trim() || null,
    category_id: form.category_id || null,
    instructor_id: form.instructor_id.trim() || null,
    level: form.level,
    price: Number(form.price),
    discount_price:
      form.discount_price.trim() === ""
        ? null
        : Number(form.discount_price),
    duration_minutes: Number(form.duration_minutes),
    learning_outcomes: toLines(form.learning_outcomes),
    requirements: toLines(form.requirements),
    target_audience: toLines(form.target_audience),
    sort_order: Number(form.sort_order),
  };
}

function createForm(course: AdminCourseDetail): CourseForm {
  return {
    title: course.title ?? "",
    slug: course.slug ?? "",
    short_description: course.short_description ?? "",
    description: course.description ?? "",
    thumbnail_url: course.thumbnail_url ?? "",
    intro_video_id: course.intro_video_id ?? "",
    category_id: course.category?.id ?? "",
    instructor_id: course.instructor?.id ?? "",
    level: course.level ?? "beginner",
    price: String(course.price ?? "0"),
    discount_price: course.discount_price
      ? String(course.discount_price)
      : "",
    duration_minutes: String(course.duration_minutes ?? 0),
    learning_outcomes: (course.learning_outcomes ?? []).join("\n"),
    requirements: (course.requirements ?? []).join("\n"),
    target_audience: (course.target_audience ?? []).join("\n"),
    sort_order: "0",
  };
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className={labelClass}>{label}</label>
      {children}
    </div>
  );
}

export default function AdminCourses() {
  const [courses, setCourses] = useState<AdminCourse[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CourseForm>(emptyForm);
  const [modules, setModules] = useState<CurriculumModule[]>([]);
  const [deletedModuleIds, setDeletedModuleIds] = useState<string[]>([]);
  const [deletedLessonIds, setDeletedLessonIds] = useState<string[]>([]);
  const [lessonResources, setLessonResources] = useState<Record<string, LessonResource[]>>({});
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [pendingThumbnail, setPendingThumbnail] = useState<File | null>(null);
  const [thumbnailPreview, setThumbnailPreview] = useState<string>("");

  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const filteredCourses = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return courses;

    return courses.filter(
      (course) =>
        course.title.toLowerCase().includes(query) ||
        course.slug.toLowerCase().includes(query) ||
        course.category?.name.toLowerCase().includes(query),
    );
  }, [courses, search]);

  async function loadCourses() {
    setLoading(true);
    setError("");

    try {
      const [courseResponse, categoryResponse] = await Promise.all([
        api.get<Page<AdminCourse>>("/admin/courses", {
          params: {
            page,
            page_size: pageSize,
          },
        }),
        api.get<Category[]>("/categories"),
      ]);

      setCourses(courseResponse.data.items);
      setTotal(courseResponse.data.total);
      setCategories(categoryResponse.data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCourses();
  }, [page]);

  function openCreateModal() {
    setEditingId(null);
    setForm(emptyForm);
    setModules([]);
    setDeletedModuleIds([]);
    setDeletedLessonIds([]);
    setLessonResources({});
    setPendingThumbnail(null);
    setThumbnailPreview("");
    setError("");
    setSuccess("");
    setModalOpen(true);
  }

  async function openEditModal(courseId: string) {
    setError("");
    setSuccess("");

    try {
      const response = await api.get<AdminCourseDetail>(
        `/admin/courses/${courseId}`,
      );

      setEditingId(courseId);
      setPendingThumbnail(null);
      setThumbnailPreview("");
      setForm(createForm(response.data));
      setModules(
        (response.data.modules ?? []).map((module) => ({
          id: module.id,
          title: module.title ?? "",
          is_locked: module.is_locked ?? true,
          lessons: (module.lessons ?? []).map((lesson) => ({
            id: lesson.id,
            title: lesson.title ?? "",
            description: lesson.description ?? "",
            video_id: lesson.video_id ?? "",
            duration_seconds: Number(lesson.duration_seconds ?? 0),
            is_preview: Boolean(lesson.is_preview),
          })),
        })),
      );
      setDeletedModuleIds([]);
      setDeletedLessonIds([]);
      setLessonResources({});
      const resourceEntries = await Promise.all(
        (response.data.modules ?? []).flatMap((module) =>
          (module.lessons ?? []).filter((lesson) => Boolean(lesson.id)).map(async (lesson) => {
            try {
              const resourceResponse = await api.get<LessonResource[]>(
                `/admin/lessons/${lesson.id}/resources`,
              );
              return [lesson.id as string, resourceResponse.data] as const;
            } catch {
              return [lesson.id as string, [] as LessonResource[]] as const;
            }
          }),
        ),
      );
      setLessonResources(Object.fromEntries(resourceEntries));
      setModalOpen(true);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function updateField<K extends keyof CourseForm>(
    key: K,
    value: CourseForm[K],
  ) {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  }

  async function uploadThumbnail(file?: File) {
    if (!file) return;
    if (!file.type || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPG, PNG, or WEBP image.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Thumbnail must be 10 MB or smaller.");
      return;
    }

    // New courses do not have an ID yet. Keep the file and upload it as soon
    // as the course record is created in handleSubmit.
    if (!editingId) {
      setPendingThumbnail(file);
      setThumbnailPreview(URL.createObjectURL(file));
      setSuccess("Thumbnail selected. It will upload when you save the course.");
      setError("");
      return;
    }

    const data = new FormData();
    data.append("file", file);
    setUploadingKey("thumbnail");
    setError("");
    setSuccess("");
    try {
      const response = await api.post<{ thumbnail_url: string }>(
        `/admin/courses/${editingId}/thumbnail`, data,
      );
      if (!response.data?.thumbnail_url) {
        throw new Error("Upload completed but the server did not return a thumbnail URL.");
      }
      updateField("thumbnail_url", response.data.thumbnail_url);
      setThumbnailPreview(response.data.thumbnail_url);
      setSuccess("Course thumbnail uploaded and saved successfully.");
      await loadCourses();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploadingKey(null);
    }
  }

  async function uploadLessonVideo(lessonId: string | undefined, file?: File) {
    if (!file) return;
    if (!lessonId) {
      setError("Save the course and lesson first, then upload its video.");
      return;
    }
    const data = new FormData();
    data.append("file", file);
    const key = `video:${lessonId}`;
    setUploadingKey(key);
    setError("");
    try {
      const response = await api.post<{ video_id: string; has_video: boolean }>(
        `/admin/lessons/${lessonId}/video`, data,
      );
      setModules((previous) => previous.map((module) => ({
        ...module,
        lessons: module.lessons.map((lesson) =>
          lesson.id === lessonId ? { ...lesson, video_id: response.data.video_id } : lesson,
        ),
      })));
      setSuccess("Lesson video uploaded to Bunny Stream successfully.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploadingKey(null);
    }
  }

  async function uploadLessonResource(lessonId: string | undefined, file?: File) {
    if (!file) return;
    if (!lessonId) {
      setError("Save the course and lesson first, then attach lesson resources.");
      return;
    }
    const data = new FormData();
    data.append("file", file);
    data.append("title", file.name.replace(/\.[^.]+$/, ""));
    const key = `resource:${lessonId}`;
    setUploadingKey(key);
    setError("");
    try {
      const response = await api.post<LessonResource>(
        `/admin/lessons/${lessonId}/resources`, data,
      );
      setLessonResources((previous) => ({
        ...previous,
        [lessonId]: [...(previous[lessonId] ?? []), response.data],
      }));
      setSuccess("Lesson resource uploaded successfully.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploadingKey(null);
    }
  }

  async function deleteLessonResource(resource: LessonResource) {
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
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    const regularPrice = Number(form.price);
    const discountPrice =
      form.discount_price.trim() === ""
        ? null
        : Number(form.discount_price);

    if (!form.title.trim() || !form.slug.trim()) {
      setError("Course title and slug are required.");
      return;
    }

    if (!/^[a-z0-9-]+$/.test(form.slug.trim())) {
      setError("Slug can contain only lowercase letters, numbers and hyphens.");
      return;
    }

    if (!Number.isFinite(regularPrice) || regularPrice < 0) {
      setError("Enter a valid regular price.");
      return;
    }

    if (
      discountPrice !== null &&
      (!Number.isFinite(discountPrice) ||
        discountPrice < 0 ||
        discountPrice > regularPrice)
    ) {
      setError(
        "Discount price must be valid and cannot exceed the regular price.",
      );
      return;
    }

    if (
      !Number.isFinite(Number(form.duration_minutes)) ||
      Number(form.duration_minutes) < 0
    ) {
      setError("Enter a valid course duration.");
      return;
    }

    for (const [moduleIndex, module] of modules.entries()) {
      if (!module.title.trim()) {
        setError(`Enter a title for Module ${moduleIndex + 1}.`);
        return;
      }
      for (const [lessonIndex, lesson] of module.lessons.entries()) {
        if (!lesson.title.trim()) {
          setError(`Enter a title for Lesson ${lessonIndex + 1} in Module ${moduleIndex + 1}.`);
          return;
        }
        if (!Number.isFinite(Number(lesson.duration_seconds)) || lesson.duration_seconds < 0) {
          setError(`Enter a valid duration for Lesson ${lessonIndex + 1}.`);
          return;
        }
      }
    }

    setSaving(true);

    try {
      const payload = makePayload(form);

      let courseId = editingId;

      if (editingId) {
        await api.patch(`/admin/courses/${editingId}`, payload);
      } else {
        const created = await api.post<AdminCourse>("/admin/courses", payload);
        courseId = created.data.id;
      }

      if (!courseId) {
        throw new Error("The course was saved, but its ID was not returned.");
      }

      // Upload a thumbnail selected while creating the course, now that it has an ID.
      if (!editingId && pendingThumbnail) {
        const thumbnailData = new FormData();
        thumbnailData.append("file", pendingThumbnail);
        setUploadingKey("thumbnail");
        const thumbnailResponse = await api.post<{ thumbnail_url: string }>(
          `/admin/courses/${courseId}/thumbnail`, thumbnailData,
        );
        if (!thumbnailResponse.data?.thumbnail_url) {
          throw new Error("Course was created, but the thumbnail upload did not return a URL.");
        }
        await api.patch(`/admin/courses/${courseId}`, {
          thumbnail_url: thumbnailResponse.data.thumbnail_url,
        });
        setUploadingKey(null);
      }

      // Delete removed curriculum items first.
      for (const lessonId of deletedLessonIds) {
        await api.delete(`/admin/lessons/${lessonId}`);
      }

      for (const moduleId of deletedModuleIds) {
        await api.delete(`/admin/modules/${moduleId}`);
      }

      // Save modules and lessons in their displayed order.
      const savedModules = modules.map((module) => ({
        ...module,
        lessons: [...module.lessons],
      }));

      for (let moduleIndex = 0; moduleIndex < savedModules.length; moduleIndex += 1) {
        const module = savedModules[moduleIndex];
        let moduleId = module.id;

        if (moduleId) {
          await api.patch(`/admin/modules/${moduleId}`, {
            title: module.title.trim(),
            is_locked: module.is_locked,
          });
        } else {
          const createdModule = await api.post<{ id: string }>(
            `/admin/courses/${courseId}/modules`,
            {
              title: module.title.trim(),
              is_locked: module.is_locked,
            },
          );
          moduleId = createdModule.data.id;
          module.id = moduleId;
          setModules([...savedModules]);
        }

        for (let lessonIndex = 0; lessonIndex < module.lessons.length; lessonIndex += 1) {
          const lesson = module.lessons[lessonIndex];
          const lessonPayload = {
            title: lesson.title.trim(),
            description: lesson.description,
            video_id: lesson.video_id.trim() || null,
            duration_seconds: Number(lesson.duration_seconds) || 0,
            is_preview: lesson.is_preview,
          };

          if (lesson.id) {
            await api.patch(`/admin/lessons/${lesson.id}`, lessonPayload);
          } else {
            const createdLesson = await api.post<{ id: string }>(
              `/admin/modules/${moduleId}/lessons`,
              lessonPayload,
            );
            lesson.id = createdLesson.data.id;
            setModules([...savedModules]);
          }
        }

        const lessonIds = module.lessons
          .map((lesson) => lesson.id)
          .filter((id): id is string => Boolean(id));

        if (lessonIds.length > 0) {
          await api.put(`/admin/modules/${moduleId}/lessons/reorder`, {
            ids: lessonIds,
          });
        }
      }

      const moduleIds = savedModules
        .map((module) => module.id)
        .filter((id): id is string => Boolean(id));

      if (moduleIds.length > 0) {
        await api.put(`/admin/courses/${courseId}/modules/reorder`, {
          ids: moduleIds,
        });
      }

      setSuccess(editingId
        ? "Course and curriculum updated successfully."
        : "Course and curriculum created successfully.");

      setModalOpen(false);
      setEditingId(null);
      setForm(emptyForm);
      setModules([]);
      setDeletedModuleIds([]);
      setDeletedLessonIds([]);
      setLessonResources({});
      setPendingThumbnail(null);
      setThumbnailPreview("");

      await loadCourses();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploadingKey(null);
      setSaving(false);
    }
  }

  function addModule() {
    setModules((previous) => [
      ...previous,
      {
        title: `Module ${previous.length + 1}`,
        is_locked: true,
        lessons: [],
      },
    ]);
  }

  function updateModule(
    moduleIndex: number,
    patch: Partial<CurriculumModule>,
  ) {
    setModules((previous) =>
      previous.map((module, index) =>
        index === moduleIndex ? { ...module, ...patch } : module,
      ),
    );
  }

  function removeModule(moduleIndex: number) {
    const module = modules[moduleIndex];
    if (module.id) {
      setDeletedModuleIds((previous) => [...previous, module.id!]);
    }
    setModules((previous) =>
      previous.filter((_, index) => index !== moduleIndex),
    );
  }

  function moveModule(moduleIndex: number, direction: -1 | 1) {
    setModules((previous) => {
      const next = [...previous];
      const target = moduleIndex + direction;
      if (target < 0 || target >= next.length) return previous;
      [next[moduleIndex], next[target]] = [next[target], next[moduleIndex]];
      return next;
    });
  }

  function addLesson(moduleIndex: number) {
    setModules((previous) =>
      previous.map((module, index) =>
        index === moduleIndex
          ? {
              ...module,
              lessons: [
                ...module.lessons,
                {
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
  }

  function updateLesson(
    moduleIndex: number,
    lessonIndex: number,
    patch: Partial<CurriculumLesson>,
  ) {
    setModules((previous) =>
      previous.map((module, index) =>
        index === moduleIndex
          ? {
              ...module,
              lessons: module.lessons.map((lesson, itemIndex) =>
                itemIndex === lessonIndex
                  ? { ...lesson, ...patch }
                  : lesson,
              ),
            }
          : module,
      ),
    );
  }

  function removeLesson(moduleIndex: number, lessonIndex: number) {
    const lesson = modules[moduleIndex]?.lessons[lessonIndex];
    if (lesson?.id) {
      setDeletedLessonIds((previous) => [...previous, lesson.id!]);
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
  }

  function moveLesson(
    moduleIndex: number,
    lessonIndex: number,
    direction: -1 | 1,
  ) {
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
  }

  async function changeStatus(course: AdminCourse) {
    setError("");
    setSuccess("");

    const action =
      course.status === "published" ? "unpublish" : "publish";

    try {
      await api.post(`/admin/courses/${course.id}/${action}`);

      setSuccess(
        action === "publish"
          ? "Course published successfully."
          : "Course moved to draft.",
      );

      await loadCourses();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function deleteCourse(course: AdminCourse) {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${course.title}"? This will remove it from the active course catalogue.`,
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");

    try {
      await api.delete(`/admin/courses/${course.id}`);
      setSuccess("Course deleted successfully.");

      if (courses.length === 1 && page > 1) {
        setPage((previous) => previous - 1);
      } else {
        await loadCourses();
      }
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-line pb-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-semibold text-ink">
            Courses
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Create and manage your courses.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="btn-primary inline-flex items-center justify-center gap-2"
        >
          <Plus size={17} />
          Create Course
        </button>
      </header>

      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Dismiss error"
          >
            <X size={18} />
          </button>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-md border border-green-200 bg-green-50 p-4 text-sm text-green-700"
        >
          <span>{success}</span>
          <button
            type="button"
            onClick={() => setSuccess("")}
            aria-label="Dismiss message"
          >
            <X size={18} />
          </button>
        </div>
      )}

      <section className="rounded-md border border-line bg-surface p-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-md">
            <Search
              size={17}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              className={`${inputClass} pl-10`}
              placeholder="Search courses on this page..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search courses"
            />
          </div>

          <button
            type="button"
            onClick={() => void loadCourses()}
            disabled={loading}
            className="btn-outline inline-flex items-center justify-center gap-2"
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>

        <div className="mt-4 flex flex-wrap justify-between gap-2 border-t border-line pt-4 text-sm text-ink-muted">
          <span>{total} total courses</span>
          <span>
            Page {page} of {totalPages}
          </span>
        </div>
      </section>

      <section className="overflow-hidden rounded-md border border-line bg-surface">
        {loading ? (
          <div className="py-16 text-center text-sm text-ink-muted">
            Loading courses...
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="px-5 py-16 text-center">
            <BookOpen
              size={30}
              className="mx-auto text-ink-muted"
            />
            <h3 className="mt-3 font-semibold text-ink">
              {search ? "No matching courses" : "No courses yet"}
            </h3>
            <p className="mt-1 text-sm text-ink-muted">
              {search
                ? "Try another search term."
                : "Create your first course to get started."}
            </p>

            {!search && (
              <button
                type="button"
                onClick={openCreateModal}
                className="btn-primary mt-4"
              >
                Create Course
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-line">
            {filteredCourses.map((course) => (
              <article
                key={course.id}
                className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5"
              >
                <div className="h-20 w-full shrink-0 overflow-hidden rounded-md bg-[#F5F0E6] sm:w-32">
                  {course.thumbnail_url ? (
                    <img
                      src={course.thumbnail_url}
                      alt={course.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[#800020]">
                      <BookOpen size={26} />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-ink">
                      {course.title}
                    </h3>

                    <span
                      className={`rounded px-2 py-1 text-xs font-medium ${
                        course.status === "published"
                          ? "bg-green-50 text-green-700"
                          : "bg-[#F5F0E6] text-[#800020]"
                      }`}
                    >
                      {course.status === "published"
                        ? "Published"
                        : "Draft"}
                    </span>
                  </div>

                  <p className="mt-1 truncate text-sm text-ink-muted">
                    /{course.slug}
                  </p>

                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                    <span>
                      {course.category?.name ?? "Uncategorised"}
                    </span>
                    <span className="capitalize">{course.level}</span>
                    <span>{course.duration_minutes} minutes</span>
                    <span>{course.module_count} modules</span>
                  </div>

                  <p className="mt-2 text-sm font-semibold text-primary">
                    {formatPrice(
                      course.discount_price ?? course.price,
                      course.currency,
                    )}
                    {course.discount_price && (
                      <span className="ml-2 font-normal text-ink-muted line-through">
                        {formatPrice(course.price, course.currency)}
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <button
                    type="button"
                    onClick={() => void openEditModal(course.id)}
                    className="btn-outline inline-flex items-center gap-2"
                  >
                    <Pencil size={15} />
                    Edit
                  </button>

                  <button
                    type="button"
                    onClick={() => void changeStatus(course)}
                    className="btn-outline inline-flex items-center gap-2"
                  >
                    {course.status === "published" ? (
                      <>
                        <EyeOff size={15} />
                        Unpublish
                      </>
                    ) : (
                      <>
                        <Eye size={15} />
                        Publish
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void deleteCourse(course)}
                    className="inline-flex items-center gap-2 rounded-md border border-red-200 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
                  >
                    <Trash2 size={15} />
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {!loading && totalPages > 1 && (
        <nav
          aria-label="Course pagination"
          className="flex items-center justify-center gap-4"
        >
          <button
            type="button"
            className="btn-outline"
            disabled={page <= 1}
            onClick={() => setPage((previous) => previous - 1)}
          >
            Previous
          </button>

          <span className="text-sm text-ink-muted">
            {page} / {totalPages}
          </span>

          <button
            type="button"
            className="btn-outline"
            disabled={page >= totalPages}
            onClick={() => setPage((previous) => previous + 1)}
          >
            Next
          </button>
        </nav>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3 py-8 sm:p-6"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setModalOpen(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="course-form-title"
            className="my-auto w-full max-w-3xl rounded-lg border border-line bg-surface"
          >
            <div className="flex items-center justify-between border-b border-line p-5 sm:p-6">
              <div>
                <h2
                  id="course-form-title"
                  className="text-xl font-semibold text-ink"
                >
                  {editingId ? "Edit Course" : "Create New Course"}
                </h2>
                <p className="mt-1 text-sm text-ink-muted">
                  Enter the course information below.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setModalOpen(false)}
                disabled={saving}
                className="rounded-md p-2 text-ink-muted hover:bg-[#F5F0E6] hover:text-primary"
                aria-label="Close course form"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
                <div className="sm:col-span-2">
                  <Field label="Course title *">
                    <input
                      className={inputClass}
                      required
                      maxLength={250}
                      value={form.title}
                      onChange={(event) =>
                        updateField("title", event.target.value)
                      }
                      placeholder="Example: Complete Digital Marketing"
                    />
                  </Field>
                </div>

                <Field label="URL slug *">
                  <input
                    className={inputClass}
                    required
                    maxLength={200}
                    pattern="[a-z0-9-]+"
                    value={form.slug}
                    onChange={(event) =>
                      updateField(
                        "slug",
                        event.target.value
                          .toLowerCase()
                          .replace(/\s+/g, "-"),
                      )
                    }
                    placeholder="complete-digital-marketing"
                  />
                </Field>

                <Field label="Course level">
                  <select
                    className={inputClass}
                    value={form.level}
                    onChange={(event) =>
                      updateField("level", event.target.value)
                    }
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </Field>

                <div className="sm:col-span-2">
                  <Field label="Short description">
                    <textarea
                      className={inputClass}
                      rows={2}
                      maxLength={500}
                      value={form.short_description}
                      onChange={(event) =>
                        updateField("short_description", event.target.value)
                      }
                    />
                  </Field>
                </div>

                <div className="sm:col-span-2">
                  <Field label="Full description">
                    <textarea
                      className={inputClass}
                      rows={5}
                      value={form.description}
                      onChange={(event) =>
                        updateField("description", event.target.value)
                      }
                    />
                  </Field>
                </div>

                <Field label="Category">
                  <select
                    className={inputClass}
                    value={form.category_id}
                    onChange={(event) =>
                      updateField("category_id", event.target.value)
                    }
                  >
                    <option value="">No category</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="Instructor ID (optional)">
                  <input
                    className={inputClass}
                    value={form.instructor_id}
                    onChange={(event) =>
                      updateField("instructor_id", event.target.value)
                    }
                    placeholder="Instructor UUID"
                  />
                </Field>

                <div className="sm:col-span-2 space-y-2">
                  <Field label="Thumbnail image URL (or upload an image)">
                    <input
                      className={inputClass}
                      type="url"
                      value={form.thumbnail_url}
                      onChange={(event) => updateField("thumbnail_url", event.target.value)}
                      placeholder="https://example.com/course-image.jpg"
                    />
                  </Field>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-line px-3 py-2 text-sm font-medium text-ink hover:bg-[#F5F0E6]/60">
                      <Upload size={15} />
                      {uploadingKey === "thumbnail" ? "Uploading..." : "Upload thumbnail"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        disabled={uploadingKey !== null || saving}
                        onChange={(event) => {
                          void uploadThumbnail(event.target.files?.[0]);
                          event.currentTarget.value = "";
                        }}
                      />
                    </label>
                    {!editingId && <span className="text-xs text-ink-muted">Select now; it uploads when you save the new course.</span>}
                    {(thumbnailPreview || form.thumbnail_url) && <img src={thumbnailPreview || form.thumbnail_url} alt="Course thumbnail preview" className="h-14 w-24 rounded border border-line object-cover" />}
                    {pendingThumbnail && <span className="text-xs text-ink-muted">{pendingThumbnail.name} · ready to upload</span>}
                  </div>
                </div>

                <Field label="Intro video ID">
                  <input
                    className={inputClass}
                    value={form.intro_video_id}
                    onChange={(event) =>
                      updateField("intro_video_id", event.target.value)
                    }
                    placeholder="Bunny Stream video ID"
                  />
                </Field>

                <Field label="Duration (minutes)">
                  <input
                    className={inputClass}
                    type="number"
                    min="0"
                    value={form.duration_minutes}
                    onChange={(event) =>
                      updateField("duration_minutes", event.target.value)
                    }
                  />
                </Field>

                <Field label="Regular price (₹)">
                  <input
                    className={inputClass}
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={form.price}
                    onChange={(event) =>
                      updateField("price", event.target.value)
                    }
                  />
                </Field>

                <Field label="Discount price (₹)">
                  <input
                    className={inputClass}
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.discount_price}
                    onChange={(event) =>
                      updateField("discount_price", event.target.value)
                    }
                    placeholder="Leave empty for no discount"
                  />
                </Field>

                <Field label="Display order">
                  <input
                    className={inputClass}
                    type="number"
                    value={form.sort_order}
                    onChange={(event) =>
                      updateField("sort_order", event.target.value)
                    }
                  />
                </Field>

                <div className="sm:col-span-2">
                  <Field label="Learning outcomes (one per line)">
                    <textarea
                      className={inputClass}
                      rows={4}
                      value={form.learning_outcomes}
                      onChange={(event) =>
                        updateField("learning_outcomes", event.target.value)
                      }
                      placeholder={"Learn the fundamentals\nBuild practical projects"}
                    />
                  </Field>
                </div>

                <Field label="Requirements (one per line)">
                  <textarea
                    className={inputClass}
                    rows={4}
                    value={form.requirements}
                    onChange={(event) =>
                      updateField("requirements", event.target.value)
                    }
                    placeholder="Basic computer knowledge"
                  />
                </Field>

                <Field label="Target audience (one per line)">
                  <textarea
                    className={inputClass}
                    rows={4}
                    value={form.target_audience}
                    onChange={(event) =>
                      updateField("target_audience", event.target.value)
                    }
                    placeholder={"Students\nWorking professionals"}
                  />
                </Field>

                <div className="sm:col-span-2 border-t border-line pt-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="font-semibold text-ink">Course curriculum</h3>
                      <p className="mt-1 text-sm text-ink-muted">
                        Add modules and lessons. Locked modules are visible only to students who purchased the course.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addModule}
                      disabled={saving}
                      className="btn-outline inline-flex items-center justify-center gap-2"
                    >
                      <Plus size={16} />
                      Add Module
                    </button>
                  </div>

                  {modules.length === 0 ? (
                    <div className="mt-4 rounded-md border border-dashed border-line p-6 text-center text-sm text-ink-muted">
                      No modules added yet.
                    </div>
                  ) : (
                    <div className="mt-4 space-y-4">
                      {modules.map((module, moduleIndex) => (
                        <section
                          key={module.id ?? `module-${moduleIndex}`}
                          className="rounded-md border border-line bg-surface p-4"
                        >
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                            <div className="flex-1">
                              <label className={labelClass}>
                                Module {moduleIndex + 1} title
                              </label>
                              <input
                                className={inputClass}
                                value={module.title}
                                maxLength={250}
                                onChange={(event) =>
                                  updateModule(moduleIndex, { title: event.target.value })
                                }
                                placeholder="Enter module title"
                              />
                            </div>

                            <div className="flex flex-wrap items-center gap-2 sm:pt-7">
                              <button
                                type="button"
                                onClick={() =>
                                  updateModule(moduleIndex, {
                                    is_locked: !module.is_locked,
                                  })
                                }
                                disabled={saving}
                                className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium ${
                                  module.is_locked
                                    ? "border-amber-200 bg-amber-50 text-amber-800"
                                    : "border-green-200 bg-green-50 text-green-700"
                                }`}
                              >
                                {module.is_locked ? <Lock size={15} /> : <Unlock size={15} />}
                                {module.is_locked ? "Locked" : "Unlocked"}
                              </button>
                              <button
                                type="button"
                                onClick={() => moveModule(moduleIndex, -1)}
                                disabled={saving || moduleIndex === 0}
                                className="btn-outline p-2"
                                aria-label="Move module up"
                              >
                                <ChevronUp size={16} />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveModule(moduleIndex, 1)}
                                disabled={saving || moduleIndex === modules.length - 1}
                                className="btn-outline p-2"
                                aria-label="Move module down"
                              >
                                <ChevronDown size={16} />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeModule(moduleIndex)}
                                disabled={saving}
                                className="inline-flex items-center gap-1 rounded-md border border-red-200 px-3 py-2 text-sm text-red-700 hover:bg-red-50"
                              >
                                <Trash2 size={14} />
                                Remove
                              </button>
                            </div>
                          </div>

                          <div className="mt-4 border-t border-line pt-4">
                            <div className="mb-3 flex items-center justify-between gap-3">
                              <h4 className="text-sm font-semibold text-ink">
                                Lessons ({module.lessons.length})
                              </h4>
                              <button
                                type="button"
                                onClick={() => addLesson(moduleIndex)}
                                disabled={saving}
                                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                              >
                                <Plus size={15} />
                                Add Lesson
                              </button>
                            </div>

                            {module.lessons.length === 0 ? (
                              <p className="rounded-md bg-[#F5F0E6]/60 p-3 text-sm text-ink-muted">
                                No lessons in this module yet.
                              </p>
                            ) : (
                              <div className="space-y-3">
                                {module.lessons.map((lesson, lessonIndex) => (
                                  <div
                                    key={lesson.id ?? `lesson-${moduleIndex}-${lessonIndex}`}
                                    className="rounded-md border border-line p-3"
                                  >
                                    <div className="mb-3 flex items-center justify-between gap-2">
                                      <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                                        Lesson {lessonIndex + 1}
                                      </span>
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => moveLesson(moduleIndex, lessonIndex, -1)}
                                          disabled={saving || lessonIndex === 0}
                                          className="rounded border border-line p-1.5 text-ink-muted disabled:opacity-40"
                                          aria-label="Move lesson up"
                                        >
                                          <ChevronUp size={14} />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => moveLesson(moduleIndex, lessonIndex, 1)}
                                          disabled={saving || lessonIndex === module.lessons.length - 1}
                                          className="rounded border border-line p-1.5 text-ink-muted disabled:opacity-40"
                                          aria-label="Move lesson down"
                                        >
                                          <ChevronDown size={14} />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => removeLesson(moduleIndex, lessonIndex)}
                                          disabled={saving}
                                          className="rounded border border-red-200 p-1.5 text-red-700"
                                          aria-label="Remove lesson"
                                        >
                                          <Trash2 size={14} />
                                        </button>
                                      </div>
                                    </div>

                                    <div className="grid gap-3 sm:grid-cols-2">
                                      <Field label="Lesson title">
                                        <input
                                          className={inputClass}
                                          value={lesson.title}
                                          maxLength={250}
                                          onChange={(event) =>
                                            updateLesson(moduleIndex, lessonIndex, {
                                              title: event.target.value,
                                            })
                                          }
                                          placeholder="Enter lesson title"
                                        />
                                      </Field>

                                      <Field label="Duration (seconds)">
                                        <input
                                          className={inputClass}
                                          type="number"
                                          min="0"
                                          value={lesson.duration_seconds}
                                          onChange={(event) =>
                                            updateLesson(moduleIndex, lessonIndex, {
                                              duration_seconds: Math.max(0, Number(event.target.value) || 0),
                                            })
                                          }
                                        />
                                      </Field>

                                      <div className="sm:col-span-2">
                                        <Field label="Lesson description">
                                          <textarea
                                            className={inputClass}
                                            rows={2}
                                            value={lesson.description}
                                            onChange={(event) =>
                                              updateLesson(moduleIndex, lessonIndex, {
                                                description: event.target.value,
                                              })
                                            }
                                            placeholder="What will students learn in this lesson?"
                                          />
                                        </Field>
                                      </div>

                                      <div className="sm:col-span-2 space-y-2">
                                        <Field label="Bunny Stream video ID (or upload a video)">
                                          <div className="relative">
                                            <Video size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                                            <input
                                              className={`${inputClass} pl-9`}
                                              value={lesson.video_id}
                                              onChange={(event) => updateLesson(moduleIndex, lessonIndex, { video_id: event.target.value })}
                                              placeholder="Paste Bunny Stream video GUID"
                                            />
                                          </div>
                                        </Field>
                                        <div className="flex flex-wrap items-center gap-2">
                                          <label className={`inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm ${lesson.id ? "cursor-pointer hover:bg-[#F5F0E6]/60" : "cursor-not-allowed opacity-50"}`}>
                                            <Upload size={15} />
                                            {uploadingKey === `video:${lesson.id}` ? "Uploading video..." : "Upload video to Bunny"}
                                            <input type="file" accept="video/*" className="sr-only" disabled={!lesson.id || uploadingKey !== null} onChange={(event) => { void uploadLessonVideo(lesson.id, event.target.files?.[0]); event.currentTarget.value = ""; }} />
                                          </label>
                                          {!lesson.id && <span className="text-xs text-ink-muted">Save this lesson before uploading.</span>}
                                        </div>
                                      </div>

                                      <div className="sm:col-span-2 space-y-2 rounded-md bg-[#F5F0E6]/40 p-3">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <span className="text-sm font-medium text-ink">Lesson attachments</span>
                                          <label className={`inline-flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm ${lesson.id ? "cursor-pointer hover:bg-[#F5F0E6]/60" : "cursor-not-allowed opacity-50"}`}>
                                            <Upload size={15} />
                                            {uploadingKey === `resource:${lesson.id}` ? "Uploading..." : "Add PDF / file"}
                                            <input type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip" className="sr-only" disabled={!lesson.id || uploadingKey !== null} onChange={(event) => { void uploadLessonResource(lesson.id, event.target.files?.[0]); event.currentTarget.value = ""; }} />
                                          </label>
                                        </div>
                                        {!lesson.id && <p className="text-xs text-ink-muted">Save this lesson before attaching files.</p>}
                                        {(lessonResources[lesson.id ?? ""] ?? []).length > 0 ? (
                                          <ul className="space-y-2">
                                            {(lessonResources[lesson.id ?? ""] ?? []).map((resource) => (
                                              <li key={resource.id} className="flex items-center justify-between gap-3 rounded border border-line bg-surface px-3 py-2 text-sm">
                                                <span className="flex min-w-0 items-center gap-2 text-ink"><FileText size={15} className="shrink-0 text-ink-muted" /><span className="truncate">{resource.title || resource.filename}</span><span className="shrink-0 text-xs text-ink-muted">{(resource.size_bytes / 1024 / 1024).toFixed(2)} MB</span></span>
                                                <button type="button" onClick={() => void deleteLessonResource(resource)} disabled={uploadingKey !== null} className="shrink-0 text-xs font-medium text-red-700 hover:underline">Remove</button>
                                              </li>
                                            ))}
                                          </ul>
                                        ) : lesson.id ? <p className="text-xs text-ink-muted">No attachments uploaded.</p> : null}
                                        <p className="text-xs text-ink-muted">Private attachments are stored securely; student download access is handled separately.</p>
                                      </div>

                                      <label className="flex items-center gap-2 text-sm text-ink-muted sm:col-span-2">
                                        <input
                                          type="checkbox"
                                          checked={lesson.is_preview}
                                          onChange={(event) =>
                                            updateLesson(moduleIndex, lessonIndex, {
                                              is_preview: event.target.checked,
                                            })
                                          }
                                          className="h-4 w-4 rounded border-line text-primary focus:ring-primary"
                                        />
                                        Mark as preview lesson (legacy field; module lock controls student access)
                                      </label>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </section>
                      ))}
                    </div>
                  )}

                  <p className="mt-3 text-xs text-ink-muted">
                    Uploads are available after the course and lesson have been saved. You can still paste existing image URLs and Bunny Stream video IDs.
                  </p>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-line p-5 sm:flex-row sm:justify-end sm:p-6">
                <button
                  type="button"
                  className="btn-outline"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary inline-flex items-center justify-center gap-2"
                >
                  {saving && <RefreshCw size={16} />}
                  {saving
                    ? "Saving..."
                    : editingId
                      ? "Save Changes"
                      : "Create Course"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
