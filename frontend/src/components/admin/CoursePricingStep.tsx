import { useState, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";

export type CoursePricingForm = {
  price: string;
  discount_price: string;
  duration_minutes: string;
  sort_order: string;
};

type CoursePricingStepProps = {
  form: CoursePricingForm;
  onChange: <K extends keyof CoursePricingForm>(
    field: K,
    value: CoursePricingForm[K],
  ) => void;
  disabled?: boolean;
};

type PricingField = "price" | "discount_price";

type FieldErrors = Partial<Record<PricingField, string>>;

const inputClass =
  "w-full min-w-0 rounded-none border border-[#D8D1C7] bg-white px-3 py-2.5 text-sm text-[#29231F] outline-none placeholder:text-[#9A9187] focus:border-[#800020] disabled:cursor-not-allowed disabled:bg-[#F3F1EC] disabled:opacity-60";

function Field({
  id,
  label,
  required,
  help,
  error,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  help?: string;
  error?: string;
  children: ReactNode;
}) {
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;

  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-[#39332E]">
        {label}
        {required && <span className="ml-1 text-[#800020]">*</span>}
      </label>
      {children}
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-700"
        >
          <AlertCircle size={13} aria-hidden="true" />
          {error}
        </p>
      ) : help ? (
        <p id={helpId} className="mt-1.5 text-xs leading-5 text-[#756C64]">
          {help}
        </p>
      ) : null}
    </div>
  );
}

