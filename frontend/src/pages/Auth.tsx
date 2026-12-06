import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { loginSchema, registerSchema } from "../features/auth/schemas";
import { authConfigured, supabase } from "../lib/supabase";
import { useAuth } from "../features/auth/AuthContext";
import { ErrorNote } from "../components/ui";

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="container-page max-w-md py-16"><h1 className="text-3xl">{title}</h1>
    {!authConfigured && <div className="mt-4"><ErrorNote message="Sign-in isn't configured yet. Add the Supabase URL and anon key to frontend/.env." /></div>}
    <div className="mt-6">{children}</div></div>;
}
const Field = ({ id, label, type = "text", error, reg }: any) => (
  <div><label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
    <input id={id} type={type} className="input" aria-invalid={!!error} {...reg} />{error && <p className="mt-1 text-xs text-danger">{error.message}</p>}</div>
);

export function Login() {
  const nav = useNavigate(); const { session } = useAuth(); const [err, setErr] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  if (session) return <Navigate to="/dashboard" replace />;
  return <Shell title="Log in">
    <form className="space-y-4" noValidate onSubmit={handleSubmit(async (v) => {
      setErr(null); const { error } = await supabase.auth.signInWithPassword(v);
      error ? setErr(error.message.includes("not confirmed") ? "Verify your email first. Check your inbox for the link." : "Email or password is incorrect.") : nav("/dashboard");
    })}>
      <Field id="email" label="Email" error={errors.email} reg={register("email")} />
      <Field id="password" label="Password" type="password" error={errors.password} reg={register("password")} />
      {err && <ErrorNote message={err} />}
      <button className="btn-primary w-full" disabled={isSubmitting}>Log in</button>
    </form>
    <p className="mt-4 flex justify-between text-sm"><Link className="text-primary" to="/forgot-password">Forgot password?</Link><Link className="text-primary" to="/register">Create account</Link></p>
  </Shell>;
}

export function Register() {
  const [err, setErr] = useState<string | null>(null); const [sent, setSent] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(registerSchema) });
  if (sent) return <Shell title="Check your email"><p className="text-ink-muted">We sent a verification link. Open it, then log in.</p></Shell>;
  return <Shell title="Create your account">
    <form className="space-y-4" noValidate onSubmit={handleSubmit(async (v) => {
      setErr(null);
      const { error } = await supabase.auth.signUp({ email: v.email, password: v.password, options: { data: { full_name: v.full_name }, emailRedirectTo: `${window.location.origin}/login` } });
      error ? setErr(error.message) : setSent(true);
    })}>
      <Field id="full_name" label="Full name" error={errors.full_name} reg={register("full_name")} />
      <Field id="email" label="Email" error={errors.email} reg={register("email")} />
      <Field id="password" label="Password" type="password" error={errors.password} reg={register("password")} />
      {err && <ErrorNote message={err} />}
      <button className="btn-primary w-full" disabled={isSubmitting}>Create account</button>
    </form>
    <p className="mt-4 text-sm">Already have an account? <Link className="text-primary" to="/login">Log in</Link></p>
  </Shell>;
}

export function ForgotPassword() {
  const [done, setDone] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(loginSchema.pick({ email: true })) });
  if (done) return <Shell title="Check your email"><p className="text-ink-muted">If an account exists for that address, a reset link is on its way.</p></Shell>;
  return <Shell title="Reset your password">
    <form className="space-y-4" noValidate onSubmit={handleSubmit(async (v) => {
      await supabase.auth.resetPasswordForEmail(v.email, { redirectTo: `${window.location.origin}/reset-password` }); setDone(true);
    })}>
      <Field id="email" label="Email" error={errors.email} reg={register("email")} />
      <button className="btn-primary w-full">Send reset link</button>
    </form>
  </Shell>;
}

export function ResetPassword() {
  const nav = useNavigate(); const [err, setErr] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(registerSchema.pick({ password: true })) });
  return <Shell title="Choose a new password">
    <form className="space-y-4" noValidate onSubmit={handleSubmit(async (v) => {
      const { error } = await supabase.auth.updateUser({ password: v.password }); error ? setErr(error.message) : nav("/dashboard");
    })}>
      <Field id="password" label="New password" type="password" error={errors.password} reg={register("password")} />
      {err && <ErrorNote message={err} />}
      <button className="btn-primary w-full">Save password</button>
    </form>
  </Shell>;
}
