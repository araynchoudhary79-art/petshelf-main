import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { z } from "zod";

export const SELLER_KYC_STATUSES = [
  "PENDING",
  "UNDER_REVIEW",
  "APPROVED",
  "REJECTED",
  "SUSPENDED",
] as const;

export const AdminSellersQuerySchema = z.object({
  kycStatus: z.enum(SELLER_KYC_STATUSES).optional(),
  cityId: z.string().uuid().optional(),
  q: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type AdminSellersQuery = z.infer<typeof AdminSellersQuerySchema>;

export const AdminSellerIdParamSchema = z.object({
  id: z.string().uuid(),
});
export type AdminSellerIdParam = z.infer<typeof AdminSellerIdParamSchema>;

export const AdminKycUpdateSchema = z
  .object({
    status: z.enum(["APPROVED", "REJECTED", "UNDER_REVIEW", "SUSPENDED"]),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .superRefine((val, ctx) => {
    if ((val.status === "REJECTED" || val.status === "SUSPENDED") && !val.reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message: "Reason is required when rejecting or suspending a seller",
      });
    }
  });
export type AdminKycUpdateInput = z.infer<typeof AdminKycUpdateSchema>;

export class AdminSellerOwnerDto {
  @ApiProperty({ example: "40000000-0000-4000-8000-000000000002" })
  id!: string;

  @ApiPropertyOptional({ example: "jaipurpetworld@petshelf.in", nullable: true })
  email!: string | null;

  @ApiPropertyOptional({ example: "+919829000002", nullable: true })
  phone!: string | null;

  @ApiProperty({ enum: ["CUSTOMER", "SELLER", "ADMIN"], example: "SELLER" })
  role!: "CUSTOMER" | "SELLER" | "ADMIN";

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class AdminSellerCityDto {
  @ApiProperty({ example: "10000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "Jaipur" })
  name!: string;

  @ApiProperty({ example: "Rajasthan" })
  state!: string;

  @ApiProperty({ example: "jaipur" })
  slug!: string;
}

export class AdminSellerItemDto {
  @ApiProperty({ example: "50000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "Jaipur Pet World — Vaishali Nagar" })
  businessName!: string;

  @ApiProperty({ example: "jaipur-pet-world-vaishali-nagar" })
  slug!: string;

  @ApiPropertyOptional({ example: "08AAAFJ1234A1Z5", nullable: true })
  gstin!: string | null;

  @ApiPropertyOptional({ example: "ABCDE****F", nullable: true })
  maskedPan!: string | null;

  @ApiProperty({ enum: [...SELLER_KYC_STATUSES], example: "PENDING" })
  kycStatus!: (typeof SELLER_KYC_STATUSES)[number];

  @ApiPropertyOptional({ example: null, nullable: true })
  kycRejectionReason!: string | null;

  @ApiProperty({ type: [String], example: ["kyc/pan.webp"] })
  kycDocKeys!: string[];

  @ApiProperty({ example: 1000 })
  commissionBps!: number;

  @ApiProperty({ example: false })
  isActive!: boolean;

  @ApiProperty({ type: AdminSellerOwnerDto })
  owner!: AdminSellerOwnerDto;

  @ApiProperty({ type: AdminSellerCityDto })
  city!: AdminSellerCityDto;

  @ApiProperty({ example: "2026-12-26T10:00:00.000Z" })
  updatedAt!: string;
}

export class AdminKycDecisionDto {
  @ApiProperty({
    enum: ["APPROVED", "REJECTED", "UNDER_REVIEW", "SUSPENDED"],
    example: "APPROVED",
  })
  status!: "APPROVED" | "REJECTED" | "UNDER_REVIEW" | "SUSPENDED";

  @ApiPropertyOptional({ example: "GSTIN and pickup address verified for Jaipur." })
  reason?: string;
}

export const AdminUserIdParamSchema = z.object({
  id: z.string().uuid(),
});
export type AdminUserIdParam = z.infer<typeof AdminUserIdParamSchema>;

export const AdminUserStatusUpdateSchema = z
  .object({
    isActive: z.boolean(),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.isActive === false && !val.reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message: "Reason is required when suspending a user",
      });
    }
  });
export type AdminUserStatusUpdateInput = z.infer<typeof AdminUserStatusUpdateSchema>;

export class AdminUserStatusDto {
  @ApiProperty({ example: false })
  isActive!: boolean;

  @ApiPropertyOptional({ example: "Repeated chargeback disputes" })
  reason?: string;
}

export class AdminUserStatusResponseDto {
  @ApiProperty({ example: "40000000-0000-4000-8000-000000000002" })
  id!: string;

  @ApiProperty({ example: false })
  isActive!: boolean;

  @ApiProperty({ example: 2 })
  revokedTokensCount!: number;

  @ApiProperty({ example: true })
  sellerDeactivated!: boolean;
}

export const ADMIN_SPECIES = ["DOG", "CAT", "BIRD", "FISH", "SMALL_PET", "ALL"] as const;

export const AdminProductIdParamSchema = z.object({ id: z.string().uuid() });
export type AdminProductIdParam = z.infer<typeof AdminProductIdParamSchema>;

export const AdminCategoryIdParamSchema = z.object({ id: z.string().uuid() });
export type AdminCategoryIdParam = z.infer<typeof AdminCategoryIdParamSchema>;

export const AdminModerateProductSchema = z
  .object({
    status: z.enum(["APPROVED", "REJECTED", "ARCHIVED"]),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .superRefine((val, ctx) => {
    if ((val.status === "REJECTED" || val.status === "ARCHIVED") && !val.reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message: "Reason is required when rejecting or archiving a product",
      });
    }
  });
export type AdminModerateProductInput = z.infer<typeof AdminModerateProductSchema>;

export const AdminCreateCategorySchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase kebab-case")
    .optional(),
  species: z.enum(ADMIN_SPECIES),
  parentId: z.string().uuid().nullable().optional(),
});
export type AdminCreateCategoryInput = z.infer<typeof AdminCreateCategorySchema>;

export const AdminUpdateCategorySchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase kebab-case")
    .optional(),
  parentId: z.string().uuid().nullable().optional(),
});
export type AdminUpdateCategoryInput = z.infer<typeof AdminUpdateCategorySchema>;

