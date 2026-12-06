
const testimonials = [
  {
    name: "Priya Sharma",
    role: "Content Creator",
    initials: "PS",
    text: "The practical approach and clear explanations made learning content creation much easier.",
  },
  {
    name: "Rahul Verma",
    role: "Digital Marketing Learner",
    initials: "RV",
    text: "Varenya gave me the right direction and confidence to start learning digital marketing.",
  },
  {
    name: "Ananya Reddy",
    role: "Aspiring Entrepreneur",
    initials: "AR",
    text: "The practical examples helped me understand concepts and apply them in real life.",
  },
  {
    name: "Karthik Kumar",
    role: "Student",
    initials: "KK",
    text: "The structured lessons helped me stay focused and improve my knowledge step by step.",
  },
  {
    name: "Sneha Patel",
    role: "Freelancer",
    initials: "SP",
    text: "The course content was easy to follow and helped me build useful professional skills.",
  },
  {
    name: "Arjun Rao",
    role: "Aspiring Creator",
    initials: "AR",
    text: "A practical learning experience for anyone looking to explore creativity and develop new skills.",
  },
];

export default function Testimonials() {
  return (
    <main className="container-page py-12 sm:py-14">
      {/* Section heading */}
      <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
            Testimonials
          </p>
          <h1 className="mt-2 text-3xl font-semibold text-ink">
            What our learners say
          </h1>
        </div>

        <p className="text-sm text-ink-muted">
          Experiences from our learning community
        </p>
      </div>

      {/* Testimonial cards */}
      <section
        id="student-stories"
        aria-label="Learner testimonials"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {testimonials.map((item) => (
          <article
            key={item.name}
            className="flex min-h-[190px] flex-col rounded-md border border-line bg-surface p-5"
          >
            <div className="flex items-center justify-between">
              <div
                className="flex gap-1 text-sm text-primary"
                aria-label="5 out of 5 stars"
              >
                {"★★★★★".split("").map((star, index) => (
                  <span key={index} aria-hidden="true">
                    {star}
                  </span>
                ))}
              </div>

              <span
                aria-hidden="true"
                className="font-serif text-3xl leading-none text-primary/30"
              >
                “
              </span>
            </div>

            <blockquote className="mt-3 flex-1 text-sm leading-6 text-ink-muted">
              {item.text}
            </blockquote>

            <div className="mt-5 flex items-center gap-3 border-t border-line pt-4">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary"
                aria-hidden="true"
              >
                {item.initials}
              </div>

              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold text-ink">
                  {item.name}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {item.role}
                </p>
              </div>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
