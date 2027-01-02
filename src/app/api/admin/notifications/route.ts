import { NextResponse } from "next/server";
import { isPlatformAdminEmail } from "@/lib/admin";
import { getOpenWarningLevel, getRecentAdminNotifications, getUnreadAdminNotificationCount } from "@/lib/operations";
import { getSupabaseServerUser } from "@/lib/supabase/server";

export async function GET() {
  const { data } = await getSupabaseServerUser();
  if (!data.user) return NextResponse.json({ error: "authentication_required" }, { status: 401 });
  if (!isPlatformAdminEmail(data.user.email)) return NextResponse.json({ error: "platform_admin_required" }, { status: 403 });
  const [notifications, unread, openLevel] = await Promise.all([getRecentAdminNotifications(8), getUnreadAdminNotificationCount(), getOpenWarningLevel()]);
  const unavailable = Boolean(notifications.error ?? unread.error);
  return NextResponse.json(
    {
      notifications: notifications.data ?? [],
      unreadCount: unread.count,
      openLevel,
      error: unavailable ? "notifications_unavailable" : null,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
