import { useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useLocation,
} from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";

import {
  loginSchema,
  registerSchema,
} from "../features/auth/schemas";

import {
  authConfigured,
  supabase,
} from "../lib/supabase";

import { api } from "../lib/api";
import { useAuth } from "../features/auth/AuthContext";
import { ErrorNote, Spinner } from "../components/ui";

// --------------------------------------------------
// USER PROFILE
// --------------------------------------------------

interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  roles: string[];
}

// --------------------------------------------------
// ROLE-BASED REDIRECTION
// --------------------------------------------------

async function getDashboardPath(): Promise<string> {
  const response = await api.get<UserProfile>("/me");

  const roles = response.data?.roles ?? [];

  if (roles.includes("admin") || roles.includes("super_admin")) {
    return "/admin";
  }

  return "/dashboard";
}

// --------------------------------------------------
// SAFE RETURN PATH
// --------------------------------------------------

function getReturnPath(state: unknown): string | null {
  if (!state || typeof state !== "object") {
    return null;
  }

  const from = (state as { from?: unknown }).from;

  if (
    typeof from === "string" &&
    from.startsWith("/") &&
    !from.startsWith("//")
  ) {
    return from;
  }

  if (from && typeof from === "object") {
    const location = from as {
      pathname?: string;
      search?: string;
      hash?: string;
    };

    if (
      location.pathname?.startsWith("/") &&
      !location.pathname.startsWith("//")
    ) {
      return `${location.pathname}${location.search ?? ""}${location.hash ?? ""}`;
    }
  }

  return null;
}

// --------------------------------------------------
// AUTHENTICATION SHELL
// --------------------------------------------------

function Shell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="container-page max-w-md py-16">
      <h1 className="text-3xl">{title}</h1>

      {!authConfigured && (
        <div className="mt-4">
          <ErrorNote message="Sign-in isn't configured yet. Add the Supabase URL and anon key to frontend/.env." />
        </div>
      )}

      <div className="mt-6">{children}</div>
    </div>
  );
}

// --------------------------------------------------
// FORM FIELD
// --------------------------------------------------

const Field = ({
  id,
  label,
  type = "text",
  error,
  reg,
}: any) => (
  <div>
    <label
      htmlFor={id}
      className="mb-1 block text-sm font-medium"
    >
      {label}
    </label>

    <input
      id={id}
      type={type}
      className="input"
      aria-invalid={!!error}
      {...reg}
    />

    {error && (
      <p className="mt-1 text-xs text-danger">
        {error.message}
      </p>
    )}
  </div>
);

// --------------------------------------------------
// LOGIN
// --------------------------------------------------

export function Login() {
  const nav = useNavigate();
  const location = useLocation();
  const { session } = useAuth();

  const returnPath = getReturnPath(location.state);

  const [err, setErr] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(false);

  const {
    register,
    handleSubmit,
    formState: {
      errors,
      isSubmitting,
    },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });

  // Redirect users who are already authenticated.
  useEffect(() => {
    if (!session) {
      return;
    }

    let active = true;

    async function redirectExistingUser() {
      setCheckingSession(true);
      setErr(null);

      try {
        const destination = await getDashboardPath();

        if (active) {
          nav(returnPath ?? destination, { replace: true });
        }
      } catch (error) {
        console.error(
          "Unable to determine authenticated user role:",
          error
        );

        if (active) {
          setErr(
            "Unable to load your account permissions. Please try again."
          );
          setCheckingSession(false);
        }
      }
    }

    void redirectExistingUser();

    return () => {
      active = false;
    };
  }, [session, nav, returnPath]);

  if (session && checkingSession) {
    return <Spinner />;
  }

  if (session) {
    return (
      <Shell title="Account verification">
        <ErrorNote
          message={
            err ||
            "Your account is already logged in."
          }
        />

        <button
          type="button"
          className="btn-primary mt-5 w-full"
          onClick={async () => {
            setErr(null);
            setCheckingSession(true);

            try {
              const destination = await getDashboardPath();

              nav(returnPath ?? destination, {
                replace: true,
              });
            } catch (error) {
              console.error(error);

              setErr(
                "Unable to verify your account. Please try again."
              );
            } finally {
              setCheckingSession(false);
            }
          }}
        >
          Try Again
        </button>
      </Shell>
    );
  }

  return (
    <Shell title="Log in">
      <form
        className="space-y-4"
        noValidate
        onSubmit={handleSubmit(async (v) => {
          setErr(null);

          try {
            const { data, error } =
              await supabase.auth.signInWithPassword({
                email: v.email,
                password: v.password,
              });

            if (error) {
              setErr(
                error.message.includes("not confirmed")
                  ? "Verify your email first. Check your inbox for the link."
                  : "Email or password is incorrect."
              );

              return;
            }

            if (!data.session) {
              setErr(
                "Unable to establish your login session. Please try again."
              );

              return;
            }

            // Fetch the authenticated user's role from the backend.
            const destination = await getDashboardPath();

            // Return to the requested page when available.
            nav(returnPath ?? destination, {
              replace: true,
            });
          } catch (error) {
            console.error("Login failed:", error);

            setErr(
              "Login succeeded, but we couldn't load your account permissions. Please try again."
            );
          }
        })}
      >
        <Field
          id="email"
          label="Email"
          error={errors.email}
          reg={register("email")}
        />

        <Field
          id="password"
          label="Password"
          type="password"
          error={errors.password}
          reg={register("password")}
        />

        {err && <ErrorNote message={err} />}

        <button
          type="submit"
          className="btn-primary w-full"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Logging in..." : "Log in"}
        </button>
      </form>

      <p className="mt-4 flex justify-between text-sm">
        <Link
          className="text-primary"
          to="/forgot-password"
        >
          Forgot password?
        </Link>

        <Link
          className="text-primary"
          to="/register"
        >
          Create account
        </Link>
      </p>
    </Shell>
  );
}

