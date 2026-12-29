import { z } from "zod";

export const UserRole = {
  CUSTOMER: "CUSTOMER",
  SELLER: "SELLER",
  ADMIN: "ADMIN",
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];
export const UserRoleSchema = z.enum(["CUSTOMER", "SELLER", "ADMIN"]);

export const SellerKycStatus = {
  PENDING: "PENDING",
  UNDER_REVIEW: "UNDER_REVIEW",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
  SUSPENDED: "SUSPENDED",
} as const;
export type SellerKycStatus = (typeof SellerKycStatus)[keyof typeof SellerKycStatus];
export const SellerKycStatusSchema = z.enum([
  "PENDING",
  "UNDER_REVIEW",
  "APPROVED",
  "REJECTED",
  "SUSPENDED",
]);

export const DeliverySpeed = {
  SAME_DAY: "SAME_DAY",
  NEXT_DAY: "NEXT_DAY",
  STANDARD: "STANDARD",
} as const;
export type DeliverySpeed = (typeof DeliverySpeed)[keyof typeof DeliverySpeed];
export const DeliverySpeedSchema = z.enum(["SAME_DAY", "NEXT_DAY", "STANDARD"]);

export const PetSpecies = {
  DOG: "DOG",
  CAT: "CAT",
  BIRD: "BIRD",
  FISH: "FISH",
  SMALL_PET: "SMALL_PET",
  ALL: "ALL",
} as const;
export type PetSpecies = (typeof PetSpecies)[keyof typeof PetSpecies];
export const PetSpeciesSchema = z.enum(["DOG", "CAT", "BIRD", "FISH", "SMALL_PET", "ALL"]);

export const ProductStatus = {
  DRAFT: "DRAFT",
  PENDING_APPROVAL: "PENDING_APPROVAL",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
  ARCHIVED: "ARCHIVED",
} as const;
export type ProductStatus = (typeof ProductStatus)[keyof typeof ProductStatus];
export const ProductStatusSchema = z.enum([
  "DRAFT",
  "PENDING_APPROVAL",
  "APPROVED",
  "REJECTED",
  "ARCHIVED",
]);

export const OrderStatus = {
  PENDING_PAYMENT: "PENDING_PAYMENT",
  CONFIRMED: "CONFIRMED",
  PARTIALLY_FULFILLED: "PARTIALLY_FULFILLED",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
  EXPIRED: "EXPIRED",
} as const;
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];
export const OrderStatusSchema = z.enum([
  "PENDING_PAYMENT",
  "CONFIRMED",
  "PARTIALLY_FULFILLED",
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
]);

export const SubOrderStatus = {
  PENDING_PAYMENT: "PENDING_PAYMENT",
  CONFIRMED: "CONFIRMED",
  PACKED: "PACKED",
  SHIPPED: "SHIPPED",
  OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
  DELIVERED: "DELIVERED",
  CANCELLED: "CANCELLED",
  RETURN_REQUESTED: "RETURN_REQUESTED",
  RETURNED: "RETURNED",
  REFUNDED: "REFUNDED",
} as const;
export type SubOrderStatus = (typeof SubOrderStatus)[keyof typeof SubOrderStatus];
export const SubOrderStatusSchema = z.enum([
  "PENDING_PAYMENT",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
  "RETURN_REQUESTED",
  "RETURNED",
  "REFUNDED",
]);

export const PaymentStatus = {
  PENDING: "PENDING",
  AUTHORIZED: "AUTHORIZED",
  CAPTURED: "CAPTURED",
  FAILED: "FAILED",
  REFUNDED: "REFUNDED",
  PARTIALLY_REFUNDED: "PARTIALLY_REFUNDED",
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];
export const PaymentStatusSchema = z.enum([
  "PENDING",
  "AUTHORIZED",
  "CAPTURED",
  "FAILED",
  "REFUNDED",
  "PARTIALLY_REFUNDED",
]);

export const LedgerDirection = {
  DEBIT: "DEBIT",
  CREDIT: "CREDIT",
} as const;
export type LedgerDirection = (typeof LedgerDirection)[keyof typeof LedgerDirection];
export const LedgerDirectionSchema = z.enum(["DEBIT", "CREDIT"]);

export const LedgerAccountType = {
  CUSTOMER_PAYMENT: "CUSTOMER_PAYMENT",
  ESCROW_HOLDING: "ESCROW_HOLDING",
  PLATFORM_COMMISSION: "PLATFORM_COMMISSION",
  SELLER_PAYABLE: "SELLER_PAYABLE",
  REFUND_OUTFLOW: "REFUND_OUTFLOW",
  SETTLEMENT_PAYOUT: "SETTLEMENT_PAYOUT",
} as const;
export type LedgerAccountType = (typeof LedgerAccountType)[keyof typeof LedgerAccountType];
export const LedgerAccountTypeSchema = z.enum([
  "CUSTOMER_PAYMENT",
  "ESCROW_HOLDING",
  "PLATFORM_COMMISSION",
  "SELLER_PAYABLE",
  "REFUND_OUTFLOW",
  "SETTLEMENT_PAYOUT",
]);
