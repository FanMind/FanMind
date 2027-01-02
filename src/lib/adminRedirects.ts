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

// Only a same-site path may be returned: it starts with exactly one "/".
function sitePath(url: URL): string | null {
  if (!url.pathname.startsWith("/") || url.pathname.startsWith("//")) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

export function getSafeAdminRefererPath(request: NextRequest): string | null {
  const referer = request.headers.get("referer");
  if (!referer || referer.startsWith("//")) return null;

  try {
    if (referer.startsWith("/")) {
      // Parse like a browser does, so "/\\host" and "/.//host" are caught as well.
      const base = "https://fanmind.invalid";
      const relativeUrl = new URL(referer, base);
      return relativeUrl.origin === base ? sitePath(relativeUrl) : null;
    }
    const refererUrl = new URL(referer);
    // "blob:https://host/..." reports the inner origin, so check the scheme too.
    if (refererUrl.protocol !== "https:" && refererUrl.protocol !== "http:") return null;
    const allowedOrigins = new Set([getSafeAdminRedirectUrl(request, "/").origin, requestOrigin(request)]);
    return allowedOrigins.has(refererUrl.origin) ? sitePath(refererUrl) : null;
  } catch {
    return null;
  }
}

/** The same page with the outcome, so that it can tell the admin. Replaces an older outcome. */
export function withAdminResult(path: string, name: "crm_access" | "history" | "result", value: string): string {
  const target = new URL(path, "https://fanmind.invalid");
  target.searchParams.set(name, value);
  return `${target.pathname}${target.search}${target.hash}`;
}

export function redirectAdminHtml(request: NextRequest, path: string): NextResponse<unknown> | null {
  if (!request.headers.get("accept")?.includes("text/html")) return null;
  return NextResponse.redirect(getSafeAdminRedirectUrl(request, path), { status: 303 });
}
