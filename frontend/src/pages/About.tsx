
import { Link } from "react-router-dom";
import { useFetch } from "../lib/hooks";
import type { Section } from "../lib/api";

const defaultContent = {
  who_we_are:
    "Varenya Creators is a learning platform focused on content creation and digital skills. We help aspiring creators turn their interests into practical knowledge.",

  mission:
    "To make creative and digital learning simple, practical and accessible to everyone.",

  vision:
    "To build a community of confident creators who learn, create and grow.",

  what_we_do:
    "We focus on content creation, digital marketing and creative skills that can be applied in the real world.",
};

export default function About() {
  const { data } = useFetch<Section[]>("/content");

  const cms =
    data?.find((section) => section.key === "about")?.content ?? {};

  const content = {
    who_we_are:
      typeof cms.who_we_are === "string" && cms.who_we_are.trim()
        ? cms.who_we_are
        : defaultContent.who_we_are,

    mission:
      typeof cms.mission === "string" && cms.mission.trim()
        ? cms.mission
        : defaultContent.mission,

    vision:
      typeof cms.vision === "string" && cms.vision.trim()
        ? cms.vision
        : defaultContent.vision,

    what_we_do:
      typeof cms.what_we_do === "string" && cms.what_we_do.trim()
        ? cms.what_we_do
        : defaultContent.what_we_do,
  };

  return (
    <main>
      {/* About Content */}
      <section className="container-page py-14 md:py-16">
        <div className="grid gap-10 md:grid-cols-2 md:gap-16">
          {/* Who We Are */}
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-primary">
              Who We Are
            </p>

            <h1 className="mt-3 font-display text-3xl font-semibold">
              Varenya Creators
            </h1>

            <p className="mt-5 text-base leading-8 text-ink-muted">
              {content.who_we_are}
            </p>

            <p className="mt-4 text-base leading-8 text-ink-muted">
              {content.what_we_do}
            </p>
          </div>

          {/* Mission and Vision */}
          <div className="flex flex-col justify-center gap-8">
            <section className="border-b border-line pb-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Our Mission
              </p>

              <h2 className="mt-2 font-display text-xl font-semibold">
                Make learning practical.
              </h2>

              <p className="mt-2 text-sm leading-7 text-ink-muted">
                {content.mission}
              </p>
            </section>

            <section>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Our Vision
              </p>

              <h2 className="mt-2 font-display text-xl font-semibold">
                Inspire creative growth.
              </h2>

              <p className="mt-2 text-sm leading-7 text-ink-muted">
                {content.vision}
              </p>
            </section>
          </div>
        </div>
      </section>

      {/* Founder */}
      <section className="border-y border-line bg-primary text-white">
        <div className="container-page py-10 md:py-12">
          <div className="grid gap-6 md:grid-cols-[220px_minmax(0,1fr)] md:gap-14">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-white/80">
                The Founder
              </p>

              <h2 className="mt-4 font-display text-2xl font-semibold leading-tight">
                Srinivas
                <br />
                Nannuri
              </h2>

              <p className="mt-2 text-base text-white/75">
                Founder, Varenya
                <br className="hidden md:block" />
                Creators
              </p>
            </div>

            <div className="max-w-3xl">
              <p className="text-base leading-8 text-white/85">
                A digital content creator and the creator behind Team Tigers
                TV. Varenya Creators brings his interest in content creation
                and digital media into a practical learning platform.
              </p>

              <a
                href="https://www.instagram.com/team_tigers_tv/"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex text-base font-medium text-white underline underline-offset-4"
              >
                Follow Team Tigers TV
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="container-page py-12 md:py-14">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Start Your Journey
            </p>

            <h2 className="mt-2 font-display text-2xl font-semibold sm:text-3xl">
              Learn. Create. Grow.
            </h2>

            <p className="mt-2 text-sm leading-7 text-ink-muted">
              Develop practical skills and take your next step forward.
            </p>
          </div>

          <Link to="/courses" className="btn-primary inline-flex w-fit">
            Explore Courses
          </Link>
        </div>
      </section>
    </main>
  );
}
