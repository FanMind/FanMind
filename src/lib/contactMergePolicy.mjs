// Contact merge: the atomic database function where it is installed, else the
// previous step-by-step merge. See 20261231160000_merge_workspace_contacts.sql.

const NOT_INSTALLED = /Could not find the function public\.merge_workspace_contacts\b/u;
// Refusals that leave every row unchanged and that the user can understand.
const BLOCKED = /contact_merge_(?:target_archived|source_merged_elsewhere|source_archived)\b/u;
// Another change held a row: nothing was changed, a repeat can succeed.
const BUSY = /contact_merge_busy\b/u;

/**
 * Returns "merged", "blocked", "busy" or "failed". The previous merge runs only when
 * the function does not exist, never after an error of the function itself.
 */
export async function mergeContactGroup(deps) {
  const { error } = await deps.atomic();
  if (!error) return "merged";
  if (NOT_INSTALLED.test(error.message)) {
    await deps.stepwise();
    return "merged";
  }
  if (BUSY.test(error.message)) return "busy";
  return BLOCKED.test(error.message) ? "blocked" : "failed";
}
