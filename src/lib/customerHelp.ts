import "server-only";

import { isFeatureOn } from "@/lib/featureSwitches";

// Requests the server itself forwards for a signed-in customer. Nothing a
// browser sends can add one, so the visitor switch cannot be passed by.
const forwarded = new WeakSet<Request>();

export function markCustomerHelp<T extends Request>(request: T): T {
  forwarded.add(request);
  return request;
}

/** The visitor switch counts for visitors only, the AI switch for everyone. */
export function isAiHelpOn(request?: Request): boolean {
  return isFeatureOn("aiReplies") && (!request || forwarded.has(request) || isFeatureOn("publicHelp"));
}
