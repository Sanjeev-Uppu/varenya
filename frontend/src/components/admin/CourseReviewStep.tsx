
import {
  BookOpen,
  IndianRupee,
  Layers3,
  Video,
  Lock,
  Unlock,
  CheckCircle2,
  Image as ImageIcon,
  FileText,
  GraduationCap,
  Info,
} from "lucide-react";

export type CourseReviewForm = {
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

export type ReviewLesson = {
  id?: string;
  clientKey?: string;
  title: string;
  description: string;
  video_id: string;
  duration_seconds: number;
  is_preview: boolean;
};

export type ReviewModule = {
  id?: string;
  clientKey?: string;
  title: string;
  is_locked: boolean;
  lessons: ReviewLesson[];
};

type Category = {
  id: string;
  name: string;
};

type CourseReviewStepProps = {
  form: CourseReviewForm;
  categories: Category[];
  modules: ReviewModule[];
  thumbnailPreview?: string;
  isEditing?: boolean;
  onEditStep?: (step: 1 | 2 | 3) => void;
};

function formatRupees(value: number) {
  if (!Number.isFinite(value)) return "Not set";

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDuration(minutes: number) {
  const safeMinutes = Number.isFinite(minutes)
    ? Math.max(0, Math.floor(minutes))
    : 0;

  const hours = Math.floor(safeMinutes / 60);
  const remainingMinutes = safeMinutes % 60;

  const parts: string[] = [];

  if (hours > 0) {
    parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`);
  }

  if (remainingMinutes > 0 || parts.length === 0) {
    parts.push(
      `${remainingMinutes} ${
        remainingMinutes === 1 ? "minute" : "minutes"
      }`,
    );
  }

  return parts.join(" ");
}

function formatLessonDuration(seconds: number) {
  const safeSeconds = Number.isFinite(seconds)
    ? Math.max(0, Math.floor(seconds))
    : 0;

  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;

  if (minutes === 0) {
    return `${remainingSeconds} sec`;
  }

  return remainingSeconds > 0
    ? `${minutes} min ${remainingSeconds} sec`
    : `${minutes} min`;
}

function toLines(value: string) {
  return value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
}

function Section({
  title,
  icon,
  onEdit,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  onEdit?: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          <span className="text-[#800020]">{icon}</span>
          <h4 className="text-sm font-semibold text-ink">{title}</h4>
        </div>

        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="text-xs font-semibold text-[#800020] hover:underline"
          >
            Edit
          </button>
        )}
      </div>

      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

function Detail({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-ink-muted">{label}</p>
      <div className="mt-1 break-words text-sm font-medium text-ink">
        {value || "Not provided"}
      </div>
    </div>
  );
}

export default function CourseReviewStep({
  form,
  categories,
  modules,
  thumbnailPreview,
  isEditing = false,
  onEditStep,
}: CourseReviewStepProps) {
  const categoryName =
    categories.find((category) => category.id === form.category_id)?.name ||
    "No category selected";

  const regularPrice = Number(form.price);

  const discountPrice =
    form.discount_price.trim() === ""
      ? null
      : Number(form.discount_price);

  const hasValidRegularPrice =
    form.price.trim() !== "" &&
    Number.isFinite(regularPrice) &&
    regularPrice >= 0;

  const hasValidDiscount =
    discountPrice !== null &&
    Number.isFinite(discountPrice) &&
    hasValidRegularPrice &&
    discountPrice >= 0 &&
    discountPrice < regularPrice;

  const finalPrice = hasValidDiscount
    ? discountPrice
    : regularPrice;

  const totalLessons = modules.reduce(
    (total, module) => total + module.lessons.length,
    0,
  );

  const totalVideoLessons = modules.reduce(
    (total, module) =>
      total +
      module.lessons.filter((lesson) =>
        Boolean(lesson.video_id.trim()),
      ).length,
    0,
  );

  const totalPreviewLessons = modules.reduce(
    (total, module) =>
      total +
      module.lessons.filter((lesson) => lesson.is_preview).length,
    0,
  );

  const totalLockedModules = modules.filter(
    (module) => module.is_locked,
  ).length;

  const outcomes = toLines(form.learning_outcomes);
  const requirements = toLines(form.requirements);
  const audience = toLines(form.target_audience);

  const image = thumbnailPreview || form.thumbnail_url;
  const duration = Number(form.duration_minutes);

  return (
    <div className="space-y-6">
      {/* Heading */}
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#F5F0E6] text-[#800020]">
          <CheckCircle2 size={20} />
        </span>

        <div>
          <h3 className="font-semibold text-ink">
            Review your course
          </h3>
          <p className="text-xs text-ink-muted">
            Check the details below before saving your course.
          </p>
        </div>
      </div>

      {/* Course summary */}
      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="relative">
          {image ? (
            <img
              src={image}
              alt={form.title || "Course thumbnail"}
              className="h-48 w-full object-cover sm:h-60"
            />
          ) : (
            <div className="flex h-48 items-center justify-center bg-[#F5F0E6] text-[#800020] sm:h-60">
              <div className="text-center">
                <ImageIcon size={36} className="mx-auto" />
                <p className="mt-2 text-sm font-medium">
                  No thumbnail selected
                </p>
              </div>
            </div>
          )}

          <span className="absolute left-4 top-4 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold capitalize text-ink">
            {form.level || "Beginner"}
          </span>
        </div>

        <div className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h4 className="text-lg font-semibold text-ink">
                {form.title || "Untitled course"}
              </h4>

              <p className="mt-1 break-all text-xs text-ink-muted">
                /courses/{form.slug || "course-slug"}
              </p>
            </div>

            {onEditStep && (
              <button
                type="button"
                onClick={() => onEditStep(1)}
                className="text-xs font-semibold text-[#800020] hover:underline"
              >
                Edit overview
              </button>
            )}
          </div>

          <p className="text-sm leading-6 text-ink-muted">
            {form.short_description || "No short description provided."}
          </p>

          <div className="flex flex-wrap gap-3 border-t border-line pt-3 text-xs text-ink-muted">
            <span>{categoryName}</span>
            <span className="capitalize">{form.level}</span>
            <span>{formatDuration(duration)}</span>
          </div>
        </div>
      </section>

      {/* Course information */}
      <Section
        title="Course information"
        icon={<BookOpen size={17} />}
        onEdit={onEditStep ? () => onEditStep(1) : undefined}
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <Detail label="Course title" value={form.title} />
          <Detail label="URL slug" value={form.slug} />
          <Detail label="Category" value={categoryName} />

          <Detail
            label="Course level"
            value={<span className="capitalize">{form.level}</span>}
          />

          <Detail
            label="Instructor ID"
            value={form.instructor_id || "Not assigned"}
          />

          <Detail
            label="Intro video ID"
            value={form.intro_video_id || "Not provided"}
          />

          <div className="sm:col-span-2">
            <Detail
              label="Full description"
              value={
                <p className="whitespace-pre-wrap font-normal leading-6 text-ink-muted">
                  {form.description || "No full description provided."}
                </p>
              }
            />
          </div>
        </div>
      </Section>

      {/* Pricing */}
      <Section
        title="Pricing and duration"
        icon={<IndianRupee size={17} />}
        onEdit={onEditStep ? () => onEditStep(2) : undefined}
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <Detail
            label="Regular price"
            value={
              hasValidRegularPrice
                ? formatRupees(regularPrice)
                : "Invalid price"
            }
          />

          <Detail
            label="Student price"
            value={
              <span className="text-lg font-bold text-[#800020]">
                {hasValidRegularPrice
                  ? formatRupees(finalPrice)
                  : "Invalid price"}
              </span>
            }
          />

          <Detail
            label="Discount price"
            value={
              discountPrice === null
                ? "No discount"
                : Number.isFinite(discountPrice) && discountPrice >= 0
                  ? formatRupees(discountPrice)
                  : "Invalid discount price"
            }
          />

          <Detail
            label="Course duration"
            value={formatDuration(duration)}
          />
        </div>
      </Section>

      {/* Learning information */}
      <Section
        title="Learning information"
        icon={<GraduationCap size={17} />}
        onEdit={onEditStep ? () => onEditStep(1) : undefined}
      >
        <div className="space-y-5">
          <div>
            <p className="text-xs font-semibold text-ink-muted">
              Learning outcomes
            </p>

            {outcomes.length > 0 ? (
              <ul className="mt-2 space-y-2">
                {outcomes.map((item, index) => (
                  <li
                    key={`outcome-${index}`}
                    className="flex items-start gap-2 text-sm text-ink"
                  >
                    <CheckCircle2
                      size={15}
                      className="mt-0.5 shrink-0 text-green-700"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">
                No learning outcomes added.
              </p>
            )}
          </div>

          <div className="border-t border-line pt-4">
            <p className="text-xs font-semibold text-ink-muted">
              Requirements
            </p>

            {requirements.length > 0 ? (
              <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-ink">
                {requirements.map((item, index) => (
                  <li key={`requirement-${index}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">
                No requirements added.
              </p>
            )}
          </div>

          <div className="border-t border-line pt-4">
            <p className="text-xs font-semibold text-ink-muted">
              Target audience
            </p>

            {audience.length > 0 ? (
              <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-ink">
                {audience.map((item, index) => (
                  <li key={`audience-${index}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">
                No target audience specified.
              </p>
            )}
          </div>
        </div>
      </Section>

      {/* Curriculum */}
      <Section
        title="Course curriculum"
        icon={<Layers3 size={17} />}
        onEdit={onEditStep ? () => onEditStep(3) : undefined}
      >
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              label: "Modules",
              value: modules.length,
              icon: <Layers3 size={16} />,
            },
            {
              label: "Lessons",
              value: totalLessons,
              icon: <BookOpen size={16} />,
            },
            {
              label: "Video lessons",
              value: totalVideoLessons,
              icon: <Video size={16} />,
            },
            {
              label: "Preview lessons",
              value: totalPreviewLessons,
              icon: <FileText size={16} />,
            },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-md border border-line bg-[#F5F0E6]/30 p-3"
            >
              <div className="flex items-center gap-1.5 text-xs text-ink-muted">
                {item.icon}
                {item.label}
              </div>

              <p className="mt-2 text-xl font-semibold text-ink">
                {item.value}
              </p>
            </div>
          ))}
        </div>

        {modules.length > 0 ? (
          <div className="space-y-3">
            {modules.map((module, moduleIndex) => (
              <div
                key={
                  module.id ??
                  module.clientKey ??
                  `review-module-${moduleIndex}`
                }
                className="rounded-md border border-line"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F5F0E6]/30 px-3 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-surface text-xs font-semibold text-[#800020]">
                      {moduleIndex + 1}
                    </span>

                    <span className="truncate text-sm font-semibold text-ink">
                      {module.title || `Module ${moduleIndex + 1}`}
                    </span>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium ${
                      module.is_locked
                        ? "bg-amber-50 text-amber-800"
                        : "bg-green-50 text-green-700"
                    }`}
                  >
                    {module.is_locked ? (
                      <Lock size={12} />
                    ) : (
                      <Unlock size={12} />
                    )}

                    {module.is_locked ? "Locked" : "Unlocked"}
                  </span>
                </div>

                <div className="divide-y divide-line">
                  {module.lessons.length > 0 ? (
                    module.lessons.map((lesson, lessonIndex) => (
                      <div
                        key={
                          lesson.id ??
                          lesson.clientKey ??
                          `review-lesson-${moduleIndex}-${lessonIndex}`
                        }
                        className="flex flex-wrap items-center justify-between gap-3 px-3 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <BookOpen
                            size={15}
                            className="shrink-0 text-ink-muted"
                          />

                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">
                              {lesson.title ||
                                `Lesson ${lessonIndex + 1}`}
                            </p>

                            <p className="mt-0.5 text-xs text-ink-muted">
                              {formatLessonDuration(
                                lesson.duration_seconds,
                              )}
                            </p>

                            {lesson.description.trim() && (
                              <p className="mt-1 line-clamp-2 text-xs text-ink-muted">
                                {lesson.description}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {lesson.video_id && (
                            <span className="inline-flex items-center gap-1 rounded bg-[#F5F0E6] px-2 py-1 text-xs text-[#800020]">
                              <Video size={12} />
                              Video added
                            </span>
                          )}

                          {lesson.is_preview && (
                            <span className="rounded bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
                              Preview
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="px-3 py-4 text-xs text-ink-muted">
                      No lessons added to this module.
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-md border border-dashed border-line p-6 text-center">
            <BookOpen size={24} className="mx-auto text-ink-muted" />

            <p className="mt-2 text-sm font-medium text-ink">
              No curriculum added
            </p>

            <p className="mt-1 text-xs text-ink-muted">
              You can add modules and lessons from the Curriculum step.
            </p>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-line pt-4 text-xs text-ink-muted">
          <span className="flex items-center gap-1.5">
            <Lock size={13} className="text-amber-700" />
            {totalLockedModules} locked modules
          </span>

          <span className="flex items-center gap-1.5">
            <Unlock size={13} className="text-green-700" />
            {modules.length - totalLockedModules} unlocked modules
          </span>
        </div>
      </Section>

      {/* Final reminder */}
      <div className="flex items-start gap-3 rounded-md border border-[#800020]/15 bg-[#F5F0E6]/50 p-4">
        <Info size={17} className="mt-0.5 shrink-0 text-[#800020]" />

        <div>
          <p className="text-sm font-semibold text-ink">
            Ready to save your course?
          </p>

          <p className="mt-1 text-xs leading-5 text-ink-muted">
            {isEditing
              ? "Saving will update the existing course and its curriculum. Existing publishing status will continue to be managed separately."
              : "Your new course will be created as a draft. You can review it and publish it later from the course management page."}
          </p>
        </div>
      </div>
    </div>
  );
}
