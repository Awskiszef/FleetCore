const SENSITIVE_KEYS = new Set(['passwordHash', 'tokenVersion']);

export function stripSensitiveFields<T>(value: T): T {
  return sanitize(value) as T;
}

function sanitize(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitize(item));
  }
  if (typeof value !== 'object') {
    return value;
  }

  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return value;
  }

  const input = value as Record<string, unknown>;
  const output: Record<string, unknown> = {};
  for (const [key, nested] of Object.entries(input)) {
    if (SENSITIVE_KEYS.has(key)) {
      continue;
    }
    output[key] = sanitize(nested);
  }
  return output;
}

export function responseContainsSensitiveField(value: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  if (Array.isArray(value)) {
    return value.some((item) => responseContainsSensitiveField(item));
  }
  if (typeof value !== 'object') {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  for (const [key, nested] of Object.entries(
    value as Record<string, unknown>,
  )) {
    if (SENSITIVE_KEYS.has(key)) {
      return true;
    }
    if (responseContainsSensitiveField(nested)) {
      return true;
    }
  }
  return false;
}
