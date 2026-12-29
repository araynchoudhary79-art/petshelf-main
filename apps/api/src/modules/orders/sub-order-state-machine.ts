import { BadRequestException, ConflictException } from "@nestjs/common";
import type { SubOrderStatus } from "@prisma/client";

export const ALLOWED_SELLER_TRANSITIONS: Record<SubOrderStatus, readonly SubOrderStatus[]> = {
  PENDING_PAYMENT: [],
  CONFIRMED: ["PACKED", "CANCELLED"],
  PACKED: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
  RETURN_REQUESTED: [],
  RETURNED: [],
  REFUNDED: [],
};

export interface SubOrderTransitionPayload {
  courierName?: string | undefined;
  trackingNumber?: string | undefined;
  batchExpiryNotes?: string | undefined;
  cancellationReason?: string | undefined;
}

export function getAllowedNextStatuses(current: SubOrderStatus): readonly SubOrderStatus[] {
  return ALLOWED_SELLER_TRANSITIONS[current] ?? [];
}

export function assertValidSellerTransition(
  current: SubOrderStatus,
  next: SubOrderStatus,
  payload: SubOrderTransitionPayload = {},
): void {
  if (current === next) {
    throw new ConflictException(`Sub-order is already in status ${next}`);
  }

  const allowed = getAllowedNextStatuses(current);
  if (!allowed.includes(next)) {
    throw new BadRequestException(`Invalid sub-order status transition from ${current} to ${next}`);
  }

  if (next === "SHIPPED") {
    if (!payload.courierName?.trim() || !payload.trackingNumber?.trim()) {
      throw new BadRequestException(
        "courierName and trackingNumber are required when marking a sub-order as SHIPPED",
      );
    }
  }

  if (next === "CANCELLED") {
    if (!payload.cancellationReason?.trim()) {
      throw new BadRequestException("cancellationReason is required when cancelling a sub-order");
    }
  }
}
