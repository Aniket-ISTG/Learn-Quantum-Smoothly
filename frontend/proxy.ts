import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PROTECTED = ["/learn", "/lab", "/code", "/challenges", "/dashboard", "/instructor", "/plan", "/skills", "/practice", "/classes"];
const AUTH_PAGES = ["/login", "/signup"];

function matches(pathname: string, prefixes: string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

function redirectTo(
  request: NextRequest,
  pathname: string,
  search: string,
  from?: NextResponse,
  headers: Record<string, string> = {}
): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = search;
  const res = NextResponse.redirect(url);
  from?.cookies.getAll().forEach((c) => res.cookies.set(c));
  Object.entries(headers).forEach(([k, v]) => res.headers.set(k, v));
  return res;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isProtected = matches(pathname, PROTECTED);
  const isAuthPage = matches(pathname, AUTH_PAGES);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    // Fail closed: protected routes need auth, and auth is not configured.
    if (isProtected) {
      return redirectTo(request, "/login", "?next=" + encodeURIComponent(pathname + search));
    }
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  let authHeaders: Record<string, string> = {};

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
        // Cache-Control: private, no-store etc. so a CDN never caches Set-Cookie.
        authHeaders = { ...authHeaders, ...headers };
        Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  let signedIn = false;
  try {
    const { data } = await supabase.auth.getClaims();
    signedIn = Boolean(data?.claims);
  } catch {
    signedIn = false;
  }

  if (isProtected && !signedIn) {
    return redirectTo(
      request,
      "/login",
      "?next=" + encodeURIComponent(pathname + search),
      response,
      authHeaders
    );
  }
  if (isAuthPage && signedIn) {
    return redirectTo(request, "/dashboard", "", response, authHeaders);
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
