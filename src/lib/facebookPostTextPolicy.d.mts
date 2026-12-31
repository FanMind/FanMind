export const FACEBOOK_POST_TEXT_MAX_POSTS: number;
export const FACEBOOK_POST_TEXT_MAX_LENGTH: number;

export function commentPostIds(
  messages: ReadonlyArray<{
    source_platform: string | null;
    message_type: string;
    external_post_id: string | null;
  }>,
  pageId: string | null | undefined,
): string[];

export function loadFacebookPostTexts(input: {
  pageId: string | null | undefined;
  postIds: string[];
  token: string | null;
  fetch: typeof fetch;
}): Promise<Record<string, string>>;