function formatRupees(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

function validatePrice(value: string): string | undefined {
  if (value.trim() === "") return "Regular price is required.";

  const price = Number(value);
  if (!Number.isFinite(price)) return "Enter a valid price.";
  if (price < 0) return "Price cannot be negative.";
  if (price > 99999999.99) return "Price exceeds the allowed limit.";

  return undefined;
}

function validateDiscount(
  value: string,
  regularPrice: string,
): string | undefined {
  if (value.trim() === "") return undefined;

  const discount = Number(value);
  const regular = Number(regularPrice);

  if (!Number.isFinite(discount)) return "Enter a valid discount price.";
  if (discount < 0) return "Discount price cannot be negative.";
  if (discount > 99999999.99) {
    return "Discount price exceeds the allowed limit.";
  }

  if (
    regularPrice.trim() === "" ||
    !Number.isFinite(regular) ||
    regular < 0
  ) {
    return "Enter a valid regular price first.";
  }

  if (discount > regular) {
    return "Discount price cannot exceed the regular price.";
  }

  return undefined;
}

export default function CoursePricingStep({
  form,
  onChange,
  disabled = false,
}: CoursePricingStepProps) {
  const [touched, setTouched] = useState<Record<PricingField, boolean>>({
    price: false,
    discount_price: false,
  });

  const errors: FieldErrors = {
    price: touched.price ? validatePrice(form.price) : undefined,
    discount_price: touched.discount_price
      ? validateDiscount(form.discount_price, form.price)
      : undefined,
  };

  const regularPrice = Number(form.price);
  const discountPrice =
    form.discount_price.trim() === "" ? null : Number(form.discount_price);

  const validRegularPrice =
    form.price.trim() !== "" &&
    Number.isFinite(regularPrice) &&
    regularPrice >= 0 &&
    regularPrice <= 99999999.99;

  const validDiscountPrice =
    discountPrice === null ||
    (Number.isFinite(discountPrice) &&
      discountPrice >= 0 &&
      validRegularPrice &&
      discountPrice <= regularPrice &&
      discountPrice <= 99999999.99);

  const hasDiscount =
    discountPrice !== null &&
    validRegularPrice &&
    validDiscountPrice &&
    regularPrice > 0 &&
    discountPrice < regularPrice;

  const savings = hasDiscount ? regularPrice - discountPrice : 0;
  const discountPercentage = hasDiscount
    ? Math.round((savings / regularPrice) * 100)
    : 0;

  function markTouched(field: PricingField) {
    setTouched((previous) => ({ ...previous, [field]: true }));
  }

  function getInputClass(error?: string) {
    return `${inputClass} ${error ? "border-red-500 focus:border-red-500" : ""}`;
  }

  return (
    <div className="space-y-7">
      <section className="border-b border-[#D8D1C7] pb-4">
        <h3 className="text-lg font-semibold text-[#29231F]">Course pricing</h3>
        <p className="mt-1 text-sm text-[#756C64]">
          Set the regular course price and an optional discounted price.
        </p>
      </section>

      <section>
        <div className="mb-5 border-b border-[#E8E1D6] pb-3">
          <h4 className="text-sm font-semibold text-[#29231F]">Pricing details</h4>
          <p className="mt-1 text-xs leading-5 text-[#756C64]">
            The discounted price must be lower than or equal to the regular price.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            id="course-regular-price"
            label="Regular price"
            required
            help="The standard price of this course."
            error={errors.price}
          >
            <div className={`flex border bg-white ${errors.price ? "border-red-500" : "border-[#D8D1C7] focus-within:border-[#800020]"}`}>
              <span className="flex items-center border-r border-[#D8D1C7] bg-[#F3F1EC] px-3 text-sm text-[#756C64]">
                ₹
              </span>
              <input
                id="course-regular-price"
                className={`${getInputClass(errors.price)} border-0`}
                type="number"
                inputMode="decimal"
                min="0"
                max="99999999.99"
                step="0.01"
                value={form.price}
                onChange={(event) => {
                  onChange("price", event.target.value);
                  if (touched.price) markTouched("price");
                  if (touched.discount_price) markTouched("discount_price");
                }}
                onBlur={() => markTouched("price")}
                placeholder="4999"
                aria-invalid={Boolean(errors.price)}
                aria-describedby={
                  errors.price
                    ? "course-regular-price-error"
                    : "course-regular-price-help"
                }
                disabled={disabled}
              />
            </div>
          </Field>

          <Field
            id="course-discount-price"
            label="Discount price"
            help="Optional. Leave empty if you are not offering a discount."
            error={errors.discount_price}
          >
            <div className={`flex border bg-white ${errors.discount_price ? "border-red-500" : "border-[#D8D1C7] focus-within:border-[#800020]"}`}>
              <span className="flex items-center border-r border-[#D8D1C7] bg-[#F3F1EC] px-3 text-sm text-[#756C64]">
                ₹
              </span>
              <input
                id="course-discount-price"
                className={`${getInputClass(errors.discount_price)} border-0`}
                type="number"
                inputMode="decimal"
                min="0"
                max="99999999.99"
                step="0.01"
                value={form.discount_price}
                onChange={(event) => {
                  onChange("discount_price", event.target.value);
                  if (touched.discount_price) markTouched("discount_price");
                }}
                onBlur={() => markTouched("discount_price")}
                placeholder="2999"
                aria-invalid={Boolean(errors.discount_price)}
                aria-describedby={
                  errors.discount_price
                    ? "course-discount-price-error"
                    : "course-discount-price-help"
                }
                disabled={disabled}
              />
            </div>
          </Field>
        </div>
      </section>

      <section aria-live="polite" className="border-y border-[#D8D1C7] py-5">
        <h4 className="text-sm font-semibold text-[#29231F]">Student price preview</h4>

        {validRegularPrice ? (
          <div className="mt-3">
            <p className="text-xs text-[#756C64]">
              {hasDiscount ? "Price students will pay" : "Course price"}
            </p>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-2xl font-semibold tabular-nums text-[#800020]">
                {formatRupees(hasDiscount ? discountPrice! : regularPrice)}
              </span>
              {hasDiscount && (
                <>
                  <span className="text-sm text-[#756C64] line-through">
                    {formatRupees(regularPrice)}
                  </span>
                  <span className="text-xs font-semibold text-[#800020]">
                    {discountPercentage}% off
                  </span>
                </>
              )}
            </div>

            {hasDiscount ? (
              <p className="mt-2 text-xs text-[#356344]">
                Students save {formatRupees(savings)}.
              </p>
            ) : (
              <p className="mt-2 text-xs text-[#756C64]">
                {form.discount_price.trim() === ""
                  ? "No discount is currently applied."
                  : "Enter a valid lower discount price to show the savings."}
              </p>
            )}
          </div>
        ) : (
          <div className="mt-3">
            <p className="text-2xl font-semibold text-[#A69A8D]">₹ —</p>
            <p className="mt-1 text-xs text-[#756C64]">
              Enter a valid regular price to preview what students will pay.
            </p>
          </div>
        )}
      </section>

      <p className="text-xs leading-5 text-[#756C64]">
        You can save this course as a draft and publish it later. Existing student
        payment and admin workflows remain unchanged.
      </p>
    </div>
  );
}
