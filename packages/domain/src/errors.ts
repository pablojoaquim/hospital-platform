/** Serialisable non-PHI domain error shape shared by modules. */
export interface DomainError {
  readonly _tag: 'DomainError';
  readonly code: string;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

export function createDomainError(
  code: string,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): DomainError {
  const base = {
    _tag: 'DomainError' as const,
    code,
    message,
  };
  if (details === undefined) return Object.freeze(base);
  return Object.freeze({ ...base, details: Object.freeze({ ...details }) });
}

export function isDomainError(value: unknown): value is DomainError {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { _tag?: unknown; code?: unknown; message?: unknown };
  return (
    candidate._tag === 'DomainError' &&
    typeof candidate.code === 'string' &&
    typeof candidate.message === 'string'
  );
}
