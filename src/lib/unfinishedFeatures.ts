/**
 * Unfinished parts of the signed-in app that stay hidden until they really work.
 *
 * This is the only place to change: set an entry to true and the part is shown
 * again exactly as before. The code behind each entry is kept on purpose.
 */
export const showUnfinished: Record<
  | "activeFansKpi"
  | "campaignsKpi"
  | "reactivationKpi"
  | "reactivationNavigation"
  | "headerPeriodAndFilter"
  | "plannedChannels"
  | "plannedAddOns"
  | "workspaceSettingsPreview"
  | "referralProgram"
  | "insightsPermissions"
  | "telegramSend"
  | "ownAnalytics"
  | "fanLists"
  | "campaigns",
  boolean
> = {
  /** KPI card "Aktive Fans": fixed 0, nothing counts activity yet. */
  activeFansKpi: false,
  /** KPI card "Laufende Kampagnen": fixed 0, there are no campaigns. */
  campaignsKpi: false,
  /** KPI card "Reaktivierung": fixed 0, there are no reactivation cases. */
  reactivationKpi: false,
  /** Menu entry only, the address /reactivation still works. */
  reactivationNavigation: false,
  /** Header buttons "Letzte 30 Tage" and "Filter": always disabled. */
  headerPeriodAndFilter: false,
  /**
   * Channels without any connection code, their "Coming Soon" marks, the buttons that only note a wish,
   * the roadmap wording of the channels page and the contact list filters of channels that no contact uses.
   */
  plannedChannels: false,
  /** Add-ons on /settings/package that cannot be booked, and the note about them on /settings/ai-usage. */
  plannedAddOns: false,
  /** Card "Workspace-Einstellungen" on /settings and its header button: a note only, nothing can be edited there. */
  workspaceSettingsPreview: false,
  /** Referral section on /settings. The page /settings/referral and all data stay. */
  referralProgram: false,
  /**
   * Buttons "Insights freigeben" for Facebook and Instagram: they ask Meta for read_insights and
   * instagram_business_manage_insights, but FanMind does not read any statistics yet.
   */
  insightsPermissions: false,
  /** Box "Manuell über Telegram senden": FanMind sends nothing itself. Also needs FANMIND_ENABLE_TELEGRAM_SEND. */
  telegramSend: false,
  /** Page /reach with figures from the own fan data and its menu entry. Goes live after the launch; platform admins can look already. */
  ownAnalytics: false,
  /** Ready-made lists on /fans and tagging several fans at once. Goes live after the launch. */
  fanLists: false,
  /**
   * Page /campaigns and its menu entry. Goes live after the launch and needs the two tables of
   * supabase/controlled/workspace_campaigns.sql first. FanMind sends nothing.
   */
  campaigns: false,
};
