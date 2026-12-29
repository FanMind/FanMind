import "server-only";

import { unstable_rethrow } from "next/navigation";
import { manualSaveFailureCode } from "@/lib/manualEntry.mjs";

export type ManualSaveState = { ok: boolean; code: string } | null;

/**
 * Returns every failure to the form, so the entered text is not lost. Lives
 * outside the "use server" files because their exports are public endpoints.
 */
export async function runManualSave(
  failureCode: string,
  save: () => Promise<ManualSaveState>,
): Promise<ManualSaveState> {
  try {
    return await save();
  } catch (error) {
    unstable_rethrow(error);
    const code = manualSaveFailureCode(error, failureCode);
    console.error("Manuelles Speichern fehlgeschlagen.", { code });
    return { ok: false, code };
  }
}
