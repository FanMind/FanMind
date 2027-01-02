import "server-only";

import { getSwitchFileState, type SwitchFileProblem } from "@/lib/featureSwitches";
import { getSwitchHistory } from "@/lib/operations";

/** After a restart only the history still knows that a choice was saved. */
export async function findSwitchProblem(): Promise<SwitchFileProblem | null> {
  const { exists, problem } = getSwitchFileState();
  if (problem || exists) return problem;
  return (await getSwitchHistory(1))?.length ? "lost" : null;
}
