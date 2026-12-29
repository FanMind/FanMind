import { isPlatformAdminEmail } from "@/lib/admin";
import { isDailyAccessAllowed } from "@/lib/dailyAccessPolicy.mjs";
import type { SupabaseServerUser } from "@/lib/supabase/server";

// Server-side authorization for new Daily provisioning and checkout. The user
// must come from getSupabaseServerUser(), never from request input.
export function canBookDaily(user: SupabaseServerUser | null | undefined): boolean {
  return isDailyAccessAllowed({
    user,
    isPlatformAdmin: isPlatformAdminEmail(user?.email),
    allowedEmails: process.env.FANMIND_DAILY_TEST_EMAILS,
  });
}
