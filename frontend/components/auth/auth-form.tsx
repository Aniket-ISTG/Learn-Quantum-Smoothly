"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { ErrorState } from "@/components/ui/states";
import { Icon } from "@/components/ui/icon";
import { getSupabase, isAuthConfigured } from "@/lib/supabase/client";

export function safeNext(raw: string | null): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  // Backslashes and control chars (tab, CR, LF) are normalised by URL parsing
  // into "//host", so reject them outright. Mirrors app/auth/callback/route.ts.
  if (/[\\\x00-\x1f\x7f]/.test(raw)) return null;
  try {
    const base = "http://localhost";
    return new URL(raw, base).origin === base ? raw : null;
  } catch {
    return null;
  }
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const callbackFailed = params.get("error") === "callback";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  const isLogin = mode === "login";
  const other = isLogin ? "/signup" : "/login";
  const otherHref = next ? `${other}?next=${encodeURIComponent(next)}` : other;

  function finish() {
    router.replace(next ?? "/learn");
    router.refresh();
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const supabase = getSupabase();
    if (!supabase) return;
    if (!isLogin && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    try {
      if (isLogin) {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) {
          setError(err.message);
          return;
        }
        finish();
      } else {
        const { data, error: err } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { name },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=/learn`,
          },
        });
        if (err) {
          setError(err.message);
          return;
        }
        if (data.session) finish();
        else setCheckEmail(true);
      }
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="bg-grid flex min-h-dvh items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <Link href="/" className="mb-6 inline-flex items-center gap-2 text-small text-fg-muted hover:text-fg">
          <Icon name="chevron-left" size={14} />
          Back to home
        </Link>
        {!isAuthConfigured ? (
          <ErrorState
            title="Sign-in is not configured"
            message="This deployment has no Supabase settings. Ask an administrator to set the sign-in environment variables."
          />
        ) : checkEmail ? (
          <div className="flex flex-col gap-3" role="status">
            <h1 className="text-h3 font-semibold text-fg">Check your email</h1>
            <p className="text-body text-fg-muted">
              We sent a confirmation link to <span className="text-fg">{email}</span>. Open it to finish creating
              your account.
            </p>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate={false}>
            <div>
              <h1 className="text-h3 font-semibold text-fg">{isLogin ? "Welcome back" : "Create your account"}</h1>
              <p className="mt-1 text-small text-fg-muted">
                {isLogin ? "Log in to continue learning." : "Save your progress across lessons, quizzes and challenges."}
              </p>
            </div>
            {callbackFailed && (
              <p role="alert" className="rounded-sm border border-warning/45 bg-warning/10 px-3 py-2 text-small text-fg">
                That confirmation link did not work or has expired. Try signing in, or sign up again.
              </p>
            )}
            {!isLogin && (
              <Field label="Name" htmlFor="name">
                <Input
                  id="name"
                  name="name"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>
            )}
            <Field label="Email" htmlFor="email">
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field
              label="Password"
              htmlFor="password"
              hint={isLogin ? undefined : "At least 8 characters."}
              error={error ?? undefined}
            >
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete={isLogin ? "current-password" : "new-password"}
                required
                minLength={isLogin ? undefined : 8}
                aria-invalid={error ? true : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            <Button type="submit" variant="primary" size="lg" loading={loading}>
              {isLogin ? "Log in" : "Create account"}
            </Button>
            {!isLogin && (
              <p className="text-caption text-fg-faint">Instructor access is granted by an administrator.</p>
            )}
            <p className="text-small text-fg-muted">
              {isLogin ? "New here? " : "Already have an account? "}
              <Link href={otherHref} className="text-accent hover:underline">
                {isLogin ? "Create an account" : "Log in"}
              </Link>
            </p>
          </form>
        )}
      </Card>
    </main>
  );
}
