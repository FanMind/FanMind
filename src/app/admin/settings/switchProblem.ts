import "server-only";

import { adminNumbers, featureSwitches, getSavedSwitches, getSwitchFileState, hasUnsavedSwitches, isFeatureKey, isFeatureOn, type SwitchFileProblem } from "@/lib/featureSwitches";
import { getLatestSwitchChanges } from "@/lib/operations";

export type SwitchProblem = SwitchFileProblem | "unsaved" | "on_again";

/**
 * After a restart only the history still knows what was once chosen. Until each
 * of these settings is saved again, the loss stays visible.
 */
export async function findSwitchProblem(): Promise<SwitchProblem | null> {
  const { problem } = getSwitchFileState();
  if (problem) return problem;
  if (hasUnsavedSwitches()) return "unsaved";
  const saved = getSavedSwitches() ?? {};
  const changes = await getLatestSwitchChanges();
  const lost = changes.some(({ setting }) =>
    (Object.hasOwn(featureSwitches, setting) || Object.hasOwn(adminNumbers, setting)) && !Object.hasOwn(saved, setting));
  // An "off" that could not be saved and ended with the restart.
  const onAgain = changes.some(({ setting, saved: kept }) => kept === false && isFeatureKey(setting) && isFeatureOn(setting));
  return onAgain ? "on_again" : lost ? "lost" : null;
}
