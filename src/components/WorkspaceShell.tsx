"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import dashboardStyles from "../app/dashboard/dashboard.module.css";
import sidebarStyles from "./WorkspaceSidebar.module.css";
import responsiveStyles from "./WorkspaceSidebarResponsive.module.css";
import { DocumentLanguage } from "./DocumentLanguage";
import { FanMindLogo } from "./FanMindLogo";
import { WorkspaceHelpLauncher } from "./WorkspaceHelpLauncher";
import {
  FanMindFunctionIcon,
  type FanMindFunctionIconKey,
} from "./FanMindFunctionIcon";
import { WorkspaceHeader, type WorkspaceHeaderProps } from "./WorkspaceHeader";
import { WorkspaceKpiStrip } from "./WorkspaceKpiStrip";
import { wt } from "@/lib/workspaceCopy";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import type { FollowupCompletionRate } from "@/lib/workspaceKpiStats";

export type WorkspaceNavLink = {
  label: string;
  href: string;
  icon: FanMindFunctionIconKey;
  active?: boolean;
  badge?: string;
  disabled?: boolean;
};

type WorkspaceShellProps = {
  workspaceName: string;
  userLabel: string;
  planLabel: string;
  planMeta: string;
  planStatus: string;
  mainNavigation: WorkspaceNavLink[];
  settingsNavigation: WorkspaceNavLink[];
  savedViews: WorkspaceNavLink[];
  header: WorkspaceHeaderProps;
  contactCount: number;
  openFollowupCount?: number;
  followupCompletionRate?: FollowupCompletionRate | null;
  showStats?: boolean;
  logoutAction: () => Promise<void>;
  profileHref?: string;
  locale?: FanMindLanguage;
  children: ReactNode;
};

function getInitials(nameOrEmail?: string): string {
  const fallback = "FM";

  if (!nameOrEmail) {
    return fallback;
  }

  const parts = nameOrEmail
    .replace(/@.*/, "")
    .split(/[.\s_-]+/)
    .filter(Boolean);

  if (parts.length === 0) {
    return fallback;
  }

  return (
    parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || fallback
  );
}

function isHiddenProductNavigationItem(item: WorkspaceNavLink): boolean {
  const normalizedLabel = item.label.toLowerCase();
  const normalizedHref = item.href.toLowerCase();

  return (
    normalizedLabel.includes("onboarding") ||
    normalizedHref.includes("/onboarding") ||
    normalizedLabel.includes("agent") ||
    normalizedHref.includes("/agent")
  );
}

function SidebarItem({
  item,
  collapsed = false,
}: {
  item: WorkspaceNavLink;
  collapsed?: boolean;
}) {
  const { label, icon, active = false, badge, disabled = false, href } = item;
  const badgeKind = badge && /^\d+$/u.test(badge) ? "count" : "status";
  const itemClassName = `${active ? sidebarStyles.navItemActive : sidebarStyles.navItem} ${
    collapsed ? sidebarStyles.navItemCollapsed : ""
  }`;

  return (
    <a
      aria-disabled={disabled || undefined}
      aria-label={collapsed ? label : undefined}
      className={itemClassName}
      href={href}
      title={collapsed ? label : undefined}
      tabIndex={disabled ? -1 : undefined}
      data-sidebar-link={label}
    >
      <span className={sidebarStyles.navItemLead}>
        <span className={sidebarStyles.navIconSlot} aria-hidden="true">
          <FanMindFunctionIcon name={icon} />
        </span>
        <span className={sidebarStyles.navItemLabel}>{label}</span>
      </span>
      {badge ? (
        <small
          className={sidebarStyles.navItemBadge}
          data-badge-kind={badgeKind}
          aria-label={`${label}: ${badge}`}
        >
          {badge}
        </small>
      ) : null}
    </a>
  );
}

const SIDEBAR_STORAGE_KEY = "fanmind_sidebar_collapsed";
// Same limit as the overlay rules in WorkspaceSidebarResponsive.module.css.
const NARROW_VIEWPORT_QUERY = "(max-width: 960px)";
// Same limit as the menu bar rules in WorkspaceSidebar.module.css.
const PHONE_VIEWPORT_QUERY = "(max-width: 720px)";

/** `null` on the server and while React hydrates. */
function useViewport(media: string): boolean | null {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const query = window.matchMedia(media);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    [media],
  );
  return useSyncExternalStore<boolean | null>(
    subscribe,
    () => window.matchMedia(media).matches,
    () => null,
  );
}

function subscribeToNothing(): () => void {
  return () => {};
}

/**
 * The server knows neither the viewport nor localStorage. React therefore
 * hydrates with `isNarrow === null` and switches before the next paint; until
 * then the "initial" CSS classes keep the content free on narrow viewports.
 * There the sidebar covers the content, so it always starts collapsed and
 * opening it is never saved. The saved choice applies to wide viewports only.
 * On phones the collapsed sidebar is a bar with a menu button above the content.
 */
