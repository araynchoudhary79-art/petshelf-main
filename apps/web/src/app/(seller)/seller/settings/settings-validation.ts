import { rupeesToPaise } from "@petshelf/shared-types";

export const MAX_LOGO_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_LOGO_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export interface StoreProfileInput {
  displayName: string;
  bio: string;
  phone: string;
  pickupAddress: string;
  sameDayCutoff: string;
  isActive: boolean;
}

export type StoreProfileErrors = Partial<Record<keyof StoreProfileInput, string>>;

const JAIPUR_PIN_REGEX = /^302\d{3}$/;
const INDIAN_PHONE_REGEX = /^[6-9]\d{9}$/;
const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidJaipurPin(pin: string): boolean {
  return JAIPUR_PIN_REGEX.test(pin.trim());
}

export function parseBulkJaipurPins(
  rawInput: string,
  existingPins: readonly string[] = [],
): {
  validPins: string[];
  invalidTokens: string[];
  duplicatesSkipped: number;
} {
  const seen = new Set(existingPins.map((p) => p.trim()));
  const validPins: string[] = [];
  const invalidTokens: string[] = [];
  let duplicatesSkipped = 0;

  const tokens = rawInput
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  for (const token of tokens) {
    if (!isValidJaipurPin(token)) {
      invalidTokens.push(token);
      continue;
    }
    if (seen.has(token)) {
      duplicatesSkipped += 1;
      continue;
    }
    seen.add(token);
    validPins.push(token);
  }

  return { validPins, invalidTokens, duplicatesSkipped };
}

export function validateStoreProfile(input: StoreProfileInput): {
  valid: boolean;
  errors: StoreProfileErrors;
} {
  const errors: StoreProfileErrors = {};

  if (input.displayName.trim().length < 2) {
    errors.displayName = "Store display name must be at least 2 characters.";
  }
  if (input.bio.trim().length > 300) {
    errors.bio = "Store bio must be 300 characters or fewer.";
  }
  if (!INDIAN_PHONE_REGEX.test(input.phone.trim())) {
    errors.phone = "Enter a valid 10-digit Indian mobile number (starts with 6-9).";
  }
  if (input.pickupAddress.trim().length < 5) {
    errors.pickupAddress = "Enter a complete Jaipur pickup/store address.";
  }
  if (!TIME_24H_REGEX.test(input.sameDayCutoff.trim())) {
    errors.sameDayCutoff = "Cutoff time must be in 24-hour HH:MM format (e.g. 14:00).";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateLogoFile(file: Pick<File, "type" | "size" | "name">): {
  valid: boolean;
  error?: string | undefined;
} {
  if (!(ALLOWED_LOGO_MIME_TYPES as readonly string[]).includes(file.type)) {
    return {
      valid: false,
      error: `Unsupported logo format (${file.type || "unknown"}). Allowed: JPEG, PNG, WebP.`,
    };
  }
  if (file.size <= 0) {
    return { valid: false, error: "Logo file is empty." };
  }
  if (file.size > MAX_LOGO_BYTES) {
    return { valid: false, error: `Logo "${file.name}" exceeds the 5 MB limit.` };
  }
  return { valid: true };
}

export function rupeesInputToPaise(rawRupees: string): {
  valid: boolean;
  paise?: number | undefined;
  error?: string | undefined;
} {
  const trimmed = rawRupees.trim();
  if (!trimmed) {
    return { valid: true, paise: undefined };
  }
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return { valid: false, error: "Enter a valid non-negative ₹ amount (up to 2 decimals)." };
  }
  return { valid: true, paise: Number(rupeesToPaise(Number(trimmed))) };
}
