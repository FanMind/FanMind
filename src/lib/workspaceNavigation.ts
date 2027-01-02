import { type WorkspaceNavLink } from "@/components/WorkspaceShell";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { isPlatformAdminEmail } from "@/lib/admin";
import { isFeatureOn } from "@/lib/featureSwitches";
import { showUnfinished } from "@/lib/unfinishedFeatures";
import { wt } from "@/lib/workspaceCopy";

export type WorkspaceRouteKey =
  | "dashboard"
  | "fans"
  | "inbox"
  | "channels"
  | "reach"
  | "campaigns"
  | "onboarding"
  | "settings"
  | "aiUsage"
  | "referral"
  | "billing"
  | "top-fans"
  | "reactivation"
  | "followups"
  | "admin";

export function localizedWorkspaceHref(
  path: string,
  locale: FanMindLanguage,
): string {
  if (locale !== "en") return path;

  const url = new URL(path, "https://fanmind.invalid");
  url.searchParams.set("lang", "en");
  return `${url.pathname}${url.search}${url.hash}`;
}

export function getWorkspaceNavigationForUser(
  activeRoute: WorkspaceRouteKey,
  email: string | null | undefined,
  locale: FanMindLanguage = "de",
  dueFollowupCount = 0,
  workspaceRole: string | null | undefined = "owner",
) {
  return getWorkspaceNavigation(
    activeRoute,
    locale,
    dueFollowupCount,
    isPlatformAdminEmail(email),
    workspaceRole,
  );
}

export function getWorkspaceNavigation(
  activeRoute: WorkspaceRouteKey,
  locale: FanMindLanguage = "de",
  dueFollowupCount = 0,
  showAdminArea = false,
  workspaceRole: string | null | undefined = "owner",
): {
  mainNavigation: WorkspaceNavLink[];
  settingsNavigation: WorkspaceNavLink[];
  savedViews: WorkspaceNavLink[];
} {
  const showOwnerArea = workspaceRole?.trim().toLowerCase() === "owner";
  return {
    mainNavigation: [
      {
        label: wt(locale, "Dashboard"),
        href: "/dashboard",
        icon: "dashboard",
        active: activeRoute === "dashboard",
      },
      {
        label: wt(locale, "Fans"),
        href: "/fans",
        icon: "contacts",
        active: activeRoute === "fans",
      },
      {
        label: locale === "en" ? "Inbox" : "Posteingang",
        href: localizedWorkspaceHref("/inbox", locale),
        icon: "inbox",
        active: activeRoute === "inbox",
      },
      {
        label: "Follow-ups",
        href: "/followups",
        icon: "followups",
        active: activeRoute === "followups",
        badge: dueFollowupCount > 0 ? String(dueFollowupCount) : undefined,
      },
      ...(showOwnerArea
        ? [
            {
              label: wt(locale, "Onboarding"),
              href: "/onboarding",
              icon: "roadmap" as const,
              active: activeRoute === "onboarding",
            },
            {
              label: wt(locale, "Kanäle"),
              href: "/channels",
              icon: "channels" as const,
              active: activeRoute === "channels",
            },
          ]
        : []),
    ],
    settingsNavigation: [
      ...(showOwnerArea
        ? [
            {
              label:
                locale === "en" ? "Profile & account" : "Profil & Konto",
              href: "/settings/profile",
              icon: "profile" as const,
              active: activeRoute === "settings",
            },
          ]
        : []),
      ...(showAdminArea
        ? [
            {
              label: wt(locale, "Adminbereich"),
              href: "/admin/billing",
              icon: "admin" as const,
              active: activeRoute === "admin",
            },
          ]
        : []),
    ],
    savedViews: showOwnerArea
      ? [
          {
            label: wt(locale, "Top-Fans"),
            href: "/top-fans",
            icon: "topFans",
            active: activeRoute === "top-fans",
          },
          ...(isFeatureOn("campaigns")
            ? [
                {
                  label: wt(locale, "Kampagnen"),
                  href: "/campaigns",
                  icon: "campaigns" as const,
                  active: activeRoute === "campaigns",
                },
              ]
            : []),
          ...(isFeatureOn("ownAnalytics")
            ? [
                {
                  label: wt(locale, "Auswertungen"),
                  href: localizedWorkspaceHref("/reach", locale),
                  icon: "analytics" as const,
                  active: activeRoute === "reach",
                },
              ]
            : []),
          ...(showUnfinished.reactivationNavigation
            ? [
                {
                  label: wt(locale, "Reaktivierung"),
                  href: "/reactivation",
                  icon: "reactivation" as const,
                  active: activeRoute === "reactivation",
                },
              ]
            : []),
        ]
      : [],
  };
}
