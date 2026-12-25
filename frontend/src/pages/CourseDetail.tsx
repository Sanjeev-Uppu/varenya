
import { useState } from "react";
import {
  Link,
  useParams,
  useLocation,
} from "react-router-dom";

import { ErrorNote, Price, Spinner } from "../components/ui";
import { useFetch } from "../lib/hooks";

import {
  api,
  errorMessage,
  formatDuration,
  type CourseDetail as CD,
} from "../lib/api";

import { supabase } from "../lib/supabase";
import { useAuth } from "../features/auth/AuthContext";

import course1Image from "../assets/course1-image.png";
import course2Image from "../assets/course2-image.png";

// --------------------------------------------------
// COURSE IMAGES
// --------------------------------------------------

const courseImages: Record<string, string> = {
  "content-creation": course1Image,
  "digital-marketing": course2Image,
};

// --------------------------------------------------
// TYPES
// --------------------------------------------------

interface LearningAccess {
  has_full_access: boolean;
}

interface RazorpayOrder {
  key_id: string;
  order_id: string;
  amount: number;
  currency: string;
  course_name: string;
}

interface RazorpaySuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  handler: (response: RazorpaySuccess) => void | Promise<void>;
  modal?: {
    ondismiss?: () => void;
  };
  theme?: {
    color: string;
  };
}

interface RazorpayInstance {
  open: () => void;
}

interface RazorpayConstructor {
  new (options: RazorpayOptions): RazorpayInstance;
}

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

// --------------------------------------------------
// LOAD RAZORPAY SCRIPT
// --------------------------------------------------

async function loadRazorpayScript(): Promise<boolean> {
  if (window.Razorpay) return true;

  return new Promise((resolve) => {
    const scriptUrl =
      "https://checkout.razorpay.com/v1/checkout.js";

    const existingScript = document.querySelector(
      `script[src="${scriptUrl}"]`
    ) as HTMLScriptElement | null;

    if (existingScript) {
      existingScript.addEventListener("load", () => {
        resolve(!!window.Razorpay);
      }, { once: true });

      existingScript.addEventListener("error", () => {
        resolve(false);
      }, { once: true });

      if (window.Razorpay) resolve(true);
      return;
    }

    const script = document.createElement("script");
    script.src = scriptUrl;
    script.async = true;

    script.onload = () => resolve(!!window.Razorpay);
    script.onerror = () => resolve(false);

    document.body.appendChild(script);
  });
}

// --------------------------------------------------
// COURSE LIST
// --------------------------------------------------

