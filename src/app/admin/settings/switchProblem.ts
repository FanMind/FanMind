import "server-only";

import { adminNumbers, featureSwitches, getSavedSwitches, getSwitchFileState, hasUnsavedSwitches, type SwitchFileProblem } from "@/lib/featureSwitches";
import { getChangedSettings } from "@/lib/operations";

export type SwitchProblem = SwitchFileProblem | "unsaved";

/**
 * After a restart only the history still knows what was once chosen. Until each
 * of these settings is saved again, the loss stays visible.
 */
export async function findSwitchProblem(): Promise<SwitchProblem | null> {
  const { problem } = getSwitchFileState();
  if (problem) return problem;
  if (hasUnsavedSwitches()) return "unsaved";
  const saved = getSavedSwitches() ?? {};
  const lost = (await getChangedSettings()).some((key) =>
    (Object.hasOwn(featureSwitches, key) || Object.hasOwn(adminNumbers, key)) && !Object.hasOwn(saved, key));
  return lost ? "lost" : null;
}
