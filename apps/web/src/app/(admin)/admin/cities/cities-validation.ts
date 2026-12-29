export interface CityFormInput {
  name: string;
  state: string;
  slug: string;
  isActive: boolean;
}

export interface PincodeFormInput {
  pincode: string;
  zoneName: string;
  isActive: boolean;
  codEnabled: boolean;
}

export interface BulkPincodeParseResult {
  valid: string[];
  invalid: string[];
  duplicatesRemoved: number;
}

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const INDIAN_PINCODE_REGEX = /^[1-9]\d{5}$/;
const JAIPUR_PINCODE_REGEX = /^302\d{3}$/;

export function normalizeCitySlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function isValidIndianPincode(pincode: string): boolean {
  return INDIAN_PINCODE_REGEX.test(pincode.trim());
}

export function isJaipurPincode(pincode: string): boolean {
  return JAIPUR_PINCODE_REGEX.test(pincode.trim());
}

export function parseBulkPincodes(raw: string): BulkPincodeParseResult {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);

  const seenValid = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  let duplicatesRemoved = 0;

  for (const token of tokens) {
    if (!isValidIndianPincode(token)) {
      invalid.push(token);
      continue;
    }
    if (seenValid.has(token)) {
      duplicatesRemoved += 1;
      continue;
    }
    seenValid.add(token);
    valid.push(token);
  }

  return { valid, invalid, duplicatesRemoved };
}

export function validateCityInput(input: CityFormInput): {
  valid: boolean;
  errors: Partial<Record<keyof CityFormInput, string>>;
} {
  const errors: Partial<Record<keyof CityFormInput, string>> = {};
  const trimmedName = input.name.trim();
  const trimmedState = input.state.trim();
  const normalizedSlug = normalizeCitySlug(input.slug);

  if (trimmedName.length < 2 || trimmedName.length > 80) {
    errors.name = "City name must be between 2 and 80 characters.";
  }

  if (trimmedState.length < 2 || trimmedState.length > 80) {
    errors.state = "State name must be between 2 and 80 characters.";
  }

  if (!normalizedSlug || !SLUG_REGEX.test(normalizedSlug)) {
    errors.slug = "Slug must contain lowercase letters, numbers, and hyphens only.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validatePincodeEntry(input: PincodeFormInput): {
  valid: boolean;
  errors: Partial<Record<keyof PincodeFormInput, string>>;
} {
  const errors: Partial<Record<keyof PincodeFormInput, string>> = {};
  const trimmedPin = input.pincode.trim();
  const trimmedZone = input.zoneName.trim();

  if (!isValidIndianPincode(trimmedPin)) {
    errors.pincode = "Enter a valid 6-digit Indian PIN code (e.g. 302015).";
  }

  if (trimmedZone.length < 2 || trimmedZone.length > 120) {
    errors.zoneName = "Zone / area name must be between 2 and 120 characters.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
