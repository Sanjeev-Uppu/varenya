
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";

import { contactSchema } from "../features/auth/schemas";
import { api, errorMessage, type Section } from "../lib/api";
import { useFetch } from "../lib/hooks";
import { ErrorNote } from "../components/ui";

type F = z.infer<typeof contactSchema>;

export default function Contact() {
  const { data } = useFetch<Section[]>("/content");

  const info =
    data?.find((section) => section.key === "contact_info")?.content ?? {};

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<F>({
    resolver: zodResolver(contactSchema),
  });

  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const onSubmit = async (values: F) => {
    setErr(null);

    try {
      await api.post("/contact", { ...values, website: "" });
      setDone(true);
      reset();
    } catch (error) {
      setErr(errorMessage(error));
    }
  };

  const inputClass =
    "w-full border border-line bg-bg px-3 py-2.5 text-sm text-ink outline-none focus:border-primary";

  const field = (
    name: keyof F,
    label: string,
    multiline = false
  ) => (
    <div>
      <label
        htmlFor={name}
        className="mb-1.5 block text-sm font-medium text-ink"
      >
        {label}
      </label>

      {multiline ? (
        <textarea
          id={name}
          rows={4}
          placeholder="Write your message..."
          className={`${inputClass} resize-y`}
          aria-invalid={!!errors[name]}
          {...register(name)}
        />
      ) : (
        <input
          id={name}
          type={name === "email" ? "email" : "text"}
          placeholder={
            name === "name"
              ? "Your name"
              : name === "email"
                ? "you@example.com"
                : "How can we help?"
          }
          className={inputClass}
          aria-invalid={!!errors[name]}
          {...register(name)}
        />
      )}

      {errors[name] && (
        <p className="mt-1 text-xs text-danger">
          {errors[name]?.message}
        </p>
      )}
    </div>
  );

  const socials = Object.entries(info.socials ?? {});

  return (
    <main className="container-page py-10 md:py-14">
      <div className="mx-auto grid max-w-5xl gap-10 md:grid-cols-[minmax(0,1fr)_260px] md:gap-14">

        {/* Contact Form */}
        <section className="max-w-xl">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
            Varenya Creators
          </p>

          <h1 className="mt-3 font-display text-3xl text-ink sm:text-4xl">
            Contact us
          </h1>

          <p className="mt-3 max-w-md text-sm leading-6 text-ink-muted">
            Have a question or collaboration idea? Send us a message.
          </p>

          {done ? (
            <div
              role="status"
              className="mt-7 border-l-2 border-primary bg-primary-soft px-5 py-4"
            >
              <h2 className="text-sm font-semibold text-ink">
                Message sent successfully
              </h2>

              <p className="mt-1 text-sm leading-6 text-ink-muted">
                Thank you for reaching out. We'll get back to you by email.
              </p>

              <button
                type="button"
                onClick={() => setDone(false)}
                className="mt-4 text-sm font-semibold text-primary underline underline-offset-4"
              >
                Send another message
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit(onSubmit)}
              className="mt-7 max-w-md space-y-4"
              noValidate
            >
              <div className="grid gap-4 sm:grid-cols-2">
                {field("name", "Name")}
                {field("email", "Email")}
              </div>

              {field("subject", "Subject")}
              {field("message", "Message", true)}

              {err && <ErrorNote message={err} />}

              <button
                type="submit"
                disabled={isSubmitting}
                className="btn-primary min-w-36"
              >
                {isSubmitting ? "Sending..." : "Send message"}
              </button>
            </form>
          )}
        </section>

        {/* Contact Information */}
        <aside className="h-fit bg-primary px-6 py-7 text-white">
          <p className="text-xs font-semibold uppercase tracking-[0.15em] text-white/65">
            Get in touch
          </p>

          <h2 className="mt-3 font-display text-2xl">
            Let's connect.
          </h2>

          <div className="mt-7 space-y-5">
            {info.email && (
              <div>
                <p className="text-xs text-white/60">Email</p>
                <a
                  href={`mailto:${info.email}`}
                  className="mt-1 block break-all text-sm text-white"
                >
                  {info.email}
                </a>
              </div>
            )}

            {info.phone && (
              <div>
                <p className="text-xs text-white/60">Phone</p>
                <a
                  href={`tel:${String(info.phone).replace(/[^\d+]/g, "")}`}
                  className="mt-1 block text-sm text-white"
                >
                  {info.phone}
                </a>
              </div>
            )}

            {info.address && (
              <div>
                <p className="text-xs text-white/60">Address</p>
                <p className="mt-1 whitespace-pre-line text-sm leading-6 text-white">
                  {info.address}
                </p>
              </div>
            )}
          </div>

          {socials.length > 0 && (
            <div className="mt-7 border-t border-white/20 pt-5">
              <p className="text-xs text-white/60">Follow us</p>

              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
                {socials.map(([name, url]) => (
                  <a
                    key={name}
                    href={String(url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-white underline underline-offset-4"
                  >
                    {name}
                  </a>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
