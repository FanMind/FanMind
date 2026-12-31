import { NextRequest, NextResponse } from "next/server";

function configuredAppOrigin(): string | null {
  const raw = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "";
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

function requestOrigin(request: NextRequest): string {
  return request.nextUrl.origin;
}

export function getSafeAdminRedirectUrl(request: NextRequest, path: string): URL {
  // Never from Host or X-Forwarded-Host: the client controls those.
  const origin = configuredAppOrigin() ?? requestOrigin(request);
  return new URL(path, origin);
}

// A path beginning with "//" names another host when it is used as a redirect target.
function rejectProtocolRelative(url: URL): string | null {
  return url.pathname.startsWith("//") ? null : `${url.pathname}${url.search}${url.hash}`;
}

export function getSafeAdminRefererPath(request: NextRequest): string | null {
  const referer = request.headers.get("referer");
  if (!referer) return null;

  try {
    const refererUrl = new URL(referer);
    const allowedOrigins = new Set([getSafeAdminRedirectUrl(request, "/").origin, requestOrigin(request)]);
    if (!allowedOrigins.has(refererUrl.origin)) return null;
    return rejectProtocolRelative(refererUrl);
  } catch {
    if (!referer.startsWith("/")) return null;
    // Parse like a browser does, so "/\\host" and "/.//host" are caught as well.
    const base = "https://fanmind.invalid";
    const relativeUrl = new URL(referer, base);
    return relativeUrl.origin === base ? rejectProtocolRelative(relativeUrl) : null;
  }
}

export function redirectAdminHtml(request: NextRequest, path: string): NextResponse<unknown> | null {
  if (!request.headers.get("accept")?.includes("text/html")) return null;
  return NextResponse.redirect(getSafeAdminRedirectUrl(request, path), { status: 303 });
}
