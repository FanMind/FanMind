import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { scheduleInstagramTokenRefresh } = await import("./lib/instagramTokenRefreshPolicy.mjs");
  scheduleInstagramTokenRefresh(async () => {
    try {
      const { runInstagramTokenRefresh } = await import("./lib/instagramTokenRefresh");
      await runInstagramTokenRefresh();
    } catch {
      console.error("Instagram token refresh could not start", {
        code: "instagram_token_refresh_not_started",
      });
    }
  });
}

export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context,
) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.FANMIND_SERVER_ERROR_TRACKING_ENABLED !== "true") return;

  const { captureServerRequestError } = await import("./lib/serverErrorTelemetry");
  await captureServerRequestError(
    error,
    {
      path: request.path,
      method: request.method,
    },
    {
      routerKind: context.routerKind,
      routePath: context.routePath,
      routeType: context.routeType,
      renderSource: context.renderSource,
      revalidateReason: context.revalidateReason,
    },
  );
};
