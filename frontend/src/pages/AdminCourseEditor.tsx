import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Save,
} from "lucide-react";

import {
  api,
  errorMessage,
  type Category,
  type Course,
  type CourseDetail,
} from "../lib/api";

import CourseOverviewStep, {
  type CourseOverviewForm,
} from "../components/admin/CourseOverviewStep";

import CoursePricingStep, {
  type CoursePricingForm,
} from "../components/admin/CoursePricingStep";

type CourseForm = CourseOverviewForm &
  CoursePricingForm & {
    learning_outcomes: string;
    requirements: string;
    target_audience: string;
    instructor_id: string;
  };

type EditableCourse = Omit<CourseDetail, "modules"> & {
  instructor?: { id?: string } | null;
};

const initialForm: CourseForm = {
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
  sort_order: "0",
  learning_outcomes: "",
  requirements: "",
  target_audience: "",
};

const steps = ["Overview", "Pricing", "Review"] as const;

function lines(value: string) {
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

    // Preserve the existing backend contract.
    duration_minutes: Number(form.duration_minutes) || 0,

    learning_outcomes: lines(form.learning_outcomes),
    requirements: lines(form.requirements),
    target_audience: lines(form.target_audience),
    sort_order: Number(form.sort_order) || 0,
  };
}

function validateOverview(form: CourseForm) {
  const title = form.title.trim();
  const slug = form.slug.trim();

  if (!title) {
    return "Course title is required.";
  }

  if (title.length < 3) {
    return "Course title must contain at least 3 characters.";
  }

  if (title.length > 250) {
    return "Course title cannot exceed 250 characters.";
  }

  if (!slug) {
    return "Course URL is required.";
  }

  if (slug.length > 200) {
    return "Course URL cannot exceed 200 characters.";
  }

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return "Use lowercase letters, numbers and single hyphens in the course URL.";
  }

  return null;
}

function validatePricing(form: CourseForm) {
  const price = Number(form.price);

  if (
    !form.price.trim() ||
    !Number.isFinite(price) ||
    price < 0
  ) {
    return "Enter a valid regular course price.";
  }

  if (form.discount_price.trim()) {
    const discount = Number(form.discount_price);

    if (!Number.isFinite(discount) || discount < 0) {
      return "Enter a valid discount price.";
    }

    if (discount > price) {
      return "Discount price cannot exceed the regular price.";
    }
  }

  return null;
}

function formatPrice(value: string) {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return "₹0";
  }

  return `₹${amount.toLocaleString("en-IN")}`;
}

