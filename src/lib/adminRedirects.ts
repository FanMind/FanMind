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

export function getSafeAdminRefererPath(request: NextRequest): string | null {
  const referer = request.headers.get("referer");
  if (!referer) return null;

  try {
    const refererUrl = new URL(referer);
    const allowedOrigins = new Set([getSafeAdminRedirectUrl(request, "/").origin, requestOrigin(request)]);
    if (!allowedOrigins.has(refererUrl.origin)) return null;
    return `${refererUrl.pathname}${refererUrl.search}${refererUrl.hash}`;
  } catch {
    return referer.startsWith("/") && !referer.startsWith("//") ? referer : null;
  }
}

export function redirectAdminHtml(request: NextRequest, path: string): NextResponse<unknown> | null {
  if (!request.headers.get("accept")?.includes("text/html")) return null;
  return NextResponse.redirect(getSafeAdminRedirectUrl(request, path), { status: 303 });
}