function CourseList({
  title,
  items,
}: {
  title: string;
  items?: string[];
}) {
  if (!items?.length) return null;

  return (
    <section className="mt-10">
      <h2 className="text-xl font-semibold sm:text-2xl">
        {title}
      </h2>

      <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-7 text-ink-muted">
        {items.map((item, index) => (
          <li key={`${item}-${index}`}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

// --------------------------------------------------
// LOCK ICON
// --------------------------------------------------

function LockIcon({ locked }: { locked: boolean }) {
  return locked ? (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  ) : (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0" />
    </svg>
  );
}

// --------------------------------------------------
// COURSE DETAIL
// --------------------------------------------------

export default function CourseDetail() {
  const { slug } = useParams();

 
  const location = useLocation();

  const { loading: authLoading } = useAuth();

  const [expandedModules, setExpandedModules] = useState<Set<string>>(
    new Set()
  );

  const [buying, setBuying] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [paymentMessage, setPaymentMessage] = useState("");
  const [paymentUnlocked, setPaymentUnlocked] = useState(false);

  const [showAuthPrompt, setShowAuthPrompt] = useState(false);

  // --------------------------------------------------
  // MODULE ACCORDION
  // --------------------------------------------------

  const toggleModule = (moduleId: string) => {
    setExpandedModules((previous) => {
      const next = new Set(previous);

      if (next.has(moduleId)) {
        next.delete(moduleId);
      } else {
        next.add(moduleId);
      }

      return next;
    });
  };

  // --------------------------------------------------
  // PUBLIC COURSE DETAILS
  // --------------------------------------------------

  const {
    data: course,
    error,
    loading,
  } = useFetch<CD>(
    `/courses/${encodeURIComponent(slug ?? "")}`
  );

  // --------------------------------------------------
  // STUDENT COURSE ACCESS
  // --------------------------------------------------

  const {
    data: learningAccess,
  } = useFetch<LearningAccess>(
    `/me/courses/${encodeURIComponent(slug ?? "")}/learn`
  );

  const hasFullAccess =
    paymentUnlocked ||
    learningAccess?.has_full_access === true;

  // --------------------------------------------------
  // RAZORPAY PAYMENT
  // --------------------------------------------------

  const handleBuyNow = async () => {
    if (!course || buying) return;

    setPaymentError("");
    setPaymentMessage("");

    if (authLoading) {
      setPaymentError(
        "Please wait while we verify your account."
      );
      return;
    }

    try {
      // Check the latest Supabase session.
      let { data, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError) {
        throw new Error(
          "Unable to verify your account. Please try again."
        );
      }

      let currentSession = data.session;

      // Guest purchase: show account prompt.
      if (!currentSession) {
        setShowAuthPrompt(true);
        return;
      }

      setShowAuthPrompt(false);

      // Refresh token if it is expired or nearly expired.
      const expiresAt = currentSession.expires_at ?? 0;

      const isExpiringSoon =
        expiresAt <= Math.floor(Date.now() / 1000) + 60;

      if (isExpiringSoon) {
        const refreshed =
          await supabase.auth.refreshSession();

        if (
          refreshed.error ||
          !refreshed.data.session
        ) {
          await supabase.auth.signOut();

          setPaymentError(
            "Your session has expired. Please log in again."
          );

          setShowAuthPrompt(true);
          return;
        }

        currentSession = refreshed.data.session;
      }

      const accessToken = currentSession.access_token;

      if (!accessToken) {
        throw new Error(
          "Your login session is unavailable. Please log in again."
        );
      }

      setBuying(true);

      // Load Razorpay.
      const scriptLoaded = await loadRazorpayScript();

      if (!scriptLoaded || !window.Razorpay) {
        throw new Error(
          "Unable to load the payment gateway. Check your internet connection and try again."
        );
      }

      // --------------------------------------------------
      // CREATE PAYMENT ORDER
      // --------------------------------------------------

      const { data: order } = await api.post<RazorpayOrder>(
        "/payments/create-order",
        {
          course_id: course.id,
        },
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      );

      if (
        !order?.order_id ||
        !order?.key_id ||
        !Number.isFinite(Number(order.amount)) ||
        Number(order.amount) <= 0 ||
        !order.currency
      ) {
        throw new Error(
          "The payment order could not be created correctly. Please try again."
        );
      }

      // --------------------------------------------------
      // OPEN RAZORPAY CHECKOUT
      // --------------------------------------------------

      const razorpay = new window.Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: "Varenya Creators",
        description: order.course_name,
        order_id: order.order_id,

        theme: {
          color: "#800020",
        },

        // --------------------------------------------------
        // VERIFY PAYMENT
        // --------------------------------------------------

        handler: async (response) => {
          try {
            if (
              !response.razorpay_order_id ||
              !response.razorpay_payment_id ||
              !response.razorpay_signature
            ) {
              throw new Error(
                "The payment response is incomplete. Please contact support."
              );
            }

            const {
              data: latestData,
              error: latestSessionError,
            } = await supabase.auth.getSession();

            if (
              latestSessionError ||
              !latestData.session
            ) {
              throw new Error(
                "Your payment may have been received, but your login session is unavailable. Please contact support before making another payment."
              );
            }

            await api.post(
              "/payments/verify",
              {
                razorpay_order_id:
                  response.razorpay_order_id,
                razorpay_payment_id:
                  response.razorpay_payment_id,
                razorpay_signature:
                  response.razorpay_signature,
              },
              {
                headers: {
                  Authorization: `Bearer ${latestData.session.access_token}`,
                },
              }
            );

            setPaymentUnlocked(true);

            setPaymentMessage(
              "Payment successful! Your course access is now active."
            );
          } catch (error) {
            console.error(
              "Payment verification failed:",
              error
            );

            setPaymentError(errorMessage(error));
          } finally {
            setBuying(false);
          }
        },

        // --------------------------------------------------
        // CHECKOUT DISMISSED
        // --------------------------------------------------

        modal: {
          ondismiss: () => {
            setBuying(false);
          },
        },
      });

      razorpay.open();
    } catch (error) {
      console.error(
        "Payment initialization failed:",
        error
      );

      setPaymentError(errorMessage(error));
      setBuying(false);
    }
  };

  // --------------------------------------------------
  // LOADING
  // --------------------------------------------------

  if (loading) {
    return (
      <main className="container-page py-16">
        <Spinner />
      </main>
    );
  }

  // --------------------------------------------------
  // COURSE ERROR
  // --------------------------------------------------

  if (error || !course) {
    return (
      <main className="container-page py-12">
        <ErrorNote message={error ?? "Course not found"} />

        <Link
          to="/courses"
          className="btn-outline mt-6 inline-flex"
        >
          Back to Courses
        </Link>
      </main>
    );
  }

  // --------------------------------------------------
  // COURSE DATA
  // --------------------------------------------------

  const image =
    courseImages[course.slug] || course.thumbnail_url;

  const modules = course.modules ?? [];

  const totalLessons = modules.reduce(
    (total, module) => total + module.lessons.length,
    0
  );

  // --------------------------------------------------
  // RENDER
  // --------------------------------------------------

  return (
    <main className="container-page min-w-0 py-10 md:py-14">

      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="mb-7 flex flex-wrap items-center gap-2 text-sm text-ink-muted"
      >
        <Link
          to="/courses"
          className="hover:text-primary hover:underline"
        >
          Courses
        </Link>

        <span>/</span>

        <span className="break-words text-ink">
          {course.title}
        </span>
      </nav>

      <div className="grid min-w-0 grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(280px,320px)] lg:gap-10">

        {/* Main Course Content */}
        <div className="min-w-0">

          {/* Course Heading */}
          <header>
            {course.category && (
              <p className="text-sm font-semibold uppercase tracking-wider text-primary">
                {course.category.name}
              </p>
            )}

            <h1 className="mt-3 break-words text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">
              {course.title}
            </h1>

            {course.short_description && (
              <p className="mt-4 max-w-3xl text-base leading-7 text-ink-muted md:text-lg">
                {course.short_description}
              </p>
            )}
          </header>

          {/* Course Image */}
          {image && (
            <div className="mt-8 overflow-hidden rounded-xl border border-line bg-surface">
              <img
                src={image}
                alt={course.title}
                fetchPriority="high"
                decoding="async"
                className="aspect-video w-full object-cover"
              />
            </div>
          )}

          {/* Course Description */}
          {course.description && (
            <section className="mt-10">
              <h2 className="text-xl font-semibold sm:text-2xl">
                About This Course
              </h2>

              <p className="mt-4 whitespace-pre-line text-sm leading-8 text-ink-muted md:text-base">
                {course.description}
              </p>
            </section>
          )}

          {/* Learning Outcomes */}
          <CourseList
            title="What You Will Learn"
            items={course.learning_outcomes}
          />

          {/* Course Curriculum */}
          <section className="mt-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold sm:text-2xl">
                Course Curriculum
              </h2>

              <span className="text-sm text-ink-muted">
                {modules.length} modules · {totalLessons} lessons
              </span>
            </div>

            {modules.length > 0 ? (
              <div className="mt-5 overflow-hidden rounded-xl border border-line bg-surface divide-y divide-line">

                {modules.map((module, index) => {
                  const isExpanded =
                    expandedModules.has(module.id);

                  const isLocked =
                    module.is_locked && !hasFullAccess;

                  return (
                    <article key={module.id}>

                      {/* Module Header */}
                      <button
                        type="button"
                        onClick={() => toggleModule(module.id)}
                        aria-expanded={isExpanded}
                        aria-controls={`module-lessons-${module.id}`}
                        className="flex w-full min-w-0 items-center justify-between gap-4 p-4 text-left transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:p-5"
                      >
                        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2">

                          <span className="shrink-0 font-semibold text-primary">
                            {String(index + 1).padStart(2, "0")}
                          </span>

                          <span className="font-medium text-ink">
                            {module.title}
                          </span>

                          <span className="text-sm font-normal text-ink-muted">
                            ({module.lessons.length} lessons)
                          </span>

                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                              isLocked
                                ? "bg-red-50 text-red-700"
                                : "bg-green-50 text-green-700"
                            }`}
                          >
                            <LockIcon locked={isLocked} />
                            {isLocked ? "Locked" : "Unlocked"}
                          </span>
                        </span>

                        {/* Accordion Icon */}
                        <span
                          aria-hidden="true"
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line text-lg text-ink-muted transition-transform ${
                            isExpanded ? "rotate-180" : ""
                          }`}
                        >
                          {isExpanded ? "−" : "+"}
                        </span>
                      </button>

                      {/* Module Lessons */}
                      {isExpanded && (
                        <div
                          id={`module-lessons-${module.id}`}
                          className="border-t border-line bg-surface-muted/30 px-4 pb-3 sm:px-5"
                        >
                          {module.lessons.length > 0 ? (
                            <ul className="divide-y divide-line">

                              {module.lessons.map(
                                (lesson, lessonIndex) => {
                                  const lessonLocked =
                                    isLocked && !lesson.is_preview;

                                  return (
                                    <li
                                      key={lesson.id}
                                      className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-4"
                                    >
                                      <div className="flex min-w-0 items-center gap-3">

                                        <span className="shrink-0 text-xs font-medium text-ink-muted">
                                          {String(lessonIndex + 1).padStart(2, "0")}
                                        </span>

                                        <span className="min-w-0">
                                          {lessonLocked ? (
                                            <span className="break-words text-sm text-ink-muted">
                                              {lesson.title}
                                            </span>
                                          ) : (
                                            <Link
                                              to={`/learn/${encodeURIComponent(
                                                course.slug
                                              )}/lessons/${lesson.id}`}
                                              className="break-words text-sm text-ink hover:text-primary hover:underline"
                                            >
                                              {lesson.title}
                                            </Link>
                                          )}
                                        </span>
                                      </div>

                                      <div className="flex shrink-0 items-center gap-2">

                                        {lesson.is_preview && (
                                          <span className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-primary">
                                            Preview
                                          </span>
                                        )}

                                        {lessonLocked && (
                                          <span
                                            className="text-ink-muted"
                                            title="This lesson is locked"
                                            aria-label="Locked lesson"
                                          >
                                            <LockIcon locked />
                                          </span>
                                        )}
                                      </div>
                                    </li>
                                  );
                                }
                              )}
                            </ul>
                          ) : (
                            <p className="py-5 text-sm text-ink-muted">
                              No lessons have been added to this module yet.
                            </p>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="mt-5 rounded-xl border border-line p-5 text-sm text-ink-muted">
                Course curriculum will be available soon.
              </p>
            )}
          </section>

          {/* Requirements */}
          <CourseList
            title="Requirements"
            items={course.requirements}
          />

          {/* Target Audience */}
          <CourseList
            title="Who This Course Is For"
            items={course.target_audience}
          />

          {/* Instructor */}
          {course.instructor && (
            <section className="mt-10 border-t border-line pt-8">
              <h2 className="text-xl font-semibold sm:text-2xl">
                Your Instructor
              </h2>

              <div className="mt-4">
                <h3 className="font-semibold">
                  {course.instructor.name}
                </h3>

                {course.instructor.bio && (
                  <p className="mt-2 text-sm leading-7 text-ink-muted">
                    {course.instructor.bio}
                  </p>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Course Overview */}
        <aside className="w-full min-w-0 rounded-xl border border-line bg-surface p-5 sm:p-6 lg:sticky lg:top-24">

          <h2 className="text-xl font-semibold">
            Course Overview
          </h2>

          <div className="mt-5 min-w-0">
            <Price
              course={course}
              className="break-words text-2xl font-semibold"
            />
          </div>

          {/* Buy Now and Account Prompt */}
          {!hasFullAccess && (
            <div className="mt-5">

              <button
                type="button"
                onClick={handleBuyNow}
                disabled={buying || authLoading}
                className="btn-primary flex w-full justify-center disabled:cursor-not-allowed disabled:opacity-60"
              >
                {authLoading
                  ? "Checking account..."
                  : buying
                    ? "Processing..."
                    : "Buy Now"}
              </button>

              {/* Guest Account Prompt */}
              {showAuthPrompt && !authLoading && (
                <div
                  className="mt-4 rounded-xl border border-line bg-surface-muted/40 p-4"
                  role="region"
                  aria-label="Account required for purchase"
                >
                  <div className="flex items-start justify-between gap-3">

                    <div>
                      <h3 className="text-base font-semibold text-ink">
                        Create an account to purchase
                      </h3>

                      <p className="mt-2 text-sm leading-6 text-ink-muted">
                        Sign up to purchase this course and
                        access your lessons anytime.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowAuthPrompt(false)}
                      aria-label="Close account prompt"
                      className="shrink-0 text-xl text-ink-muted hover:text-ink"
                    >
                      ×
                    </button>
                  </div>

                  <Link
                    to="/register"
                    state={{ from: location }}
                    className="btn-primary mt-4 flex w-full justify-center text-center"
                  >
                    Sign up to continue
                  </Link>

                  <p className="mt-4 text-center text-sm text-ink-muted">
                    Already have an account?{" "}
                    <Link
                      to="/login"
                      state={{ from: location }}
                      className="font-semibold text-primary hover:underline"
                    >
                      Log in
                    </Link>
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Enrollment Status */}
          {hasFullAccess && (
            <p className="mt-5 rounded-lg bg-green-50 p-3 text-sm font-medium text-green-700">
              You are enrolled in this course. Full access is active.
            </p>
          )}

          {/* Payment Error */}
          {paymentError && (
            <p
              className="mt-4 whitespace-pre-line text-sm text-red-600"
              role="alert"
              aria-live="assertive"
            >
              {paymentError}
            </p>
          )}

          {/* Payment Success */}
          {paymentMessage && (
            <p
              className="mt-4 text-sm text-green-700"
              role="status"
              aria-live="polite"
            >
              {paymentMessage}
            </p>
          )}

          {/* Course Information */}
          <div className="mt-5 divide-y divide-line border-y border-line text-sm">

            {course.duration_minutes > 0 && (
              <div className="flex items-center justify-between gap-3 py-3">
                <span className="text-ink-muted">Duration</span>
                <span className="text-right font-medium">
                  {formatDuration(course.duration_minutes)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 py-3">
              <span className="text-ink-muted">Modules</span>
              <span className="font-medium">
                {modules.length}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 py-3">
              <span className="text-ink-muted">Lessons</span>
              <span className="font-medium">
                {totalLessons}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 py-3">
              <span className="text-ink-muted">Level</span>
              <span className="font-medium capitalize">
                {course.level}
              </span>
            </div>
          </div>

          <p className="mt-5 text-sm leading-6 text-ink-muted">
            Explore the complete course curriculum and lesson previews.
            Enrolled students can access all lessons in the course.
          </p>

          <Link
            to="/courses"
            className="btn-outline mt-5 flex w-full justify-center text-center"
          >
            Explore All Courses
          </Link>
        </aside>
      </div>
    </main>
  );
}
