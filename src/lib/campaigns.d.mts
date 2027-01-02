export type CampaignGroup = {
  key: string;
  contacts: { id: string; status?: string | null; tags?: string[] | null }[];
};
export const CAMPAIGN_LISTS: string[];
export const CAMPAIGN_LIMITS: { name: number; message: number; fans: number };
export function parseAudience(value: unknown): string;
export function audienceTag(audience: string): string;
export function needsRest(group: CampaignGroup): boolean;
export function selectAudience<T extends CampaignGroup>(input: {
  groups: T[];
  audience: string;
  lists: Partial<Record<string, Set<string>>>;
  normalizeTag: (tag: string) => string;
}): { fans: T[]; resting: number } | null;
export function personalize(message: string, displayName: string | null | undefined): string;
export function unknownPlaceholders(message: string): string[];
