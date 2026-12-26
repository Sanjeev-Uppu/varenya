import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertCircle, Check, ChevronDown, Search } from "lucide-react";

export type CourseOverviewForm = {
  title: string;
  slug: string;
  short_description: string;
  description: string;
  thumbnail_url: string;
  intro_video_id: string;
  category_id: string;
  instructor_id: string;
  level: string;
};

type Category = {
  id: string;
  name: string;
};

type CourseOverviewStepProps = {
  form: CourseOverviewForm;
  categories: Category[];
  onChange: <K extends keyof CourseOverviewForm>(
    field: K,
    value: CourseOverviewForm[K],
  ) => void;
  disabled?: boolean;
  onThumbnailFileChange?: (file: File | null) => void;
};

type FieldErrors = {
  title?: string;
  slug?: string;
  category_id?: string;
};

const inputClass =
  "w-full min-w-0 rounded-sm border border-[#D8CFC2] bg-[#FBF8F2] px-3.5 py-3 text-sm text-[#29231F] outline-none placeholder:text-[#8A8075] focus:border-[#800020] focus:ring-2 focus:ring-[#800020]/10 disabled:cursor-not-allowed disabled:bg-[#EEE8DE] disabled:opacity-70";

function Field({
  label,
  required,
  help,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  help?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label className="mb-2 block text-sm font-semibold text-[#39332E]">
        {label}
        {required && <span className="ml-1 text-[#800020]">*</span>}
      </label>
      {children}
      {error ? (
        <p role="alert" className="mt-2 flex items-start gap-1.5 text-xs leading-5 text-red-600">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : help ? (
        <p className="mt-2 text-xs leading-5 text-[#70675E]">{help}</p>
      ) : null}
    </div>
  );
}

function createSlug(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function validateField(field: keyof FieldErrors, value: string) {
  if (field === "title") {
    if (!value.trim()) return "Course title is required.";
    if (value.trim().length < 3) return "Enter at least 3 characters.";
    if (value.trim().length > 250) return "Course title cannot exceed 250 characters.";
  }

  if (field === "slug") {
    if (!value.trim()) return "Course URL is required.";
    if (value.length > 200) return "Course URL cannot exceed 200 characters.";
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
      return "Use lowercase letters, numbers and single hyphens only.";
    }
  }

  if (field === "category_id" && !value) {
    return "Choose a course category.";
  }

  return undefined;
}

function getCategoryGroup(name: string) {
  const value = name.toLowerCase();

  if (/tech|program|software|web development|data|ai|computer|coding/.test(value)) {
    return "Technology";
  }
  if (/market|content|social media|seo|advertis|creative|design|video/.test(value)) {
    return "Marketing & Creative";
  }
  if (/business|finance|account|entrepreneur|management/.test(value)) {
    return "Business & Finance";
  }
  if (/career|communication|language|personal|leadership|productivity/.test(value)) {
    return "Career & Personal Development";
  }
  return "Other";
}

const groupOrder = [
  "Technology",
  "Marketing & Creative",
  "Business & Finance",
  "Career & Personal Development",
  "Other",
];

const levels = [
  { value: "beginner", title: "Beginner", description: "New to this subject" },
  { value: "intermediate", title: "Intermediate", description: "Some prior knowledge" },
  { value: "advanced", title: "Advanced", description: "Ready for deeper topics" },
];

export default function CourseOverviewStep({
  form,
  categories,
  onChange,
  disabled = false,
  onThumbnailFileChange,
}: CourseOverviewStepProps) {
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(Boolean(form.slug));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categorySearch, setCategorySearch] = useState("");
  const categoryRef = useRef<HTMLDivElement>(null);
  const thumbnailInputRef = useRef<HTMLInputElement>(null);
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailPreview, setThumbnailPreview] = useState<string>("");
  const [thumbnailError, setThumbnailError] = useState("");

  useEffect(() => {
    if (!thumbnailFile) {
      setThumbnailPreview("");
      return;
    }
    const objectUrl = URL.createObjectURL(thumbnailFile);
    setThumbnailPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [thumbnailFile]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (categoryRef.current && !categoryRef.current.contains(event.target as Node)) {
        setCategoryOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  function handleThumbnailSelect(file?: File) {
    if (!file) return;
    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      setThumbnailError("Choose a JPG, PNG or WEBP image.");
      if (thumbnailInputRef.current) thumbnailInputRef.current.value = "";
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setThumbnailError("The thumbnail must be 10 MB or smaller.");
      if (thumbnailInputRef.current) thumbnailInputRef.current.value = "";
      return;
    }
    setThumbnailError("");
    setThumbnailFile(file);
    onThumbnailFileChange?.(file);
  }

  function removeThumbnail() {
    setThumbnailFile(null);
    setThumbnailError("");
    onThumbnailFileChange?.(null);
    if (thumbnailInputRef.current) thumbnailInputRef.current.value = "";
    onChange("thumbnail_url", "");
  }

  const selectedCategory = categories.find((category) => category.id === form.category_id);

  const groupedCategories = useMemo(() => {
    const query = categorySearch.trim().toLowerCase();
    const filtered = categories.filter((category) =>
      category.name.toLowerCase().includes(query),
    );

    return groupOrder
      .map((group) => ({
        group,
        items: filtered
          .filter((category) => getCategoryGroup(category.name) === group)
          .sort((a, b) => a.name.localeCompare(b.name)),
      }))
      .filter((item) => item.items.length > 0);
  }, [categories, categorySearch]);

  function updateError(field: keyof FieldErrors, value: string) {
    setErrors((previous) => ({ ...previous, [field]: validateField(field, value) }));
  }

  function handleBlur(field: keyof FieldErrors, value: string) {
    setTouched((previous) => ({ ...previous, [field]: true }));
    updateError(field, value);
  }

  function handleTitleChange(value: string) {
    onChange("title", value);
    if (touched.title) updateError("title", value);

    if (!slugManuallyEdited) {
      const nextSlug = createSlug(value);
      onChange("slug", nextSlug);
      if (touched.slug) updateError("slug", nextSlug);
    }
  }

  function handleSlugChange(value: string) {
    setSlugManuallyEdited(true);
    const nextSlug = createSlug(value);
    onChange("slug", nextSlug);
    if (touched.slug) updateError("slug", nextSlug);
  }

  function selectCategory(categoryId: string) {
    onChange("category_id", categoryId);
    setCategoryOpen(false);
    setCategorySearch("");
    setTouched((previous) => ({ ...previous, category_id: true }));
    updateError("category_id", categoryId);
  }

  const titleError = errors.title;
  const slugError = errors.slug;
  const categoryError = errors.category_id;

  return (
    <div className="space-y-8">
      <div className="border-b border-[#D8CFC2] pb-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#800020]">
          Course overview
        </p>
        <h3 className="mt-2 text-2xl font-semibold tracking-tight text-[#29231F]">
          Course details
        </h3>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#70675E]">
          Add the information students need to understand what this course covers.
        </p>
      </div>

      <section className="border-b border-[#D8CFC2] bg-transparent py-6 sm:py-7">
        <div className="mb-6 flex items-start justify-between gap-3 border-b border-[#DED6CA] pb-4">
          <div>
            <h4 className="text-base font-semibold text-[#29231F]">Basic information</h4>
            <p className="mt-1 text-sm text-[#70675E]">Give your course a clear name and help students find it.</p>
          </div>

        </div>

        <div className="grid gap-x-6 gap-y-6 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Course title" required error={titleError}>
              <input
                className={`${inputClass} ${titleError ? "border-red-400 focus:border-red-500 focus:ring-red-500/10" : ""}`}
                value={form.title}
                onChange={(event) => handleTitleChange(event.target.value)}
                onBlur={() => handleBlur("title", form.title)}
                placeholder="e.g. Complete Digital Marketing Masterclass"
                maxLength={250}
                aria-invalid={Boolean(titleError)}
                disabled={disabled}
              />
              <div className="mt-2 flex justify-between gap-3 text-xs text-[#8A8075]">
                <span>Choose a title that clearly communicates the course topic.</span>
                <span className="shrink-0 tabular-nums">{form.title.length}/250</span>
              </div>
            </Field>
          </div>

          <div className="sm:col-span-2">
            <Field label="Course URL" required help="This creates the public link students use to access your course." error={slugError}>
              <div className={`flex min-w-0 overflow-hidden rounded-sm border bg-[#FBF8F2] transition focus-within:ring-4 focus-within:ring-[#800020]/[0.08] ${slugError ? "border-red-400" : "border-[#E8E1D6] focus-within:border-[#800020]"}`}>
                <span className="flex shrink-0 items-center border-r border-[#E8E1D6] bg-[#EEE8DE] px-3.5 text-sm font-medium text-[#70675E] sm:px-4">
                  /courses/
                </span>
                <input
                  className="min-w-0 flex-1 bg-transparent px-3.5 py-3.5 text-sm text-[#29231F] outline-none placeholder:text-[#A49B90]"
                  value={form.slug}
                  onChange={(event) => handleSlugChange(event.target.value)}
                  onBlur={() => handleBlur("slug", form.slug)}
                  placeholder="complete-digital-marketing"
                  maxLength={200}
                  aria-invalid={Boolean(slugError)}
                  disabled={disabled}
                />
              </div>
            </Field>
          </div>

          <div ref={categoryRef} className="relative min-w-0">
            <Field label="Course category" required help="Choose the category that best matches your course." error={categoryError}>
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={categoryOpen}
                disabled={disabled}
                onClick={() => setCategoryOpen((open) => !open)}
                className={`flex w-full items-center justify-between gap-3 rounded-sm border bg-[#FBF8F2] px-4 py-3.5 text-left text-sm outline-none transition focus:ring-4 focus:ring-[#800020]/[0.08] disabled:cursor-not-allowed disabled:bg-[#EEE8DE] ${categoryError ? "border-red-400" : "border-[#E8E1D6] hover:border-[#C8B8A7] focus:border-[#800020]"}`}
              >
                <span className={selectedCategory ? "truncate font-medium text-[#29231F]" : "text-[#A49B90]"}>
                  {selectedCategory?.name ?? "Select a category"}
                </span>
                <ChevronDown size={17} className={`shrink-0 text-[#70675E] transition-transform ${categoryOpen ? "rotate-180" : ""}`} />
              </button>
              {categoryOpen && (
                <div className="absolute z-30 mt-2 w-full overflow-hidden rounded-sm border border-[#E8E1D6] bg-[#FBF8F2] shadow-lg">
                  <div className="border-b border-[#DED6CA] p-3">
                    <div className="relative">
                      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8A8075]" />
                      <input
                        autoFocus
                        value={categorySearch}
                        onChange={(event) => setCategorySearch(event.target.value)}
                        placeholder="Search categories..."
                        className="w-full rounded-sm border border-[#E8E1D6] bg-[#FBF8F2] py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#800020] focus:ring-2 focus:ring-[#800020]/10"
                      />
                    </div>
                  </div>
                  <div role="listbox" aria-label="Course categories" className="max-h-64 overflow-y-auto p-2">
                    {groupedCategories.length ? groupedCategories.map(({ group, items }) => (
                      <div key={group} className="mb-2 last:mb-0">
                        <p className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[#8A8075]">{group}</p>
                        {items.map((category) => (
                          <button
                            key={category.id}
                            type="button"
                            role="option"
                            aria-selected={form.category_id === category.id}
                            onClick={() => selectCategory(category.id)}
                            className={`flex w-full items-center justify-between rounded-sm px-3 py-2.5 text-left text-sm transition ${form.category_id === category.id ? "bg-[#F5F0E6] font-semibold text-[#800020]" : "text-[#39332E] hover:bg-[#FAF8F4]"}`}
                          >
                            <span>{category.name}</span>
                            {form.category_id === category.id && <Check size={16} />}
                          </button>
                        ))}
                      </div>
                    )) : (
                      <p className="px-3 py-8 text-center text-sm text-[#70675E]">No categories match your search.</p>
                    )}
                  </div>
                </div>
              )}
            </Field>
          </div>

          <Field label="Course level" required help="Select the expected experience level.">
            <div className="grid grid-cols-1 gap-2.5">
              {levels.map((level) => {
                const active = form.level === level.value;
                return (
                  <button
                    key={level.value}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    onClick={() => onChange("level", level.value)}
                    className={`flex items-center justify-between rounded-sm border px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${active ? "border-[#800020] bg-[#F5F0E6]/65 ring-2 ring-[#800020]/[0.06]" : "border-[#E8E1D6] bg-[#FBF8F2] hover:border-[#C8B8A7] hover:bg-[#FBF8F2]"}`}
                  >
                    <span>
                      <span className={`block text-sm font-semibold ${active ? "text-[#800020]" : "text-[#39332E]"}`}>{level.title}</span>
                      <span className="mt-0.5 block text-xs text-[#70675E]">{level.description}</span>
                    </span>
                    <span className={`flex h-5 w-5 items-center justify-center rounded-full border ${active ? "border-[#800020] bg-[#800020] text-white" : "border-[#D8D0C6] bg-[#FBF8F2]"}`}>
                      {active && <Check size={12} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </Field>
        </div>
      </section>

      <section className="border-b border-[#D8CFC2] bg-transparent py-6 sm:py-7">
        <div className="mb-5 border-b border-[#DED6CA] pb-4">
          <h4 className="text-base font-semibold text-[#29231F]">Course thumbnail</h4>
          <p className="mt-1 text-sm leading-6 text-[#70675E]">
            Add a clear landscape image that represents your course. This image appears on course cards and course details.
          </p>
        </div>

        <input
          ref={thumbnailInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          className="sr-only"
          disabled={disabled}
          onChange={(event) => handleThumbnailSelect(event.currentTarget.files?.[0])}
          aria-label="Choose course thumbnail"
        />

        {(thumbnailPreview || form.thumbnail_url) ? (
          <div className="overflow-hidden rounded-sm border border-[#E8E1D6] bg-[#EEE8DE]">
            <div className="relative aspect-[16/9] max-h-[320px] w-full">
              <img
                src={thumbnailPreview || form.thumbnail_url}
                alt="Course thumbnail preview"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E8E1D6] bg-[#FBF8F2] px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#39332E]">
                  {thumbnailFile ? thumbnailFile.name : "Current course thumbnail"}
                </p>
                <p className="mt-0.5 text-xs text-[#70675E]">
                  {thumbnailFile
                    ? `${(thumbnailFile.size / (1024 * 1024)).toFixed(2)} MB · Ready to upload when you confirm`
                    : "A thumbnail is already saved for this course."}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => thumbnailInputRef.current?.click()}
                  disabled={disabled}
                  className="rounded-sm border border-[#D8D0C6] px-3 py-2 text-sm font-medium text-[#51483F] transition hover:border-[#800020] hover:text-[#800020] disabled:opacity-50"
                >
                  Change image
                </button>
                <button
                  type="button"
                  onClick={removeThumbnail}
                  disabled={disabled}
                  className="rounded-sm border border-red-200 px-3 py-2 text-sm font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                >
                  Remove
                </button>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => thumbnailInputRef.current?.click()}
            disabled={disabled}
            className="flex w-full flex-col items-center justify-center rounded-sm border border-dashed border-[#BEB2A3] bg-[#FBF8F2] px-5 py-10 text-center transition hover:border-[#800020] hover:bg-[#FDF9F5] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="text-sm font-semibold text-[#39332E]">Choose a course thumbnail</span>
            <span className="mt-1 text-xs text-[#70675E]">JPG, PNG or WEBP · Maximum 10 MB</span>
          </button>
        )}

        {thumbnailError && (
          <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-red-700">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            {thumbnailError}
          </p>
        )}
        {!thumbnailError && !thumbnailFile && !form.thumbnail_url && (
          <p className="mt-3 text-xs text-[#70675E]">Optional. You can add or change this image before confirming the course.</p>
        )}
      </section>

      <section className="border-b border-[#D8CFC2] bg-transparent py-6 sm:py-7">
        <div className="mb-6 border-b border-[#DED6CA] pb-4">
          <h4 className="text-base font-semibold text-[#29231F]">Course description</h4>
          <p className="mt-1 text-sm text-[#70675E]">Explain what students will learn and what makes this course valuable.</p>
        </div>

        <div className="space-y-6">
          <Field label="Short description" help="A concise introduction displayed on course cards. Maximum 500 characters.">
            <textarea
              className={`${inputClass} resize-y`}
              rows={3}
              maxLength={500}
              value={form.short_description}
              onChange={(event) => onChange("short_description", event.target.value)}
              placeholder="A short, engaging summary of your course..."
              disabled={disabled}
            />
            <p className="mt-2 text-right text-xs tabular-nums text-[#8A8075]">{form.short_description.length}/500 characters</p>
          </Field>

          <Field label="Full course description" help="Add more detail about the topics, teaching approach and value students can expect.">
            <textarea
              className={`${inputClass} resize-y`}
              rows={7}
              value={form.description}
              onChange={(event) => onChange("description", event.target.value)}
              placeholder="Describe your course in detail..."
              disabled={disabled}
            />
          </Field>
        </div>
      </section>
    </div>
  );
}
