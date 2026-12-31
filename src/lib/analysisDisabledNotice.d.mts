type NoticeWorkspace = {
  id: string;
  role: string;
  owner_user_id?: string | null;
  member_safe_projection?: boolean;
};

type NoticeInput = {
  userId: string;
  workspace: NoticeWorkspace | null | undefined;
  accessToken: string | undefined;
};

export function readAnalysisDisabledNotice(
  input: NoticeInput & {
    select: (
      table: string,
      accessToken: string,
      columns: string,
      filters: [string, string][],
      limitCount: number,
      single: boolean,
    ) => Promise<{ data: { workspace_id?: string } | null; error: Error | null }>;
  },
): Promise<boolean>;

export function dismissAnalysisDisabledNotice(
  input: NoticeInput & {
    remove: (
      table: string,
      accessToken: string,
      filters: [string, string][],
    ) => Promise<{ error: Error | null }>;
  },
): Promise<boolean>;
