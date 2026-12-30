import { NextRequest, NextResponse } from "next/server";

const ALLOWED_WHEN_MUST_CHANGE_PAGES = new Set([
  "/change-password",
  "/forgot-password",
  "/login",
  "/signup",
]);

const ALLOWED_WHEN_MUST_CHANGE_API_PREFIXES = [
  "/api/session",
  "/api/profile/password",
  "/api/auth/forgot-password",
  "/api/meta",
];

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function applySecurityHeaders(res: NextResponse, noStore = false): NextResponse {
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=(self)");
  if (noStore) {
    res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.headers.set("Pragma", "no-cache");
  }
  return res;
}

function isProtectedPagePath(pathname: string): boolean {
  return (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/staff") ||
    pathname.startsWith("/field-staff") ||
    pathname.startsWith("/profile") ||
    pathname.startsWith("/citizen/profile")
  );
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    pathname === "/icon.png"
  ) {
    return NextResponse.next();
  }

  // CSRF Origin check on state-changing API requests
  if (pathname.startsWith("/api/") && MUTATING_METHODS.has(req.method.toUpperCase())) {
    const origin = req.headers.get("origin");
    if (origin) {
      const rawHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
      const host = rawHost?.split(",")[0]?.trim() || "";
      const allowedExtra = (process.env.ALLOWED_ORIGINS || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      let originHost = "";
      try {
        originHost = new URL(origin).host;
      } catch {
        originHost = "";
      }
      const sameHost = Boolean(host && originHost && originHost.toLowerCase() === host.toLowerCase());
      const inAllowlist = allowedExtra.includes(origin);
      if (!sameHost && !inAllowlist) {
        return applySecurityHeaders(
          NextResponse.json({ error: "Forbidden: cross-origin state change rejected." }, { status: 403 })
        );
      }
    }
  }

  const protectedPage = isProtectedPagePath(pathname);
  const rawCookie = req.cookies.get("samadhan_session")?.value;
  if (!rawCookie) {
    if (protectedPage) {
      const url = req.nextUrl.clone();
      url.pathname = "/";
      return applySecurityHeaders(NextResponse.redirect(url), true);
    }
    return applySecurityHeaders(NextResponse.next(), pathname.startsWith("/api/"));
  }

  let mustChange = false;
  try {
    const decoded = decodeURIComponent(rawCookie);
    const dotIdx = decoded.indexOf(".");
    const jsonStr =
      dotIdx > 0 && !decoded.startsWith("{")
        ? Buffer.from(decoded.slice(0, dotIdx), "base64url").toString("utf8")
        : decoded;
    const parsed = JSON.parse(jsonStr) as {
      mustChangePassword?: boolean;
      userId?: string | null;
    };
    mustChange = Boolean(parsed?.userId && parsed?.mustChangePassword);
  } catch {
    return NextResponse.next();
  }

  if (!mustChange) return applySecurityHeaders(NextResponse.next(), protectedPage || pathname.startsWith("/api/"));

  if (pathname.startsWith("/api/")) {
    const allowedApi = ALLOWED_WHEN_MUST_CHANGE_API_PREFIXES.some((p) =>
      pathname.startsWith(p)
    );
    if (allowedApi) return NextResponse.next();
    return NextResponse.json(
      {
        error:
          "MUST_CHANGE_PASSWORD: You must change your temporary password before accessing protected endpoints.",
      },
      { status: 403 }
    );
  }

  if (ALLOWED_WHEN_MUST_CHANGE_PAGES.has(pathname)) {
    return NextResponse.next();
  }

  if (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/staff") ||
    pathname.startsWith("/field-staff") ||
    pathname.startsWith("/profile")
  ) {
    const url = req.nextUrl.clone();
    url.pathname = "/change-password";
    return NextResponse.redirect(url);
  }

  return applySecurityHeaders(NextResponse.next(), protectedPage || pathname.startsWith("/api/"));
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/staff/:path*",
    "/field-staff/:path*",
    "/profile/:path*",
    "/citizen/profile/:path*",
    "/api/:path*",
  ],
};
