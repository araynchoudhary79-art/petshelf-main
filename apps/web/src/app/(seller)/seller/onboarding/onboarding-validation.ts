export interface StoreDetailsInput {
  storeName: string;
  ownerName: string;
  phone: string;
  gstin: string;
  addressLine: string;
  pinCode: string;
}

export type StoreDetailsErrors = Partial<Record<keyof StoreDetailsInput, string>>;

const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;
const JAIPUR_PIN_REGEX = /^302\d{3}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function validateJaipurPin(pinCode: string): boolean {
  return JAIPUR_PIN_REGEX.test(pinCode.trim());
}

export function validateIndianPhone(phone: string): boolean {
  return INDIAN_MOBILE_REGEX.test(phone.trim());
}

export function validateOptionalGstin(gstin: string): boolean {
  const trimmed = gstin.trim().toUpperCase();
  if (!trimmed) {
    return true;
  }
  return GSTIN_REGEX.test(trimmed);
}

export function validateStoreDetails(input: StoreDetailsInput): {
  valid: boolean;
  errors: StoreDetailsErrors;
} {
  const errors: StoreDetailsErrors = {};

  if (input.storeName.trim().length < 2) {
    errors.storeName = "Store name must be at least 2 characters.";
  }
  if (input.ownerName.trim().length < 2) {
    errors.ownerName = "Owner name must be at least 2 characters.";
  }
  if (!validateIndianPhone(input.phone)) {
    errors.phone = "Enter a valid 10-digit Indian mobile number (starts with 6-9).";
  }
  if (!validateOptionalGstin(input.gstin)) {
    errors.gstin = "GSTIN must be a valid 15-character alphanumeric code.";
  }
  if (input.addressLine.trim().length < 5) {
    errors.addressLine = "Enter a complete Jaipur business address.";
  }
  if (!validateJaipurPin(input.pinCode)) {
    errors.pinCode = "Enter a valid 6-digit Jaipur PIN code (302xxx).";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
