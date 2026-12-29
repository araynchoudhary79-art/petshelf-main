export const ORDER_INBOX_TABS = [
  "ALL",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
] as const;

export type OrderInboxTab = (typeof ORDER_INBOX_TABS)[number];

export type SubOrderStatus =
  | "PENDING_PAYMENT"
  | "CONFIRMED"
  | "PACKED"
  | "SHIPPED"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED"
  | "RETURN_REQUESTED"
  | "RETURNED"
  | "REFUNDED";

export const INDIAN_COURIER_PRESETS = [
  "Delhivery",
  "BlueDart",
  "Shiprocket",
  "Jaipur Local Runner",
  "Other",
] as const;

export type CourierPreset = (typeof INDIAN_COURIER_PRESETS)[number];

export interface PackShipFormInput {
  currentStatus: SubOrderStatus;
  targetStatus: "PACKED" | "SHIPPED";
  courierPreset: CourierPreset;
  customCourierName: string;
  trackingNumber: string;
  batchExpiryNotes: string;
  hasConsumableItems: boolean;
}

export interface PackShipValidationErrors {
  targetStatus?: string | undefined;
  courierName?: string | undefined;
  trackingNumber?: string | undefined;
  batchExpiryNotes?: string | undefined;
}

const ALLOWED_TRANSITIONS: Partial<Record<SubOrderStatus, readonly SubOrderStatus[]>> = {
  CONFIRMED: ["PACKED", "CANCELLED"],
  PACKED: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["OUT_FOR_DELIVERY", "DELIVERED"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
};

export function isValidStatusTransition(current: SubOrderStatus, next: SubOrderStatus): boolean {
  const allowed = ALLOWED_TRANSITIONS[current] ?? [];
  return allowed.includes(next);
}

export function canOpenPackShipModal(status: SubOrderStatus): boolean {
  return status === "CONFIRMED" || status === "PACKED";
}

export function resolveCourierName(preset: CourierPreset, customCourierName: string): string {
  return preset === "Other" ? customCourierName.trim() : preset;
}

export function validatePackShipInput(input: PackShipFormInput): {
  valid: boolean;
  errors: PackShipValidationErrors;
  resolvedCourierName?: string | undefined;
  trimmedTrackingNumber?: string | undefined;
  trimmedBatchNotes?: string | undefined;
} {
  const errors: PackShipValidationErrors = {};

  if (!isValidStatusTransition(input.currentStatus, input.targetStatus)) {
    errors.targetStatus = `Cannot transition from ${input.currentStatus} to ${input.targetStatus}.`;
  }

  const resolvedCourier = resolveCourierName(input.courierPreset, input.customCourierName);
  const trimmedTracking = input.trackingNumber.trim();
  const trimmedBatch = input.batchExpiryNotes.trim();

  if (input.targetStatus === "SHIPPED") {
    if (resolvedCourier.length < 2) {
      errors.courierName = "Select or enter a valid courier partner (min 2 chars).";
    }
    if (trimmedTracking.length < 4) {
      errors.trackingNumber = "Enter a valid AWB / tracking number (min 4 chars).";
    }
  }

  if (input.hasConsumableItems && trimmedBatch.length < 5) {
    errors.batchExpiryNotes =
      "Batch / expiry notes are required for orders containing consumable pet food or treats.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    ...(resolvedCourier ? { resolvedCourierName: resolvedCourier } : {}),
    ...(trimmedTracking ? { trimmedTrackingNumber: trimmedTracking } : {}),
    ...(trimmedBatch ? { trimmedBatchNotes: trimmedBatch } : {}),
  };
}

export function validateCancelReason(reason: string): {
  valid: boolean;
  trimmed: string;
  error?: string | undefined;
} {
  const trimmed = reason.trim();
  if (trimmed.length < 3) {
    return {
      valid: false,
      trimmed,
      error: "Cancellation reason must be at least 3 characters.",
    };
  }
  return { valid: true, trimmed };
}
