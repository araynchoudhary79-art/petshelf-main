import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { z } from "zod";

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const KYC_DOC_KEY_REGEX = /^kyc\/[a-zA-Z0-9/_-]+\.[a-zA-Z0-9]+$/;

export const KycDocKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .refine(
    (key) =>
      !key.startsWith("/") &&
      !key.includes("..") &&
      !key.includes("//") &&
      !key.includes("\0") &&
      KYC_DOC_KEY_REGEX.test(key),
    "KYC document key must match kyc/<safe-path>.<ext> without traversal sequences",
  );

export const SellerOnboardingSchema = z.object({
  businessName: z.string().trim().min(3).max(120),
  slug: z.string().trim().regex(SLUG_REGEX, "Slug must be lowercase kebab-case").optional(),
  cityId: z.string().uuid(),
  pan: z.string().trim().toUpperCase().regex(PAN_REGEX, "Invalid Indian PAN format"),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(GSTIN_REGEX, "Invalid Indian GSTIN format")
    .optional(),
  pickupAddress: z.string().trim().min(5).max(300),
  pickupPincode: z.string().regex(/^\d{6}$/, "Pickup PIN must be 6 digits"),
  kycDocKeys: z.array(KycDocKeySchema).min(1, "At least one KYC document key is required"),
});
export type SellerOnboardingInput = z.infer<typeof SellerOnboardingSchema>;

export const UpdateSellerProfileSchema = z
  .object({
    businessName: z.string().trim().min(3).max(120).optional(),
    pickupAddress: z.string().trim().min(5).max(300).optional(),
    pickupPincode: z
      .string()
      .regex(/^\d{6}$/, "Pickup PIN must be 6 digits")
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });
export type UpdateSellerProfileInput = z.infer<typeof UpdateSellerProfileSchema>;

export const UpsertSellerServiceAreasSchema = z.object({
  pincodes: z
    .array(z.string().regex(/^\d{6}$/, "Each PIN code must be 6 digits"))
    .min(1, "At least one PIN code is required"),
  deliveryFeePaise: z.number().int().min(0),
  freeDeliveryAbovePaise: z.number().int().min(0).nullable().optional(),
  deliverySpeed: z.enum(["SAME_DAY", "NEXT_DAY", "STANDARD"]).default("NEXT_DAY"),
});
export type UpsertSellerServiceAreasInput = z.infer<typeof UpsertSellerServiceAreasSchema>;

export const ServiceAreaIdParamSchema = z.object({
  id: z.string().uuid(),
});
export type ServiceAreaIdParam = z.infer<typeof ServiceAreaIdParamSchema>;

export const PRODUCT_STATUSES = [
  "DRAFT",
  "PENDING_APPROVAL",
  "APPROVED",
  "REJECTED",
  "ARCHIVED",
] as const;
export const SELLER_SPECIES = ["DOG", "CAT", "BIRD", "FISH", "SMALL_PET"] as const;