export const AdminCreateBrandSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase kebab-case")
    .optional(),
});
export type AdminCreateBrandInput = z.infer<typeof AdminCreateBrandSchema>;

export class AdminModerateProductDto {
  @ApiProperty({ enum: ["APPROVED", "REJECTED", "ARCHIVED"], example: "APPROVED" })
  status!: "APPROVED" | "REJECTED" | "ARCHIVED";

  @ApiPropertyOptional({ example: "Meets PetShelf catalog guidelines" })
  reason?: string;
}

export class AdminCreateCategoryDto {
  @ApiProperty({ example: "Dental Chews" })
  name!: string;

  @ApiProperty({ example: "dog-dental-chews" })
  slug!: string;

  @ApiPropertyOptional({ example: "20000000-0000-4000-8000-000000000001", nullable: true })
  parentId?: string | null;

  @ApiProperty({ enum: ["DOG", "CAT", "BIRD", "FISH", "SMALL_PET"], example: "DOG" })
  species!: "DOG" | "CAT" | "BIRD" | "FISH" | "SMALL_PET";

  @ApiProperty({ example: 2 })
  returnWindowDays!: number;

  @ApiProperty({ example: true })
  isConsumable!: boolean;
}

export class AdminCreateBrandDto {
  @ApiProperty({ example: "Acana" })
  name!: string;

  @ApiProperty({ example: "acana" })
  slug!: string;
}

export const AdminCreateCitySchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    state: z.string().trim().min(2).max(100),
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase kebab-case"),
    isActive: z.boolean().default(true),
  })
  .strip();
export type AdminCreateCityInput = z.infer<typeof AdminCreateCitySchema>;

export const AdminCreatePincodeSchema = z
  .object({
    pincode: z.string().regex(/^[1-9][0-9]{5}$/, "Invalid Indian 6-digit pincode"),
    cityId: z.string().uuid(),
    zoneName: z.string().trim().min(2).max(120),
    isActive: z.boolean().default(true),
    codEnabled: z.boolean().default(true),
  })
  .strip();
export type AdminCreatePincodeInput = z.infer<typeof AdminCreatePincodeSchema>;

