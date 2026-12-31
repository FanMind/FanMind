export function mergeContactGroup(deps: {
  atomic: () => Promise<{ error: Error | null }>;
  stepwise: () => Promise<void>;
}): Promise<"merged" | "blocked" | "busy" | "failed">;
