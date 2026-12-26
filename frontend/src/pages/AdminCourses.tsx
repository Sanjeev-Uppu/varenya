import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  RefreshCw,
  BookOpen,
  X,
  ListPlus,
} from "lucide-react";

import {
  api,
  errorMessage,
  formatPrice,
  type Course,
  type Page,
} from "../lib/api";

type AdminCourse = Course & {
  status: "draft" | "published" | string;
  enrollment_count?: number;
};

type CourseListNavigationState = {
  message?: string;
  courseId?: string;
  showAddCurriculum?: boolean;
};

const PAGE_SIZE = 20;

export default function AdminCourses() {
  const navigate = useNavigate();
  const location = useLocation();

  const [courses, setCourses] = useState<AdminCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const navigationState =
    (location.state as CourseListNavigationState | null) ?? null;

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const filteredCourses = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return courses;

    return courses.filter((course) =>
      course.title.toLowerCase().includes(query) ||
      course.slug.toLowerCase().includes(query) ||
      (course.category?.name ?? "").toLowerCase().includes(query)
    );
  }, [courses, search]);

  async function loadCourses() {
    setLoading(true);
    setError("");

    try {
      const response = await api.get<Page<AdminCourse>>("/admin/courses", {
        params: { page, page_size: PAGE_SIZE },
      });
      setCourses(response.data.items ?? []);
      setTotal(response.data.total ?? 0);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCourses();
  }, [page]);

  useEffect(() => {
    if (navigationState?.message) {
      setSuccess(navigationState.message);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [navigationState?.message]);

  async function changeStatus(course: AdminCourse) {
    setError("");
    setSuccess("");
    setActionLoadingId(course.id);

    const action = course.status === "published" ? "unpublish" : "publish";

    try {
      await api.post(`/admin/courses/${course.id}/${action}`);
      setSuccess(
        action === "publish"
          ? `"${course.title}" was published successfully.`
          : `"${course.title}" was moved to drafts.`
      );
      await loadCourses();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setActionLoadingId(null);
    }
  }

  async function deleteCourse(course: AdminCourse) {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${course.title}"? This will remove it from the active course catalogue.`
    );
    if (!confirmed) return;

    setError("");
    setSuccess("");
    setActionLoadingId(course.id);

    try {
      await api.delete(`/admin/courses/${course.id}`);
      setSuccess(`"${course.title}" was deleted successfully.`);
      if (courses.length === 1 && page > 1) {
        setPage((current) => current - 1);
      } else {
        await loadCourses();
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setActionLoadingId(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl">
      <header className="flex flex-col justify-between gap-4 border-b border-[#DED7CC] pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#800020]">
            Course management
          </p>
          <h1 className="mt-2 text-2xl font-semibold text-[#29231F]">
            Courses
          </h1>
          <p className="mt-1 text-sm text-[#625B54]">
            Manage course details, curriculum and publishing.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate("/admin/courses/new")}
          className="inline-flex items-center justify-center gap-2 bg-[#800020] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#69001A]"
        >
          <Plus size={16} />
          Create course
        </button>
      </header>

      {error && (
        <div role="alert" className="mt-5 flex items-start justify-between gap-3 border-l-2 border-red-700 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} aria-label="Dismiss error">
            <X size={16} />
          </button>
        </div>
      )}

      {success && (
        <div role="status" className="mt-5 flex items-start justify-between gap-3 border-l-2 border-green-700 bg-green-50 px-4 py-3 text-sm text-green-800">
          <span>{success}</span>
          <button type="button" onClick={() => setSuccess("")} aria-label="Dismiss success">
            <X size={16} />
          </button>
        </div>
      )}

      <section className="mt-6 flex flex-col gap-3 border-b border-[#DED7CC] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <label className="relative block w-full sm:max-w-sm">
          <span className="sr-only">Search courses</span>
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#756C64]" />
          <input
            className="w-full border border-[#CFC6BA] bg-white py-2.5 pl-9 pr-3 text-sm text-[#29231F] outline-none focus:border-[#800020]"
            placeholder="Search courses"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>

        <div className="flex items-center justify-between gap-4 text-xs text-[#756C64] sm:justify-end">
          <span>{total} courses</span>
          <span>{page} / {totalPages}</span>
          <button
            type="button"
            onClick={() => void loadCourses()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-2 py-2 text-sm text-[#51483F] hover:text-[#800020] disabled:opacity-50"
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>
      </section>

      <section className="mt-2">
        {loading ? (
          <div className="flex min-h-40 items-center justify-center gap-2 text-sm text-[#756C64]">
            <RefreshCw size={16} />
            Loading courses…
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="border-b border-[#DED7CC] py-14 text-center">
            <BookOpen size={22} className="mx-auto text-[#800020]" />
            <h2 className="mt-3 text-base font-semibold text-[#29231F]">
              {search ? "No matching courses" : "No courses yet"}
            </h2>
            <p className="mt-1 text-sm text-[#756C64]">
              {search ? "Try another search term." : "Create your first course to get started."}
            </p>
            {!search && (
              <button
                type="button"
                onClick={() => navigate("/admin/courses/new")}
                className="mt-4 inline-flex items-center gap-2 bg-[#800020] px-4 py-2 text-sm font-medium text-white"
              >
                <Plus size={15} />
                Create course
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-[#E8E1D6]">
            {filteredCourses.map((course) => {
              const busy = actionLoadingId === course.id;
              const published = course.status === "published";

              return (
                <article key={course.id} className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center">
                  <div className="h-16 w-24 shrink-0 bg-[#F5F0E6]">
                    {course.thumbnail_url ? (
                      <img
                        src={course.thumbnail_url}
                        alt={course.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[#800020]">
                        <BookOpen size={22} />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold text-[#29231F]">{course.title}</h2>
                      <span className={published
                        ? "bg-green-50 px-2 py-0.5 text-xs font-medium text-green-800"
                        : "bg-[#F5F0E6] px-2 py-0.5 text-xs font-medium text-[#800020]"
                      }>
                        {published ? "Published" : "Draft"}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm text-[#756C64]">/{course.slug}</p>
                    <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-[#756C64]">
                      <span>{course.category?.name ?? "Uncategorised"}</span>
                      <span className="capitalize">{course.level}</span>
                      <span>{course.module_count} modules</span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-[#800020]">
                      {formatPrice(course.discount_price ?? course.price, course.currency)}
                      {course.discount_price && (
                        <span className="ml-2 font-normal text-[#91887E] line-through">
                          {formatPrice(course.price, course.currency)}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:justify-end">
                    <button
                      type="button"
                      onClick={() => navigate(`/admin/courses/${course.id}/curriculum`)}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-1 py-2 text-sm font-medium text-[#800020] hover:underline disabled:opacity-50"
                    >
                      <ListPlus size={15} />
                      Add Curriculum
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/admin/courses/${course.id}/edit`)}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-1 py-2 text-sm text-[#51483F] hover:text-[#800020] disabled:opacity-50"
                    >
                      <Pencil size={15} />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void changeStatus(course)}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-1 py-2 text-sm text-[#51483F] hover:text-[#800020] disabled:opacity-50"
                    >
                      {published ? <EyeOff size={15} /> : <Eye size={15} />}
                      {published ? "Unpublish" : "Publish"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteCourse(course)}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-1 py-2 text-sm text-red-700 hover:underline disabled:opacity-50"
                    >
                      <Trash2 size={15} />
                      Delete
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {!loading && totalPages > 1 && (
        <nav aria-label="Course pagination" className="flex items-center justify-center gap-4 border-t border-[#DED7CC] py-5">
          <button
            type="button"
            className="px-2 py-2 text-sm text-[#51483F] hover:text-[#800020] disabled:opacity-40"
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            Previous
          </button>
          <span className="text-sm tabular-nums text-[#756C64]">{page} / {totalPages}</span>
          <button
            type="button"
            className="px-2 py-2 text-sm text-[#51483F] hover:text-[#800020] disabled:opacity-40"
            disabled={page >= totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            Next
          </button>
        </nav>
      )}
    </div>
  );
}