// --------------------------------------------------
// REGISTRATION
// --------------------------------------------------

export function Register() {
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const {
    register,
    handleSubmit,
    formState: {
      errors,
      isSubmitting,
    },
  } = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
  });

  if (sent) {
    return (
      <Shell title="Check your email">
        <p className="text-ink-muted">
          We sent a verification link. Open it, then log in.
        </p>
      </Shell>
    );
  }

  return (
    <Shell title="Create your account">
      <form
        className="space-y-4"
        noValidate
        onSubmit={handleSubmit(async (v) => {
          setErr(null);

          try {
            const { error } = await supabase.auth.signUp({
              email: v.email,
              password: v.password,
              options: {
                data: {
                  full_name: v.full_name,
                },
                emailRedirectTo: `${window.location.origin}/login`,
              },
            });

            if (error) {
              setErr(error.message);
            } else {
              setSent(true);
            }
          } catch (error) {
            console.error("Registration failed:", error);
            setErr("Unable to create your account. Please try again.");
          }
        })}
      >
        <Field
          id="full_name"
          label="Full name"
          error={errors.full_name}
          reg={register("full_name")}
        />

        <Field
          id="email"
          label="Email"
          error={errors.email}
          reg={register("email")}
        />

        <Field
          id="password"
          label="Password"
          type="password"
          error={errors.password}
          reg={register("password")}
        />

        {err && <ErrorNote message={err} />}

        <button
          type="submit"
          className="btn-primary w-full"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Creating account..." : "Create account"}
        </button>
      </form>

      <p className="mt-4 text-sm">
        Already have an account?{" "}
        <Link
          className="text-primary"
          to="/login"
        >
          Log in
        </Link>
      </p>
    </Shell>
  );
}

// --------------------------------------------------
// FORGOT PASSWORD
// --------------------------------------------------

export function ForgotPassword() {
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: {
      errors,
      isSubmitting,
    },
  } = useForm({
    resolver: zodResolver(
      loginSchema.pick({ email: true })
    ),
  });

  if (done) {
    return (
      <Shell title="Check your email">
        <p className="text-ink-muted">
          If an account exists for that address, a reset link is on its way.
        </p>

        <Link
          className="btn-primary mt-5 inline-block w-full text-center"
          to="/login"
        >
          Back to login
        </Link>
      </Shell>
    );
  }

  return (
    <Shell title="Reset your password">
      <form
        className="space-y-4"
        noValidate
        onSubmit={handleSubmit(async (v) => {
          setErr(null);

          try {
            const { error } =
              await supabase.auth.resetPasswordForEmail(
                v.email,
                {
                  redirectTo: `${window.location.origin}/reset-password`,
                }
              );

            if (error) {
              setErr(error.message);
              return;
            }

            setDone(true);
          } catch (error) {
            console.error("Password reset request failed:", error);
            setErr("Unable to send the reset link. Please try again.");
          }
        })}
      >
        <Field
          id="email"
          label="Email"
          error={errors.email}
          reg={register("email")}
        />

        {err && <ErrorNote message={err} />}

        <button
          type="submit"
          className="btn-primary w-full"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Sending..." : "Send reset link"}
        </button>
      </form>

      <p className="mt-4 text-sm">
        Remember your password?{" "}
        <Link
          className="text-primary"
          to="/login"
        >
          Log in
        </Link>
      </p>
    </Shell>
  );
}

// --------------------------------------------------
// RESET PASSWORD
// --------------------------------------------------

export function ResetPassword() {
  const nav = useNavigate();

  const [err, setErr] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const {
    register,
    handleSubmit,
    formState: {
      errors,
      isSubmitting,
    },
  } = useForm({
    resolver: zodResolver(
      registerSchema.pick({ password: true })
    ),
  });

  if (success) {
    return (
      <Shell title="Password updated">
        <p className="text-ink-muted">
          Your password has been successfully updated.
        </p>

        <button
          type="button"
          className="btn-primary mt-5 w-full"
          onClick={() => nav("/login", { replace: true })}
        >
          Continue to login
        </button>
      </Shell>
    );
  }

  return (
    <Shell title="Choose a new password">
      <form
        className="space-y-4"
        noValidate
        onSubmit={handleSubmit(async (v) => {
          setErr(null);

          try {
            const { error } =
              await supabase.auth.updateUser({
                password: v.password,
              });

            if (error) {
              setErr(error.message);
              return;
            }

            setSuccess(true);
          } catch (error) {
            console.error("Password reset failed:", error);

            setErr(
              "Unable to update your password. Please try again."
            );
          }
        })}
      >
        <Field
          id="password"
          label="New password"
          type="password"
          error={errors.password}
          reg={register("password")}
        />

        {err && <ErrorNote message={err} />}

        <button
          type="submit"
          className="btn-primary w-full"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Saving..." : "Save password"}
        </button>
      </form>

      <p className="mt-4 text-sm">
        <Link
          className="text-primary"
          to="/forgot-password"
        >
          Request another reset link
        </Link>
      </p>
    </Shell>
  );
}