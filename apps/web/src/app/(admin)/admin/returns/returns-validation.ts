export const RETURN_FILTER_TABS = [
  "ALL",
  "RETURN_REQUESTED",
  "APPROVED",
  "REJECTED",
  "REFUNDED",
] as const;

export type ReturnFilterTab = (typeof RETURN_FILTER_TABS)[number];

export type AdminReturnDecisionStatus = "APPROVED" | "REJECTED" | "REFUNDED";

export const MIN_RETURN_NOTES_LENGTH = 3;
export const MAX_RETURN_NOTES_LENGTH = 500;

/**
 * Strictly validates return evidence image URLs to prevent XSS / unsafe protocols.
 * Allows:
 *  - https:// URLs
 *  - Local MinIO / dev http://localhost or http://127.0.0.1 URLs
 *  - Safe relative paths starting with a single '/' (rejecting '//' protocol-relative URLs)
 * Rejects javascript:, data:, vbscript:, non-localhost http://, and malformed strings.
 */
export function isSafeEvidenceUrl(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== "string") {
    return false;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return false;
  }

  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//");
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return true;
    }
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function getConsumablePolicyWarning(isConsumable: boolean): string | null {
  if (!isConsumable) {
    return null;
  }
  return "Consumable / Non-Returnable Policy: Opened pet food, treats, or supplements require clear damage, expiry, or wrong-item photo evidence before approving a return or refund.";
}

export function validateReturnDecisionNotes(
  status: AdminReturnDecisionStatus,
  notes: string,
): { valid: boolean; trimmed: string; error?: string | undefined } {
  const trimmed = notes.trim();
  if (trimmed.length < MIN_RETURN_NOTES_LENGTH) {
    return {
      valid: false,
      trimmed,
      error: `Resolution notes for ${status} must be at least ${MIN_RETURN_NOTES_LENGTH} characters.`,
    };
  }
  if (trimmed.length > MAX_RETURN_NOTES_LENGTH) {
    return {
      valid: false,
      trimmed,
      error: `Resolution notes cannot exceed ${MAX_RETURN_NOTES_LENGTH} characters.`,
    };
  }
  return { valid: true, trimmed };
}