export default function AdminCourseEditor() {
  const navigate = useNavigate();
  const { courseId } = useParams<{ courseId: string }>();

  const editing = Boolean(courseId);

  // Keep refs declared before effects that use them.
  const savedCourseIdRef = useRef<string | undefined>(courseId);
  const submitLock = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);

  const [form, setForm] = useState<CourseForm>(initialForm);
  const [categories, setCategories] = useState<Category[]>([]);
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailPreview, setThumbnailPreview] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    savedCourseIdRef.current = courseId;
  }, [courseId]);

  // Generate and clean up a local thumbnail preview.
  useEffect(() => {
    if (!thumbnailFile) {
      setThumbnailPreview("");
      return;
    }

    const previewUrl = URL.createObjectURL(thumbnailFile);
    setThumbnailPreview(previewUrl);

    return () => {
      URL.revokeObjectURL(previewUrl);
    };
  }, [thumbnailFile]);

  // Load categories and existing course information.
  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const [categoryResponse, courseResponse] = await Promise.all([
          api.get<Category[]>("/categories"),
          courseId
            ? api.get<EditableCourse>(`/admin/courses/${courseId}`)
            : Promise.resolve(null),
        ]);

        if (!active) return;

        setCategories(categoryResponse.data ?? []);

        if (courseResponse) {
          const course = courseResponse.data;

          setForm({
            title: course.title ?? "",
            slug: course.slug ?? "",
            short_description: course.short_description ?? "",
            description: course.description ?? "",
            thumbnail_url: course.thumbnail_url ?? "",
            intro_video_id: course.intro_video_id ?? "",
            category_id: course.category?.id ?? "",
            instructor_id: course.instructor?.id ?? "",
            level: course.level ?? "beginner",
            price: String(course.price ?? 0),
            discount_price:
              course.discount_price === null ||
              course.discount_price === undefined
                ? ""
                : String(course.discount_price),
            duration_minutes: String(course.duration_minutes ?? 0),
            sort_order: "0",
            learning_outcomes: (
              course.learning_outcomes ?? []
            ).join("\n"),
            requirements: (
              course.requirements ?? []
            ).join("\n"),
            target_audience: (
              course.target_audience ?? []
            ).join("\n"),
          });

          savedCourseIdRef.current = course.id;
        }
      } catch (err) {
        if (active) {
          setError(errorMessage(err));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [courseId]);

  function updateField<K extends keyof CourseForm>(
    field: K,
    value: CourseForm[K],
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function showError(message: string) {
    setError(message);

    window.requestAnimationFrame(() => {
      errorRef.current?.focus();
      errorRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    });
  }

  function validateCurrentStep() {
    if (step === 0) {
      return validateOverview(form);
    }

    if (step === 1) {
      return validatePricing(form);
    }

    return null;
  }

  function continueStep() {
    if (saving) return;

    const validation = validateCurrentStep();

    if (validation) {
      showError(validation);
      return;
    }

    setError("");
    setStep((current) =>
      Math.min(current + 1, steps.length - 1),
    );

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  function goToStep(nextStep: number) {
    if (saving || nextStep < 0 || nextStep >= steps.length) {
      return;
    }

    // Allow moving backwards freely.
    if (nextStep < step) {
      setError("");
      setStep(nextStep);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    // Validate every step before allowing forward navigation.
    for (let index = step; index < nextStep; index += 1) {
      const validation =
        index === 0
          ? validateOverview(form)
          : index === 1
            ? validatePricing(form)
            : null;

      if (validation) {
        setStep(index);
        showError(validation);
        return;
      }
    }

    setError("");
    setStep(nextStep);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveCourse(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (submitLock.current || saving) return;

    const overviewError = validateOverview(form);

    if (overviewError) {
      setStep(0);
      showError(overviewError);
      return;
    }

    const pricingError = validatePricing(form);

    if (pricingError) {
      setStep(1);
      showError(pricingError);
      return;
    }

    // Saving is permitted only after explicit confirmation on Review.
    if (step !== 2) {
      setStep(2);
      showError("Review your course details and confirm to continue.");
      return;
    }

    submitLock.current = true;
    setSaving(true);
    setError("");

    try {
      const payload = makePayload(form);

      let savedCourseId = savedCourseIdRef.current;

      // Create or update the course using the existing API.
      if (savedCourseId) {
        await api.patch(
          `/admin/courses/${savedCourseId}`,
          payload,
        );
      } else {
        const response = await api.post<Course>(
          "/admin/courses",
          payload,
        );

        savedCourseId = response.data.id;
        savedCourseIdRef.current = savedCourseId;
      }

      if (!savedCourseId) {
        throw new Error(
          "The course was saved, but the server did not return its ID.",
        );
      }

      // Preserve the existing Supabase-backed thumbnail upload workflow.
      if (thumbnailFile) {
        const thumbnailData = new FormData();
        thumbnailData.append("file", thumbnailFile);

        const thumbnailResponse = await api.post<{
          thumbnail_url: string;
        }>(
          `/admin/courses/${savedCourseId}/thumbnail`,
          thumbnailData,
        );

        updateField(
          "thumbnail_url",
          thumbnailResponse.data.thumbnail_url,
        );

        setThumbnailFile(null);
      }

      navigate("/admin/courses", {
        replace: true,
        state: {
          message: editing
            ? "Course details saved."
            : "Course created. Add its curriculum when you're ready.",
          courseId: savedCourseId,
          showAddCurriculum: true,
        },
      });
    } catch (err) {
      // Remain on Review so the user can retry without losing form data.
      showError(errorMessage(err));
    } finally {
      setSaving(false);
      submitLock.current = false;
    }
  }

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-12 text-sm text-[#625B54] sm:px-6">
        Loading course details…
      </div>
    );
  }

  const selectedCategory = categories.find(
    (category) => category.id === form.category_id,
  );

  const displayedThumbnail =
    thumbnailPreview || form.thumbnail_url;

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-10 sm:px-6">
      {/* Page navigation */}
      <div className="mb-6">
        <button
          type="button"
          onClick={() => navigate("/admin/courses")}
          disabled={saving}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#625B54] transition-colors hover:text-[#800020] disabled:opacity-50"
        >
          <ArrowLeft size={16} />
          Back to courses
        </button>
      </div>

      {/* Page heading */}
      <header className="border-b border-[#DED7CC] pb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#800020]">
          Course management
        </p>

        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#292724] sm:text-3xl">
          {editing ? "Edit course details" : "Create course"}
        </h1>

        <p className="mt-2 max-w-3xl text-sm leading-6 text-[#625B54]">
          Add the course information and pricing, review the
          details, then confirm to save. Curriculum and lesson
          media are managed separately after saving.
        </p>
      </header>

      {/* Persistent validation message */}
      {error && (
        <div
          ref={errorRef}
          role="alert"
          aria-live="assertive"
          tabIndex={-1}
          className="mt-5 flex items-start gap-3 border border-[#E7C9C5] border-l-4 border-l-[#A12B2B] bg-[#FBF1EF] px-4 py-3.5 text-sm text-[#8B2525] outline-none"
        >
          <AlertCircle
            size={18}
            className="mt-0.5 shrink-0"
          />

          <div className="min-w-0">
            <p className="font-semibold">
              Please review the following
            </p>
            <p className="mt-1 leading-5">{error}</p>
          </div>
        </div>
      )}

      {/* Step navigation */}
      <nav
        aria-label="Course setup"
        className="mt-6 overflow-x-auto border-b border-[#DED7CC]"
      >
        <div className="flex min-w-max">
          {steps.map((label, index) => {
            const isCurrent = index === step;
            const isComplete = index < step;

            return (
              <button
                key={label}
                type="button"
                onClick={() => goToStep(index)}
                disabled={saving}
                aria-current={
                  isCurrent ? "step" : undefined
                }
                className={[
                  "mr-7 inline-flex items-center gap-2 border-b-2 px-1 py-3 text-sm transition-colors disabled:cursor-not-allowed",
                  isCurrent
                    ? "border-[#800020] font-semibold text-[#800020]"
                    : isComplete
                      ? "border-transparent text-[#28734A] hover:text-[#205C3B]"
                      : "border-transparent text-[#756C64] hover:text-[#29231F]",
                ].join(" ")}
              >
                {isComplete ? (
                  <CheckCircle2 size={16} />
                ) : (
                  <span className="tabular-nums">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                )}

                {label}
              </button>
            );
          })}
        </div>
      </nav>

      <form onSubmit={saveCourse} noValidate>
        {/* Step content */}
        <section className="min-h-[360px] py-6">
          {step === 0 && (
            <CourseOverviewStep
              form={form}
              categories={categories}
              onChange={(field, value) =>
                updateField(field, value)
              }
              disabled={saving}
              onThumbnailFileChange={setThumbnailFile}
            />
          )}

          {step === 1 && (
            <CoursePricingStep
              form={form}
              onChange={(field, value) =>
                updateField(field, value)
              }
              disabled={saving}
            />
          )}

          {/* Review step */}
          {step === 2 && (
            <div className="w-full max-w-3xl">
              <div className="flex items-start gap-3 border-b border-[#DED7CC] pb-5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center bg-[#F5F0E6] text-[#800020]">
                  <CheckCircle2 size={19} />
                </div>

                <div>
                  <h2 className="text-lg font-semibold text-[#292724]">
                    Review course details
                  </h2>

                  <p className="mt-1 text-sm leading-6 text-[#625B54]">
                    Check your information before saving.
                    Nothing will be submitted until you select
                    Confirm and Continue.
                  </p>
                </div>
              </div>

              {/* Thumbnail preview */}
              {displayedThumbnail && (
                <div className="mt-6">
                  <p className="mb-2 text-sm font-medium text-[#29231F]">
                    Course thumbnail
                  </p>

                  <div className="overflow-hidden border border-[#DED7CC] bg-[#F5F0E6]">
                    <img
                      src={displayedThumbnail}
                      alt={`${form.title || "Course"} thumbnail`}
                      className="max-h-64 w-full object-cover"
                      onError={(event) => {
                        event.currentTarget.style.display = "none";
                      }}
                    />
                  </div>

                  {thumbnailFile && (
                    <p className="mt-2 text-xs text-[#625B54]">
                      New thumbnail selected: {thumbnailFile.name}
                    </p>
                  )}
                </div>
              )}

              {/* Course information */}
              <div className="mt-6 border-y border-[#DED7CC]">
                <ReviewRow
                  label="Course title"
                  value={form.title || "—"}
                />

                <ReviewRow
                  label="Course URL"
                  value={form.slug || "—"}
                  breakAll
                />

                <ReviewRow
                  label="Category"
                  value={selectedCategory?.name ?? "—"}
                />

                <ReviewRow
                  label="Course level"
                  value={
                    form.level
                      ? form.level.charAt(0).toUpperCase() +
                        form.level.slice(1)
                      : "—"
                  }
                />

                <ReviewRow
                  label="Regular price"
                  value={formatPrice(form.price)}
                />

                <ReviewRow
                  label="Discount price"
                  value={
                    form.discount_price.trim()
                      ? formatPrice(form.discount_price)
                      : "Not set"
                  }
                />

                <ReviewRow
                  label="Thumbnail"
                  value={
                    thumbnailFile || form.thumbnail_url
                      ? "Added"
                      : "Not added"
                  }
                />

                <ReviewRow
                  label="Intro video"
                  value={
                    form.intro_video_id.trim()
                      ? "Added"
                      : "Not added"
                  }
                />
              </div>

              {form.short_description.trim() && (
                <div className="mt-6">
                  <h3 className="text-sm font-semibold text-[#29231F]">
                    Short description
                  </h3>

                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#625B54]">
                    {form.short_description}
                  </p>
                </div>
              )}

              <div className="mt-6 border-l-2 border-[#800020] bg-[#F5F0E6] px-4 py-4">
                <p className="text-sm font-medium text-[#29231F]">
                  Ready to save?
                </p>

                <p className="mt-1 text-sm leading-6 text-[#625B54]">
                  Confirming will save the course details and
                  upload the selected thumbnail. You can manage
                  modules, lessons, videos and attachments in
                  the curriculum editor afterwards.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Form actions */}
        <footer className="flex flex-col-reverse gap-3 border-t border-[#DED7CC] py-5 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => navigate("/admin/courses")}
            disabled={saving}
            className="px-1 py-2 text-left text-sm font-medium text-[#625B54] transition-colors hover:text-[#800020] disabled:opacity-50"
          >
            Cancel
          </button>

          <div className="flex flex-wrap items-center justify-end gap-3">
            {step > 0 && (
              <button
                type="button"
                onClick={() => goToStep(step - 1)}
                disabled={saving}
                className="inline-flex items-center justify-center border border-[#D8D2C9] bg-white px-5 py-2.5 text-sm font-medium text-[#29231F] transition-colors hover:bg-[#F5F0E6] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Back
              </button>
            )}

            {step < 2 ? (
              <button
                type="button"
                onClick={continueStep}
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 bg-[#800020] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#69001A] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Continue
                <ArrowRight size={16} />
              </button>
            ) : (
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 bg-[#800020] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#69001A] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save size={16} />
                {saving
                  ? "Saving course…"
                  : "Confirm and Continue"}
              </button>
            )}
          </div>
        </footer>
      </form>
    </main>
  );
}

function ReviewRow({
  label,
  value,
  breakAll = false,
}: {
  label: string;
  value: string;
  breakAll?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-1 border-b border-[#EEEAE4] py-3.5 last:border-b-0 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-5">
      <dt className="text-sm text-[#625B54]">
        {label}
      </dt>

      <dd
        className={[
          "min-w-0 text-sm font-medium text-[#292724]",
          breakAll ? "break-all" : "break-words",
        ].join(" ")}
      >
        {value}
      </dd>
    </div>
  );
}