export const AdminReturnDecisionSchema = z
  .object({
    status: z.enum(["APPROVED", "REJECTED", "REFUNDED"]),
    notes: z.string().trim().min(3).max(500).optional(),
    restoreStock: z.boolean().optional(),
  })
  .strip();
export type AdminReturnDecisionInput = z.infer<typeof AdminReturnDecisionSchema>;

export class AdminCreateCityDto {
  @ApiProperty({ example: "Jodhpur" })
  name!: string;

  @ApiProperty({ example: "Rajasthan" })
  state!: string;

  @ApiProperty({ example: "jodhpur" })
  slug!: string;

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class AdminCreatePincodeDto {
  @ApiProperty({ example: "302015" })
  pincode!: string;

  @ApiProperty({ example: "10000000-0000-4000-8000-000000000001" })
  cityId!: string;

  @ApiProperty({ example: "Tonk Road / Lalkothi" })
  zoneName!: string;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ example: true })
  codEnabled!: boolean;
}

export const AdminSubOrderIdParamSchema = z.object({ id: z.string().uuid() });
export type AdminSubOrderIdParam = z.infer<typeof AdminSubOrderIdParamSchema>;

export const AdminRefundBodySchema = z.object({
  reason: z.string().trim().min(5).max(500),
  amountPaise: z.number().int().positive().optional(),
  restoreStock: z.boolean().default(false),
});
export type AdminRefundBodyInput = z.infer<typeof AdminRefundBodySchema>;

export class AdminRefundRequestDto {
  @ApiPropertyOptional({ type: "integer", format: "int64", example: 239900 })
  amountPaise?: number;

  @ApiProperty({ example: "Damaged item approved for full refund" })
  reason!: string;

  @ApiPropertyOptional({ example: false, default: false })
  restoreStock?: boolean;
}

export class AdminReturnDecisionDto {
  @ApiProperty({ enum: ["APPROVED", "REJECTED", "REFUNDED"], example: "APPROVED" })
  status!: "APPROVED" | "REJECTED" | "REFUNDED";

  @ApiPropertyOptional({ example: "Photo evidence verified within 48h window." })
  notes?: string;
}

export const ORDER_STATUSES = [
  "PENDING_PAYMENT",
  "CONFIRMED",
  "PARTIALLY_FULFILLED",
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
] as const;

export const AdminOrdersQuerySchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  sellerId: z.string().uuid().optional(),
  search: z.string().trim().min(1).max(64).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type AdminOrdersQuery = z.infer<typeof AdminOrdersQuerySchema>;

