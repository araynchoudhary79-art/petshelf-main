export const REDACTED_VALUE = "[REDACTED]";

const SENSITIVE_KEY_EXACT = new Set([
  "password",
  "passwd",
  "pwd",
  "passwordhash",
  "token",
  "accesstoken",
  "refreshtoken",
  "idtoken",
  "csrftoken",
  "apikey",
  "xapikey",
  "secret",
  "jwtsecret",
  "clientsecret",
  "webhooksecret",
  "signature",
  "providersignature",
  "cookie",
  "cookies",
  "setcookie",
  "authorization",
  "authheader",
  "bearer",
  "card",
  "cardnumber",
  "cvv",
  "cvc",
  "pan",
  "panencrypted",
  "pin",
  "cardexpiry",
  "bankaccount",
  "bankaccountencrypted",
  "accountnumber",
  "ifsc",
  "bankifsc",
  "upi",
  "iban",
  "routingnumber",
  "privatekey",
  "encryptionkey",
  "aadhaar",
  "ssn",
]);

const SENSITIVE_KEY_SUBSTRINGS = [
  "password",
  "secret",
  "token",
  "cookie",
  "authorization",
  "cardnumber",
  "bankaccount",
  "accountnumber",
  "privatekey",
  "encryptionkey",
  "cvv",
  "cvc",
];

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function isSensitiveKey(key: string): boolean {
  const normalized = normalizeKey(key);
  if (SENSITIVE_KEY_EXACT.has(normalized)) {
    return true;
  }
  return SENSITIVE_KEY_SUBSTRINGS.some((fragment) => normalized.includes(fragment));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

function redactValue(value: unknown, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value !== "object") {
    return String(value);
  }
  if (seen.has(value)) {
    return "[CIRCULAR]";
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, seen));
  }

  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined) {
        continue;
      }
      out[key] = isSensitiveKey(key) ? REDACTED_VALUE : redactValue(entry, seen);
    }
    return out;
  }

  return String(value);
}

export function redactMetadata(metadata: Record<string, unknown>): Record<string, unknown> {
  const result = redactValue(metadata, new WeakSet<object>());
  return isPlainObject(result) ? result : {};
}