export const SellerProductsQuerySchema = z.object({
  status: z.enum(PRODUCT_STATUSES).optional(),
  q: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type SellerProductsQuery = z.infer<typeof SellerProductsQuerySchema>;

export const CreateSellerVariantSchema = z
  .object({
    sku: z.string().trim().min(2).max(64),
    label: z.string().trim().min(1).max(80),
    mrpPaise: z.number().int().positive(),
    pricePaise: z.number().int().positive(),
    stockQuantity: z.number().int().min(0),
    weightGrams: z.number().int().positive().optional(),
    gstRateBps: z.number().int().min(0).max(2800).default(1800),
    expiryDate: z.string().trim().optional(),
    bestBeforeNotes: z.string().trim().max(200).optional(),
    isActive: z.boolean().default(true),
  })
  .refine((v) => v.pricePaise <= v.mrpPaise, {
    path: ["pricePaise"],
    message: "pricePaise must be less than or equal to mrpPaise",
  });
export type CreateSellerVariantInput = z.infer<typeof CreateSellerVariantSchema>;

export const UpdateSellerVariantSchema = z.object({
  sku: z.string().trim().min(2).max(64).optional(),
  label: z.string().trim().min(1).max(80).optional(),
  mrpPaise: z.number().int().positive().optional(),
  pricePaise: z.number().int().positive().optional(),
  stockQuantity: z.number().int().min(0).optional(),
  weightGrams: z.number().int().positive().optional(),
  gstRateBps: z.number().int().min(0).max(2800).optional(),
  expiryDate: z.string().trim().optional(),
  bestBeforeNotes: z.string().trim().max(200).optional(),
  isActive: z.boolean().optional(),
});
export type UpdateSellerVariantInput = z.infer<typeof UpdateSellerVariantSchema>;

export const CreateSellerProductSchema = z.object({
  categoryId: z.string().uuid(),
  brandId: z.string().uuid(),
  title: z.string().trim().min(3).max(160),
  slug: z.string().trim().regex(SLUG_REGEX, "Slug must be lowercase kebab-case").optional(),
  description: z.string().trim().min(10).max(5000),
  species: z.enum(SELLER_SPECIES),
  submitForModeration: z.boolean().optional(),
  variants: z.array(CreateSellerVariantSchema).min(1).max(10).optional(),
});
export type CreateSellerProductInput = z.infer<typeof CreateSellerProductSchema>;

export const UpdateSellerProductSchema = z.object({
  categoryId: z.string().uuid().optional(),
  brandId: z.string().uuid().optional(),
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().min(10).max(5000).optional(),
  status: z.enum(PRODUCT_STATUSES).optional(),
});
export type UpdateSellerProductInput = z.infer<typeof UpdateSellerProductSchema>;

export class SellerVariantItemDto {
  @ApiProperty({ example: "80000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "70000000-0000-4000-8000-000000000001" })
  productId!: string;

  @ApiProperty({ example: "RC-MAXI-ADULT-3KG" })
  sku!: string;

  @ApiProperty({ example: "3 kg Pack" })
  label!: string;

  @ApiProperty({ type: "integer", format: "int64", example: 265000 })
  mrpPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 239900 })
  pricePaise!: number;

  @ApiProperty({ example: 25 })
  stockQuantity!: number;

  @ApiPropertyOptional({ example: 3000, nullable: true })
  weightGrams!: number | null;

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class SellerProductItemDto {
  @ApiProperty({ example: "70000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "Royal Canin Maxi Adult Dry Dog Food" })
  title!: string;

  @ApiProperty({ example: "royal-canin-maxi-adult-dry-dog-food" })
  slug!: string;

  @ApiProperty({ enum: [...SELLER_SPECIES], example: "DOG" })
  species!: string;

  @ApiProperty({ enum: [...PRODUCT_STATUSES], example: "DRAFT" })
  status!: (typeof PRODUCT_STATUSES)[number];

  @ApiProperty({ type: "integer", format: "int64", example: 85500 })
  minPricePaise!: number;

  @ApiProperty({ type: [SellerVariantItemDto] })
  variants!: SellerVariantItemDto[];

  @ApiPropertyOptional({ example: "https://cdn.petshelf.in/products/rc.webp", nullable: true })
  thumbnailUrl!: string | null;

  @ApiProperty({ example: "2026-12-26T10:00:00.000Z" })
  updatedAt!: string;
}

export class SellerOnboardingRequestDto {
  @ApiProperty({ example: "PinkCity Pet Supplies" })
  businessName!: string;

  @ApiPropertyOptional({ example: "pinkcity-pet-supplies" })
  slug?: string;

  @ApiProperty({ example: "10000000-0000-4000-8000-000000000001" })
  cityId!: string;

  @ApiProperty({ example: "ABCDE1234F" })
  pan!: string;

  @ApiPropertyOptional({ example: "08ABCDE1234F1Z5" })
  gstin?: string;

  @ApiProperty({ example: "Shop 14, Vaishali Marg, Vaishali Nagar, Jaipur" })
  pickupAddress!: string;

  @ApiProperty({ example: "302021" })
  pickupPincode!: string;

  @ApiProperty({ type: [String], example: ["kyc/sellers/pan-card.webp"] })
  kycDocKeys!: string[];
}

export class UpdateSellerProfileRequestDto {
  @ApiPropertyOptional({ example: "PinkCity Pet Supplies — Vaishali Nagar" })
  businessName?: string;

  @ApiPropertyOptional({ example: "Shop 16, Gautam Marg, Vaishali Nagar, Jaipur" })
  pickupAddress?: string;

  @ApiPropertyOptional({ example: "302021" })
  pickupPincode?: string;
}

export class SellerOnboardingStatusDto {
  @ApiProperty({ example: true })
  hasProfile!: boolean;

  @ApiPropertyOptional({ example: "50000000-0000-4000-8000-000000000001", nullable: true })
  sellerId!: string | null;

  @ApiPropertyOptional({ example: "Jaipur Pet World — Vaishali Nagar", nullable: true })
  businessName!: string | null;

  @ApiPropertyOptional({
    enum: ["PENDING", "UNDER_REVIEW", "APPROVED", "REJECTED", "SUSPENDED"],
    nullable: true,
    example: "PENDING",
  })
  kycStatus!: "PENDING" | "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "SUSPENDED" | null;

  @ApiPropertyOptional({ example: null, nullable: true })
  kycRejectionReason!: string | null;

  @ApiProperty({ example: false })
  isActive!: boolean;
}

export class SellerProfileDto {
  @ApiProperty({ example: "50000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "Jaipur Pet World — Vaishali Nagar" })
  businessName!: string;

  @ApiProperty({ example: "jaipur-pet-world-vaishali-nagar" })
  slug!: string;

  @ApiProperty({ example: "10000000-0000-4000-8000-000000000001" })
  cityId!: string;

  @ApiPropertyOptional({ example: "08AAAFJ1234A1Z5", nullable: true })
  gstin!: string | null;

  @ApiPropertyOptional({ example: "ABCDE****F", nullable: true })
  maskedPan!: string | null;

  @ApiProperty({
    enum: ["PENDING", "UNDER_REVIEW", "APPROVED", "REJECTED", "SUSPENDED"],
    example: "PENDING",
  })
  kycStatus!: "PENDING" | "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "SUSPENDED";

  @ApiProperty({ example: 1000 })
  commissionBps!: number;

  @ApiProperty({ example: "Shop 14, Gautam Marg, Vaishali Nagar, Jaipur" })
  pickupAddress!: string;

  @ApiProperty({ example: "302021" })
  pickupPincode!: string;

  @ApiProperty({ example: false })
  isActive!: boolean;

  @ApiProperty({ type: [String], example: ["kyc/sellers/pan-card.webp"] })
  kycDocKeys!: string[];

  @ApiProperty({ example: "2026-12-26T10:00:00.000Z" })
  updatedAt!: string;
}

export class SellerServiceAreaDto {
  @ApiProperty({ example: "c0000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "302021" })
  pincode!: string;

  @ApiProperty({ example: "Vaishali Nagar / Chitrakoot" })
  areaName!: string;

  @ApiProperty({ example: "10000000-0000-4000-8000-000000000001" })
  cityId!: string;

  @ApiProperty({ type: "integer", format: "int64", example: 4000 })
  deliveryFeePaise!: number;

  @ApiPropertyOptional({ type: "integer", format: "int64", nullable: true, example: 99900 })
  freeDeliveryAbovePaise!: number | null;

  @ApiProperty({ enum: ["SAME_DAY", "NEXT_DAY", "STANDARD"], example: "NEXT_DAY" })
  deliverySpeed!: "SAME_DAY" | "NEXT_DAY" | "STANDARD";

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class CreateSellerServiceAreaDto {
  @ApiProperty({ type: [String], example: ["302021", "302017"] })
  pincodes!: string[];

  @ApiProperty({ type: "integer", format: "int64", example: 4000 })
  deliveryFeePaise!: number;

  @ApiPropertyOptional({ type: "integer", format: "int64", nullable: true, example: 99900 })
  freeDeliveryAbovePaise?: number | null;

  @ApiPropertyOptional({
    enum: ["SAME_DAY", "NEXT_DAY", "STANDARD"],
    default: "NEXT_DAY",
    example: "NEXT_DAY",
  })
  deliverySpeed?: "SAME_DAY" | "NEXT_DAY" | "STANDARD";
}

export class UpsertSellerProductDto {
  @ApiProperty({ example: "Royal Canin Maxi Adult Dry Dog Food" })
  title!: string;

  @ApiProperty({ example: "20000000-0000-4000-8000-000000000002" })
  categoryId!: string;

  @ApiProperty({ example: "30000000-0000-4000-8000-000000000001" })
  brandId!: string;

  @ApiProperty({ enum: ["DOG", "CAT", "BIRD", "FISH", "SMALL_PET"], example: "DOG" })
  species!: "DOG" | "CAT" | "BIRD" | "FISH" | "SMALL_PET";

  @ApiPropertyOptional({ example: "ADULT" })
  lifeStage?: string;

  @ApiPropertyOptional({ example: "LARGE" })
  breedSize?: string;

  @ApiProperty({ example: "Balanced nutrition for large breed adult dogs." })
  description!: string;
}

export class UpsertVariantDto {
  @ApiProperty({ example: "RC-MAXI-ADULT-3KG" })
  sku!: string;

  @ApiProperty({ example: "3 kg" })
  label!: string;

  @ApiProperty({ type: "integer", format: "int64", example: 239900 })
  pricePaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 265000 })
  mrpPaise!: number;

  @ApiProperty({ example: 25 })
  stockQuantity!: number;
}

export const UpdateVariantInventorySchema = z.object({
  stockQuantity: z.number().int().min(0),
  pricePaise: z.number().int().positive().optional(),
  mrpPaise: z.number().int().positive().optional(),
  lowStockThreshold: z.number().int().min(0).default(5),
});
export type UpdateVariantInventoryInput = z.infer<typeof UpdateVariantInventorySchema>;

export class SellerVariantInventoryResponseDto extends SellerVariantItemDto {
  @ApiProperty({ example: 5 })
  lowStockThreshold!: number;

  @ApiProperty({ example: true })
  isLowStock!: boolean;
}

export class UpdateInventoryDto {
  @ApiProperty({ example: 30, minimum: 0 })
  stockQuantity!: number;

  @ApiPropertyOptional({ type: "integer", format: "int64", example: 239900 })
  pricePaise?: number;

  @ApiPropertyOptional({ type: "integer", format: "int64", example: 265000 })
  mrpPaise?: number;

  @ApiPropertyOptional({ example: 5, minimum: 0, default: 5 })
  lowStockThreshold?: number;
}

export const SUB_ORDER_STATUSES = [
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
] as const;

export const SellerSubOrdersQuerySchema = z.object({
  status: z.enum(SUB_ORDER_STATUSES).optional(),
  q: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type SellerSubOrdersQuery = z.infer<typeof SellerSubOrdersQuerySchema>;

export const SellerUpdateSubOrderStatusSchema = z.object({
  status: z.enum(SUB_ORDER_STATUSES),
  courierName: z.string().trim().min(1).max(100).optional(),
  trackingNumber: z.string().trim().min(1).max(100).optional(),
  batchExpiryNotes: z.string().trim().max(500).optional(),
  cancellationReason: z.string().trim().min(3).max(500).optional(),
});
export type SellerUpdateSubOrderStatusInput = z.infer<typeof SellerUpdateSubOrderStatusSchema>;

export class SellerOrderItemDto {
  @ApiProperty({ example: "91000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "80000000-0000-4000-8000-000000000001" })
  variantId!: string;

  @ApiProperty({ example: "Royal Canin Maxi Adult Dry Dog Food" })
  productTitle!: string;

  @ApiProperty({ example: "3 kg Pack" })
  variantName!: string;

  @ApiProperty({ example: "RC-MAXI-ADULT-3KG" })
  sku!: string;

  @ApiProperty({ example: 2 })
  quantity!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 239900 })
  unitPricePaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 479800 })
  lineTotalPaise!: number;
}

export class SellerSubOrderSummaryDto {
  @ApiProperty({ example: "b0000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "PS-SUB-20261226-0001" })
  subOrderNumber!: string;

  @ApiProperty({ example: "PS-JPR-20261226-0001" })
  orderNumber!: string;

  @ApiProperty({ enum: [...SUB_ORDER_STATUSES], example: "CONFIRMED" })
  status!: (typeof SUB_ORDER_STATUSES)[number];

  @ApiProperty({ example: 2 })
  itemCount!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 479800 })
  subtotalPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 47980 })
  commissionPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 431820 })
  sellerNetPaise!: number;

  @ApiPropertyOptional({ example: "Jaipur", nullable: true })
  destinationCity!: string | null;

  @ApiPropertyOptional({ example: "302021", nullable: true })
  destinationPincode!: string | null;

  @ApiPropertyOptional({ example: "Delhivery", nullable: true })
  courierName!: string | null;

  @ApiPropertyOptional({ example: "AWB123456789", nullable: true })
  trackingNumber!: string | null;

  @ApiProperty({ example: "2026-12-26T10:00:00.000Z" })
  createdAt!: string;
}

export class SellerSubOrderDetailDto extends SellerSubOrderSummaryDto {
  @ApiPropertyOptional({ example: "Aarav Sharma", nullable: true })
  recipientName!: string | null;

  @ApiPropertyOptional({ example: null, nullable: true })
  cancelledReason!: string | null;

  @ApiPropertyOptional({ example: null, nullable: true })
  deliveredAt!: string | null;

  @ApiProperty({ type: [SellerOrderItemDto] })
  items!: SellerOrderItemDto[];

  @ApiProperty({ type: [String], example: ["PACKED", "CANCELLED"] })
  allowedNextStatuses!: string[];
}

export class UpdateSubOrderStatusDto {
  @ApiProperty({
    enum: [...SUB_ORDER_STATUSES],
    example: "PACKED",
  })
  status!: (typeof SUB_ORDER_STATUSES)[number];

  @ApiPropertyOptional({ example: "Delhivery" })
  courierName?: string;

  @ApiPropertyOptional({ example: "AWB123456789" })
  trackingNumber?: string;

  @ApiPropertyOptional({ example: "Batch B2026-12, Exp 2027-12" })
  batchExpiryNotes?: string;

  @ApiPropertyOptional({ example: "Out of stock at Jaipur warehouse" })
  cancellationReason?: string;
}

export class SellerEarningsDto {
  @ApiProperty({ type: "integer", format: "int64", example: 1250000 })
  grossSalesPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 125000 })
  commissionPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 1125000 })
  sellerNetPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 420000 })
  pendingSettlementPaise!: number;
}

export class PayoutExportDto {
  @ApiProperty({ example: "https://cdn.petshelf.in/exports/payouts-2026-12.csv" })
  downloadUrl!: string;

  @ApiProperty({ example: "2026-12-26T12:00:00.000Z" })
  expiresAt!: string;
}

export const SellerEarningsQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type SellerEarningsQuery = z.infer<typeof SellerEarningsQuerySchema>;

export const SellerExportQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});
export type SellerExportQuery = z.infer<typeof SellerExportQuerySchema>;