function useSidebarState() {
  const isNarrow = useViewport(NARROW_VIEWPORT_QUERY);
  const isPhone = useViewport(PHONE_VIEWPORT_QUERY);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const savedCollapsed = useSyncExternalStore(
    subscribeToNothing,
    () => localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true",
    () => false,
  );
  const [wideCollapsed, setWideCollapsed] = useState<boolean | null>(null);
  const [narrowCollapsed, setNarrowCollapsed] = useState<boolean | null>(null);
  const sidebarCollapsed = isNarrow
    ? (narrowCollapsed ?? true)
    : (wideCollapsed ?? savedCollapsed);

  const overlayOpen = Boolean(isNarrow) && !sidebarCollapsed;
  useEffect(() => {
    if (!overlayOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setNarrowCollapsed(true);
      toggleRef.current?.focus();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [overlayOpen]);

  function toggleSidebar() {
    const next = !sidebarCollapsed;
    if (isNarrow) {
      setNarrowCollapsed(next);
      return;
    }
    localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
    setWideCollapsed(next);
  }

  return {
    isPhone: isPhone === true,
    toggleRef,
    sidebarCollapsed,
    toggleSidebar,
    sidebarHydrated: isNarrow !== null,
    sidebarInitial: wideCollapsed === null && narrowCollapsed === null,
  };
}

export function WorkspaceShell({
  workspaceName,
  userLabel,
  mainNavigation,
  settingsNavigation,
  savedViews,
  header,
  contactCount,
  openFollowupCount = 0,
  followupCompletionRate,
  showStats = true,
  logoutAction,
  profileHref = "/settings/profile",
  children,
  locale = "de",
}: WorkspaceShellProps) {
  const { isPhone, toggleRef, sidebarCollapsed, toggleSidebar, sidebarHydrated, sidebarInitial } =
    useSidebarState();

  const visibleMainNavigation = mainNavigation.filter(
    (item) => !isHiddenProductNavigationItem(item),
  );
  const visibleSettingsNavigation = settingsNavigation.filter(
    (item) => !isHiddenProductNavigationItem(item),
  );
  const visibleSavedViews = savedViews.filter(
    (item) => !isHiddenProductNavigationItem(item),
  );
  const toggleLabel = isPhone
    ? wt(locale, sidebarCollapsed ? "Menü" : "Menü schließen")
    : sidebarCollapsed
      ? wt(locale, "Sidebar ausklappen")
      : wt(locale, "Sidebar einklappen");
  // The closed menu hides the counters of its entries, so the button shows them.
  const hiddenCounters = isPhone && sidebarCollapsed
    ? visibleMainNavigation.filter((item) => item.badge && /^\d+$/u.test(item.badge))
    : [];
  const logoutLabel = wt(locale, "Abmelden");

  return (
    <>
    <DocumentLanguage language={locale} />
    <div
      className={`${dashboardStyles.dashboardShell} ${responsiveStyles.shell} ${
        sidebarCollapsed
          ? `${dashboardStyles.dashboardShellCollapsed} ${responsiveStyles.shellCollapsed}`
          : ""
      } ${sidebarInitial ? responsiveStyles.shellInitial : ""}`}
      data-sidebar-state={sidebarCollapsed ? "collapsed" : "expanded"}
    >
      <aside
        className={`${sidebarStyles.sidebar} ${responsiveStyles.sidebarSurface} ${
          sidebarCollapsed ? sidebarStyles.sidebarCollapsed : ""
        } ${sidebarInitial ? sidebarStyles.sidebarInitial : ""}`}
        aria-label="FanMind Navigation"
      >
        <div className={sidebarStyles.sidebarTop}>
          <div className={sidebarStyles.brandSlot}>
            <div
              className={sidebarStyles.brandExpanded}
              aria-hidden={sidebarCollapsed}
            >
              <FanMindLogo
                href={sidebarCollapsed ? undefined : "/dashboard"}
                ariaLabel="FanMind Dashboard"
                subtitle="Multi-Channel CRM"
              />
            </div>
            <a
              className={sidebarStyles.brandCollapsed}
              aria-label="FanMind Dashboard"
              aria-hidden={sidebarHydrated ? !sidebarCollapsed : undefined}
              href="/dashboard"
              tabIndex={sidebarHydrated && !sidebarCollapsed ? -1 : undefined}
              title="FanMind"
            >
              <Image
                alt=""
                className={sidebarStyles.brandAvatar}
                height={48}
                priority
                src="/assets/fanmind-social-avatar.png"
                width={48}
              />
            </a>
          </div>

          <button
            type="button"
            ref={toggleRef}
            className={`${sidebarStyles.sidebarToggle} ${
              sidebarHydrated ? "" : sidebarStyles.sidebarTogglePending
            }`}
            onClick={toggleSidebar}
            aria-controls="fanmind-workspace-navigation"
            aria-expanded={!sidebarCollapsed}
            aria-label={[toggleLabel, ...hiddenCounters.map((item) => `${item.label}: ${item.badge}`)].join(", ")}
            title={isPhone ? undefined : toggleLabel}
          >
            <span className={sidebarStyles.sidebarToggleIcon} aria-hidden="true">
              {isPhone ? (sidebarCollapsed ? "☰" : "✕") : sidebarCollapsed ? "→" : "←"}
            </span>
            <span className={sidebarStyles.sidebarToggleLabel}>{toggleLabel}</span>
            {hiddenCounters.map((item) => (
              <small key={item.label} className={sidebarStyles.navItemBadge} data-badge-kind="count">{item.badge}</small>
            ))}
          </button>
        </div>

        <div
          className={sidebarStyles.sidebarScrollArea}
          id="fanmind-workspace-navigation"
        >
          <nav
            className={sidebarStyles.navList}
            aria-label={wt(locale, "Hauptnavigation")}
          >
            <span
              className={sidebarStyles.navSectionLabel}
              aria-hidden={sidebarCollapsed}
            >
              {wt(locale, "Navigation")}
            </span>
            {visibleMainNavigation.map((item) => (
              <SidebarItem
                key={item.label}
                item={item}
                collapsed={sidebarCollapsed}
              />
            ))}
          </nav>

          <nav
            className={sidebarStyles.navList}
            aria-label="Workspace Navigation"
          >
            <span
              className={sidebarStyles.navSectionLabel}
              aria-hidden={sidebarCollapsed}
            >
              {wt(locale, "Workspace")}
            </span>
            {visibleSettingsNavigation.map((item) => (
              <SidebarItem
                key={item.label}
                item={item}
                collapsed={sidebarCollapsed}
              />
            ))}
          </nav>

          <section
            className={`${sidebarStyles.navList} ${sidebarStyles.savedViews}`}
            aria-label={wt(locale, "Gespeicherte Ansichten")}
          >
            <span
              className={sidebarStyles.navSectionLabel}
              aria-hidden={sidebarCollapsed}
            >
              {wt(locale, "Gespeicherte Ansichten")}
            </span>
            {visibleSavedViews.map((item) => (
              <SidebarItem
                key={item.label}
                item={item}
                collapsed={sidebarCollapsed}
              />
            ))}
          </section>
        </div>

        <div className={sidebarStyles.sidebarFooter}>
          <a
            className={`${sidebarStyles.userMiniCard} ${
              sidebarCollapsed ? sidebarStyles.userMiniCardCollapsed : ""
            }`}
            aria-label={wt(locale, "Nutzerprofil öffnen")}
            href={profileHref}
            title={sidebarCollapsed ? `${userLabel} (${workspaceName})` : undefined}
          >
            <div className={sidebarStyles.avatarMark}>{getInitials(userLabel)}</div>
            <div className={sidebarStyles.userMiniCardCopy} aria-hidden={sidebarCollapsed}>
              <span>{wt(locale, "Nutzerkarte")}</span>
              <strong>{userLabel}</strong>
              <p>{workspaceName}</p>
            </div>
          </a>
          <form action={logoutAction} className={sidebarStyles.logoutForm}>
            <button
              type="submit"
              className={`${sidebarStyles.logoutButton} ${
                sidebarCollapsed ? sidebarStyles.logoutButtonCollapsed : ""
              }`}
              aria-label={logoutLabel}
              title={sidebarCollapsed ? logoutLabel : undefined}
            >
              <span className={sidebarStyles.logoutIcon}>
                <FanMindFunctionIcon name="logout" />
              </span>
              <span className={sidebarStyles.logoutLabel}>{logoutLabel}</span>
            </button>
          </form>
        </div>
      </aside>

      <div
        className={`${dashboardStyles.dashboardContent} ${dashboardStyles.dashboardContentStart} ${responsiveStyles.content}`}
        inert={isPhone && !sidebarCollapsed}
      >
        <WorkspaceHeader {...header} locale={locale} />
        <div className={dashboardStyles.dashboardScrollArea}>
          {showStats ? (
            <WorkspaceKpiStrip
              contactCount={contactCount}
              openFollowupCount={openFollowupCount}
              followupCompletionRate={followupCompletionRate}
              locale={locale}
            />
          ) : null}
          {children}
        </div>
      </div>
      {process.env.NEXT_PUBLIC_FANMIND_INAPP_HELP_ENABLED === "true" ? <WorkspaceHelpLauncher locale={locale} showFirstSteps={mainNavigation?.some((item) => item.href === "/onboarding")} /> : null}
    </div>
    </>
  );
}
