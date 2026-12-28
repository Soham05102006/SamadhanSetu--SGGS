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

function applySecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=(self)");
  return res;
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
      const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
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

  const rawCookie = req.cookies.get("samadhan_session")?.value;
  if (!rawCookie) return applySecurityHeaders(NextResponse.next());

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

  if (!mustChange) return applySecurityHeaders(NextResponse.next());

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

  return applySecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/staff/:path*",
    "/field-staff/:path*",
    "/profile/:path*",
    "/api/:path*",
  ],
};
