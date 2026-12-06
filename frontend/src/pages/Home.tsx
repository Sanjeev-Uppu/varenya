
import { Link } from "react-router-dom";
import { Star } from "lucide-react";

import heroBgImage from "../assets/hero-bg-image.png";
import { CourseCard, Empty, Spinner } from "../components/ui";
import { useFetch } from "../lib/hooks";
import type { Course, Page, Section } from "../lib/api";

interface Testimonial {
  id: string;
  name: string;
  feedback: string;
  course_name: string;
  rating: number;
  avatar_url: string | null;
}

interface Faq {
  id: string;
  question: string;
  answer: string;
}

export default function Home() {
  const { data: sections } = useFetch<Section[]>("/content");

  const {
    data: courses,
    loading: coursesLoading,
  } = useFetch<Page<Course>>("/courses", { page_size: 2 });

  const { data: testimonials } = useFetch<Testimonial[]>("/testimonials");
  const { data: faqs } = useFetch<Faq[]>("/faqs");

  const hero =
    sections?.find((section) => section.key === "hero")?.content ?? {};

  const featuredCourses = courses?.items ?? [];

  return (
    <>
      {/* Hero Section */}
      <section className="relative isolate w-full overflow-hidden border-y border-line bg-primary text-white">
        {/* Background Image */}
        <img
          src={heroBgImage}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 -z-20 h-full w-full object-cover object-center"
        />

        {/* Burgundy Overlay */}
        <div
          className="absolute inset-0 -z-10 bg-primary/85"
          aria-hidden="true"
        />

        <div className="mx-auto grid min-h-[390px] w-full max-w-[1600px] grid-cols-1 items-center gap-8 px-6 py-12 sm:px-10 md:min-h-[420px] md:grid-cols-2 md:gap-12 md:px-12 lg:px-16 xl:px-20">
          {/* Left Content */}
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/80 sm:text-sm">
              Varenya Creators
            </p>

            <h1 className="mt-6 text-4xl font-bold leading-[1.1] sm:text-5xl lg:text-6xl">
              {hero.headline || (
                <>
                  The place to
                  <br />
                  learn, create
                  <br />
                  and grow.
                </>
              )}
            </h1>

            <p className="mt-5 max-w-xl text-base leading-7 text-white/85 lg:text-lg">
              {hero.subheadline ||
                "Build practical skills, explore new opportunities and grow your creative career with Varenya Creators."}
            </p>

            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to="/courses"
                className="inline-flex min-h-12 items-center justify-center rounded-md bg-bg px-6 py-3 text-sm font-semibold text-primary"
              >
                {hero.primary_cta || "Explore Courses"}
              </Link>

              <Link
                to="/about"
                className="inline-flex min-h-12 items-center justify-center rounded-md border border-white/70 px-6 py-3 text-sm font-semibold text-white"
              >
                {hero.secondary_cta || "Learn More"}
              </Link>
            </div>
          </div>

          {/* Right Content */}
          <div className="w-full max-w-xl md:ml-auto">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/75 sm:text-sm">
              Your creative journey starts here
            </p>

            <h2 className="mt-5 text-2xl font-semibold leading-snug sm:text-3xl lg:text-4xl">
              Learn something valuable. Create something meaningful.
            </h2>

            <p className="mt-4 max-w-lg text-sm leading-7 text-white/85 sm:text-base">
              Explore practical learning programs designed to help you
              develop real skills and turn your ideas into opportunities.
            </p>

            <div className="mt-7 border-t border-white/30 pt-5">
              <p className="text-sm font-medium">
                Learn
                <span className="px-2 text-white/60">/</span>
                Create
                <span className="px-2 text-white/60">/</span>
                Grow
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Courses */}
      <section className="container-page py-14 md:py-16">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-primary">
              Start Learning
            </p>

            <h2 className="mt-2 text-3xl font-bold">
              Featured Courses
            </h2>

            <p className="mt-3 max-w-xl text-sm leading-6 text-ink-muted">
              Explore our learning programs and develop skills that help you
              move forward.
            </p>
          </div>

          <Link
            to="/courses"
            className="w-fit text-sm font-semibold text-primary underline underline-offset-4"
          >
            View All Courses
          </Link>
        </div>

        <div className="mt-8">
          {coursesLoading ? (
            <div
              className="flex min-h-48 items-center justify-center"
              aria-label="Loading courses"
              aria-busy="true"
            >
              <Spinner />
            </div>
          ) : featuredCourses.length > 0 ? (
            <div className="grid gap-6 sm:grid-cols-2">
              {featuredCourses.map((course) => (
                <CourseCard key={course.id} course={course} />
              ))}
            </div>
          ) : (
            <Empty
              title="Courses are coming soon"
              hint="Published courses will appear here. Please check back soon."
            />
          )}
        </div>
      </section>

      {/* Testimonials */}
      {!!testimonials?.length && (
        <section
          id="testimonials"
          className="border-y border-line bg-surface py-14 md:py-16"
        >
          <div className="container-page">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold uppercase tracking-wider text-primary">
                Student Experiences
              </p>

              <h2 className="mt-2 text-3xl font-bold">
                What Our Students Say
              </h2>

              <p className="mt-3 text-sm leading-6 text-ink-muted">
                Discover how our learning programs are helping students
                develop their skills.
              </p>
            </div>

            <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {testimonials.map((testimonial) => {
                const rating = Math.max(
                  0,
                  Math.min(5, Math.floor(Number(testimonial.rating) || 0))
                );

                return (
                  <figure
                    key={testimonial.id}
                    className="flex h-full flex-col rounded-lg border border-line bg-bg p-6"
                  >
                    <div
                      className="flex gap-1"
                      aria-label={`${rating} out of 5 stars`}
                    >
                      {Array.from({ length: rating }).map((_, index) => (
                        <Star
                          key={index}
                          size={15}
                          aria-hidden="true"
                          className="fill-primary text-primary"
                        />
                      ))}
                    </div>

                    <blockquote className="mt-4 flex-1 text-sm leading-7">
                      {testimonial.feedback}
                    </blockquote>

                    <figcaption className="mt-6 flex items-center gap-3 border-t border-line pt-4">
                      {testimonial.avatar_url ? (
                        <img
                          src={testimonial.avatar_url}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="h-10 w-10 rounded-full object-cover"
                        />
                      ) : (
                        <div
                          className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary"
                          aria-hidden="true"
                        >
                          {testimonial.name?.charAt(0)?.toUpperCase() || "S"}
                        </div>
                      )}

                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {testimonial.name}
                        </p>

                        {testimonial.course_name && (
                          <p className="mt-1 truncate text-xs text-ink-muted">
                            {testimonial.course_name}
                          </p>
                        )}
                      </div>
                    </figcaption>
                  </figure>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Frequently Asked Questions */}
      {!!faqs?.length && (
        <section className="container-page py-14 md:py-16">
          <div className="mx-auto max-w-3xl">
            <div className="text-center">
              <p className="text-sm font-semibold uppercase tracking-wider text-primary">
                Need Help?
              </p>

              <h2 className="mt-2 text-3xl font-bold">
                Frequently Asked Questions
              </h2>

              <p className="mt-3 text-sm leading-6 text-ink-muted">
                Find answers to common questions about Varenya Creators.
              </p>
            </div>

            <div className="mt-8 divide-y divide-line border-y border-line">
              {faqs.map((faq) => (
                <details key={faq.id} className="py-5">
                  <summary className="cursor-pointer list-none font-semibold">
                    {faq.question}
                  </summary>

                  <p className="mt-3 text-sm leading-7 text-ink-muted">
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Final Call to Action */}
      <section className="border-t border-line bg-surface py-14 md:py-16">
        <div className="container-page text-center">
          <h2 className="text-3xl font-bold">
            Ready to Start Learning?
          </h2>

          <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-ink-muted">
            Explore our courses and take the next step towards building your
            skills and career.
          </p>

          <Link to="/courses" className="btn-primary mt-7 inline-flex">
            Explore All Courses
          </Link>
        </div>
      </section>
    </>
  );
}
