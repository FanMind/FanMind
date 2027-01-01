export type MetaProviderErrorDiagnostic = Readonly<{
  code: number | null;
  type: string | null;
}>;

export function sanitizeMetaProviderError(
  value: unknown,
): MetaProviderErrorDiagnostic;

export function describeMetaSyncFailure(error: unknown): string;

export function readMetaSyncFailureDetail(
  stored: unknown,
  locale: string,
): string | null;
