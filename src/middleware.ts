import { NextRequest, NextResponse } from "next/server";

const ALLOWED_WHEN_MUST_CHANGE_PAGES = new Set([
  "/change-password",
  "/login",
  "/signup",
]);

const ALLOWED_WHEN_MUST_CHANGE_API_PREFIXES = [
  "/api/session",
  "/api/profile/password",
  "/api/meta",
];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    pathname === "/icon.png"
  ) {
    return NextResponse.next();
  }

  const rawCookie = req.cookies.get("samadhan_session")?.value;
  if (!rawCookie) return NextResponse.next();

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

  if (!mustChange) return NextResponse.next();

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

  return NextResponse.next();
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