export const AdminAuditLogsQuerySchema = z.object({
  actorId: z.string().uuid().optional(),
  actorRole: z.string().trim().min(1).max(32).optional(),
  action: z.string().trim().min(1).max(100).optional(),
  entityType: z.string().trim().min(1).max(64).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type AdminAuditLogsQuery = z.infer<typeof AdminAuditLogsQuerySchema>;

export class AdminOverviewDto {
  @ApiProperty({ example: 120 })
  totalUsers!: number;

  @ApiProperty({ example: 18 })
  activeSellers!: number;

  @ApiProperty({ example: 4 })
  pendingKycSellers!: number;

  @ApiProperty({ example: 7 })
  pendingModerationProducts!: number;

  @ApiProperty({ example: 312 })
  totalOrders!: number;

  @ApiProperty({ example: 3 })
  pendingReturns!: number;

  @ApiProperty({ example: "8450000" })
  totalGmvPaise!: string;
}

export class AdminCitySalesDto {
  @ApiProperty({ example: "10000000-0000-4000-8000-000000000001" })
  cityId!: string;

  @ApiProperty({ example: "Jaipur" })
  cityName!: string;

  @ApiProperty({ example: 312 })
  orderCount!: number;

  @ApiProperty({ example: "8450000" })
  gmvPaise!: string;
}

export class AdminTopCategoryDto {
  @ApiProperty({ example: "20000000-0000-4000-8000-000000000001" })
  categoryId!: string;

  @ApiProperty({ example: "Dog Food" })
  categoryName!: string;

  @ApiProperty({ example: 94 })
  itemCount!: number;

  @ApiProperty({ example: "4200000" })
  gmvPaise!: string;
}

export class AdminPendingApprovalsDto {
  @ApiProperty({ example: 4 })
  sellersKyc!: number;

  @ApiProperty({ example: 7 })
  productsModeration!: number;

  @ApiProperty({ example: 11 })
  total!: number;
}

export class AdminAnalyticsDto {
  @ApiProperty({ example: "8450000" })
  gmvPaise!: string;

  @ApiProperty({ example: "845000" })
  commissionPaise!: string;

  @ApiProperty({ example: 312 })
  totalOrders!: number;

  @ApiProperty({ example: 18 })
  activeSellers!: number;

  @ApiProperty({ type: "object", additionalProperties: { type: "number" } })
  ordersByStatus!: Record<string, number>;

  @ApiProperty({ type: AdminPendingApprovalsDto })
  pendingApprovals!: AdminPendingApprovalsDto;

  @ApiProperty({ type: [AdminCitySalesDto] })
  citySales!: AdminCitySalesDto[];

  @ApiProperty({ type: [AdminTopCategoryDto] })
  topCategories!: AdminTopCategoryDto[];

  @ApiProperty({ example: 250, description: "Return/return-request rate in basis points" })
  returnRateBps!: number;
}

export class AdminOrderSubOrderSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  subOrderNumber!: string;

  @ApiProperty()
  sellerId!: string;

  @ApiProperty()
  sellerName!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty({ example: "100000" })
  subtotalPaise!: string;

  @ApiProperty({ example: "4900" })
  deliveryFeePaise!: string;

  @ApiProperty({ example: "10000" })
  commissionPaise!: string;

  @ApiProperty({ example: "90000" })
  sellerNetPaise!: string;
}

export class AdminOrderItemDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  orderNumber!: string;

  @ApiProperty()
  userId!: string;

  @ApiProperty()
  cityId!: string;

  @ApiProperty()
  cityName!: string;

  @ApiProperty({ enum: [...ORDER_STATUSES] })
  status!: string;

  @ApiProperty({ example: "100000" })
  subtotalPaise!: string;

  @ApiProperty({ example: "4900" })
  deliveryFeePaise!: string;

  @ApiProperty({ example: "0" })
  discountPaise!: string;

  @ApiProperty({ example: "104900" })
  totalPaise!: string;

  @ApiProperty({ type: [AdminOrderSubOrderSummaryDto] })
  subOrders!: AdminOrderSubOrderSummaryDto[];

  @ApiProperty({ example: "2026-12-26T10:00:00.000Z" })
  createdAt!: string;
}

export class AdminAuditLogDto {
  @ApiProperty({ example: "d0000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "SELLER_KYC_APPROVED" })
  action!: string;

  @ApiPropertyOptional({ example: "11111111-1111-4111-8111-111111111199", nullable: true })
  actorId!: string | null;

  @ApiProperty({ example: "ADMIN" })
  actorRole!: string;

  @ApiProperty({ example: "Seller" })
  entityType!: string;

  @ApiProperty({ example: "50000000-0000-4000-8000-000000000001" })
  entityId!: string;

  @ApiProperty({ type: "object", additionalProperties: true })
  metadata!: Record<string, unknown>;

  @ApiPropertyOptional({ example: "203.0.113.10", nullable: true })
  ipAddress!: string | null;

  @ApiProperty({ example: "2026-12-26T10:00:00.000Z" })
  createdAt!: string;
}

export class AdminFraudAlertDto {
  @ApiProperty({ example: "HIGH_SELLER_CANCEL_REFUND_RATE:50000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ enum: ["LOW", "MEDIUM", "HIGH"], example: "HIGH" })
  severity!: "LOW" | "MEDIUM" | "HIGH";

  @ApiProperty({ example: "HIGH_SELLER_CANCEL_REFUND_RATE" })
  ruleCode!: string;

  @ApiProperty({ example: "Seller" })
  entityType!: string;

  @ApiProperty({ example: "50000000-0000-4000-8000-000000000001" })
  entityId!: string;

  @ApiProperty({ example: "Seller cancellation/refund rate is 60% (3/5 sub-orders)" })
  summary!: string;

  @ApiProperty({ example: "2026-12-26T10:00:00.000Z" })
  createdAt!: string;
}
