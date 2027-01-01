// Contact merge: only the atomic database function, see
// 20261231160000_merge_workspace_contacts.sql. Without it nothing is merged.

// Refusals that leave every row unchanged and that the user can understand.
const BLOCKED = /contact_merge_(?:target_archived|source_merged_elsewhere|source_archived)\b/u;
// Another change held a row: nothing was changed, a repeat can succeed.
const BUSY = /contact_merge_busy\b/u;

/** Returns "merged", "blocked", "busy" or "failed". */
export function contactMergeOutcome(error) {
  if (!error) return "merged";
  if (BUSY.test(error.message)) return "busy";
  return BLOCKED.test(error.message) ? "blocked" : "failed";
}
