import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

function safeNext(next: string | null, origin: string): string {
  if (
    next &&
    next.startsWith("/") &&
    !next.startsWith("//") &&
    !/[\\\x00-\x1f\x7f]/.test(next)
  ) {
    try {
      if (new URL(next, origin).origin === origin) return next;
    } catch {
      // fall through to the default
    }
  }
  return "/learn";
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"), origin);

  if (code) {
    try {
      const supabase = await createServerSupabase();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(new URL(next, origin));
    } catch {
      // fall through to the error redirect
    }
  }
  return NextResponse.redirect(new URL("/login?error=callback", origin));
}
