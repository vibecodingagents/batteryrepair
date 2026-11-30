/**
 * Structured, PII-free logging (docs 14, 15). Log request IDs and safe event
 * categories only. Values under sensitive keys are always redacted, and string
 * values that look like emails/phones/tokens are masked defensively.
 */
const SENSITIVE_KEY =
  /pass(word)?|secret|token|cookie|authorization|otp|email|phone|mobile|full_?name|display_?name|address|vin|pincode|api_?key|private_?key|signature/i;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_RE = /\+?\d[\d\s-]{8,}\d/g;
const BEARER_RE = /\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]+/gi;

export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogFields = Record<string, unknown>;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[depth]";
  if (typeof value === "string") {
    return value
      .replace(EMAIL_RE, "[email]")
      .replace(BEARER_RE, "[credential]")
      .replace(PHONE_RE, "[number]")
      .slice(0, 300);
  }
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redact(v, depth + 1));
  if (value && typeof value === "object") {
    if (value instanceof Error) return { name: value.name };
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEY.test(k) ? "[redacted]" : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

export interface Logger {
  debug(event: string, fields?: LogFields): void;
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
}

export function createLogger(
  base: { requestId?: string | undefined; component?: string } = {},
): Logger {
  const emit = (level: LogLevel, event: string, fields?: LogFields) => {
    const line = JSON.stringify({
      level,
      event,
      ...base,
      ...(fields ? (redact(fields) as LogFields) : {}),
    });
    if (level === "error") console.error(line);
    else if (level === "warn") console.warn(line);
    else console.log(line);
  };
  return {
    debug: (e, f) => emit("debug", e, f),
    info: (e, f) => emit("info", e, f),
    warn: (e, f) => emit("warn", e, f),
    error: (e, f) => emit("error", e, f),
  };
}

const REQUEST_ID_RE = /^[A-Za-z0-9-]{8,64}$/;

/** Always generate our own ID; accept an upstream ID only as a correlation hint. */
export function newRequestId(): string {
  return crypto.randomUUID();
}

export function safeUpstreamId(value: string | null): string | undefined {
  return value && REQUEST_ID_RE.test(value) ? value : undefined;
}
