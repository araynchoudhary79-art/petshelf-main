import { z } from "zod";
import { paiseSchema } from "./currency.js";
import {
  DeliverySpeedSchema,
  OrderStatusSchema,
  PetSpeciesSchema,
  ProductStatusSchema,
  SubOrderStatusSchema,
  UserRoleSchema,
} from "./enums.js";

// ============================================================================
// Indian Validation Primitives
// ============================================================================

export const pincodeSchema = z.string().regex(/^[1-9][0-9]{5}$/, "Invalid Indian 6-digit pincode");

export const indianPhoneSchema = z
  .string()
  .regex(/^[6-9][0-9]{9}$/, "Invalid Indian 10-digit mobile number");

export const gstinSchema = z
  .string()
  .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, "Invalid 15-character GSTIN");

export const ifscSchema = z
  .string()
  .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "Invalid 11-character IFSC code");

// ============================================================================
// Auth DTOs
// ============================================================================

export const RegisterSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Invalid email address").max(255),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128, "Password must be at most 128 characters")
      .regex(/[A-Za-z]/, "Password must contain at least one letter")
      .regex(/[0-9]/, "Password must contain at least one number"),
    fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(120),
    phone: indianPhoneSchema.optional(),
  })
  .strip();
export type RegisterInput = z.infer<typeof RegisterSchema>;

export const LoginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Invalid email address").max(255),
    password: z.string().min(1, "Password is required").max(128),
  })
  .strip();
export type LoginInput = z.infer<typeof LoginSchema>;

/** @deprecated Use `RegisterSchema`. */
export const RegisterRequestSchema = RegisterSchema;
/** @deprecated Use `RegisterInput`. */
export type RegisterRequest = RegisterInput;

/** @deprecated Use `LoginSchema`. */
export const LoginRequestSchema = LoginSchema;
/** @deprecated Use `LoginInput`. */
export type LoginRequest = LoginInput;

export const PasswordResetRequestSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Invalid email address").max(255),
  })
  .strip();
export type PasswordResetRequestInput = z.infer<typeof PasswordResetRequestSchema>;

export const PasswordResetConfirmSchema = z
  .object({
    token: z.string().trim().min(16, "Reset token is required").max(256),
    newPassword: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128, "Password must be at most 128 characters")
      .regex(/[A-Za-z]/, "Password must contain at least one letter")
      .regex(/[0-9]/, "Password must contain at least one number"),
  })
  .strip();
export type PasswordResetConfirmInput = z.infer<typeof PasswordResetConfirmSchema>;

// ============================================================================
// Address Book DTOs
// ============================================================================

export const CreateAddressSchema = z
  .object({
    label: z.string().trim().min(1).max(40),
    recipientName: z.string().trim().min(2).max(120),
    recipientPhone: indianPhoneSchema,
    line1: z.string().trim().min(3).max(200),
    line2: z.string().trim().max(200).nullable().optional(),
    landmark: z.string().trim().max(120).nullable().optional(),
    pincode: pincodeSchema,
    isDefault: z.boolean().optional(),
  })
  .strip();
export type CreateAddressInput = z.infer<typeof CreateAddressSchema>;

export const UpdateAddressSchema = CreateAddressSchema.partial().strip();
export type UpdateAddressInput = z.infer<typeof UpdateAddressSchema>;

export const AddressIdParamSchema = z
  .object({
    id: z.string().uuid("Invalid address id"),
  })
  .strip();
export type AddressIdParam = z.infer<typeof AddressIdParamSchema>;

// ============================================================================
// Wishlist & Reviews DTOs
// ============================================================================

export const ProductIdParamSchema = z
  .object({
    id: z.string().uuid("Invalid product id"),
  })
  .strip();
export type ProductIdParam = z.infer<typeof ProductIdParamSchema>;

export const WishlistProductIdParamSchema = z
  .object({
    productId: z.string().uuid("Invalid product id"),
  })
  .strip();
export type WishlistProductIdParam = z.infer<typeof WishlistProductIdParamSchema>;

export const AddWishlistItemSchema = z
  .object({
    productId: z.string().uuid("Invalid product id"),
  })
  .strip();
export type AddWishlistItemInput = z.infer<typeof AddWishlistItemSchema>;

export const CreateReviewSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    title: z.string().trim().min(1).max(160).optional(),
    comment: z.string().trim().min(1).max(2000).optional(),
  })
  .strip();
export type CreateReviewInput = z.infer<typeof CreateReviewSchema>;

export const ReviewsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strip();
export type ReviewsQuery = z.infer<typeof ReviewsQuerySchema>;

export const AuthUserDtoSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email().nullable(),
  phone: z.string().nullable(),
  fullName: z.string(),
  role: UserRoleSchema,
  isActive: z.boolean(),
});
export type AuthUserDto = z.infer<typeof AuthUserDtoSchema>;

// ============================================================================
// Serviceability DTOs
// ============================================================================

export const CheckPincodeQuerySchema = z.object({
  pincode: pincodeSchema,
});
export type CheckPincodeQuery = z.infer<typeof CheckPincodeQuerySchema>;

export const ServiceabilityResponseSchema = z.object({
  pincode: pincodeSchema,
  isServiceable: z.boolean(),
  cityName: z.string().nullable(),
  areaName: z.string().nullable(),
  defaultDeliverySpeed: DeliverySpeedSchema.nullable(),
});
export type ServiceabilityResponse = z.infer<typeof ServiceabilityResponseSchema>;

// ============================================================================
// Catalog & Search DTOs
// ============================================================================

export const CatalogFilterQuerySchema = z.object({
  species: PetSpeciesSchema.optional(),
  categorySlug: z.string().optional(),
  brandSlug: z.string().optional(),
  minPricePaise: paiseSchema.optional(),
  maxPricePaise: paiseSchema.optional(),
  citySlug: z.string().optional(),
  q: z.string().max(200).optional(),
  sort: z.enum(["relevance", "price_asc", "price_desc", "rating_desc", "newest"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type CatalogFilterQuery = z.infer<typeof CatalogFilterQuerySchema>;

export const ProductVariantDtoSchema = z.object({
  id: z.string().uuid(),
  productId: z.string().uuid(),
  sku: z.string(),
  variantName: z.string(),
  mrpPaise: paiseSchema,
  pricePaise: paiseSchema,
  stockQuantity: z.number().int().min(0),
  isActive: z.boolean(),
});
export type ProductVariantDto = z.infer<typeof ProductVariantDtoSchema>;

export const ProductSummaryDtoSchema = z.object({
  id: z.string().uuid(),
  sellerId: z.string().uuid(),
  title: z.string(),
  slug: z.string(),
  species: PetSpeciesSchema,
  status: ProductStatusSchema,
  minPricePaise: paiseSchema,
  avgRating: z.number().min(0).max(5),
  reviewCount: z.number().int().min(0),
});
export type ProductSummaryDto = z.infer<typeof ProductSummaryDtoSchema>;

// ============================================================================
// Cart & Checkout DTOs
// ============================================================================

export const AddCartItemSchema = z
  .object({
    variantId: z.string().uuid(),
    quantity: z.number().int().min(1).max(99),
  })
  .strip();
export type AddCartItem = z.infer<typeof AddCartItemSchema>;

export const UpdateCartItemSchema = z
  .object({
    quantity: z.number().int().min(1).max(99),
  })
  .strip();
export type UpdateCartItem = z.infer<typeof UpdateCartItemSchema>;

export const CartItemIdParamSchema = z
  .object({
    itemId: z.string().uuid("Invalid cart item id"),
  })
  .strip();
export type CartItemIdParam = z.infer<typeof CartItemIdParamSchema>;

export const OrderIdParamSchema = z
  .object({
    id: z.string().uuid("Invalid order id"),
  })
  .strip();
export type OrderIdParam = z.infer<typeof OrderIdParamSchema>;

export const ValidateCouponSchema = z
  .object({
    code: z.string().trim().min(1).max(64),
  })
  .strip();
export type ValidateCouponInput = z.infer<typeof ValidateCouponSchema>;

export const CheckoutSchema = z
  .object({
    addressId: z.string().uuid("Invalid address id"),
    couponCode: z.string().trim().min(1).max(64).optional(),
  })
  .strip();
export type CheckoutInput = z.infer<typeof CheckoutSchema>;

export const CartSummaryDtoSchema = z.object({
  id: z.string().uuid(),
  couponCode: z.string().nullable(),
  itemCount: z.number().int().min(0),
  subtotalPaise: paiseSchema,
  deliveryFeePaise: paiseSchema,
  discountPaise: paiseSchema,
  totalPaise: paiseSchema,
});
export type CartSummaryDto = z.infer<typeof CartSummaryDtoSchema>;

export const CheckoutRequestSchema = z.object({
  addressId: z.string().uuid(),
  couponCode: z.string().max(64).optional(),
});
export type CheckoutRequest = z.infer<typeof CheckoutRequestSchema>;

export const SubOrderSummaryDtoSchema = z.object({
  id: z.string().uuid(),
  subOrderNumber: z.string(),
  sellerId: z.string().uuid(),
  status: SubOrderStatusSchema,
  subtotalPaise: paiseSchema,
  deliveryFeePaise: paiseSchema,
  commissionBps: z.number().int().min(0).max(10000),
  commissionPaise: paiseSchema,
  sellerNetPaise: paiseSchema,
});
export type SubOrderSummaryDto = z.infer<typeof SubOrderSummaryDtoSchema>;

export const OrderSummaryDtoSchema = z.object({
  id: z.string().uuid(),
  orderNumber: z.string(),
  status: OrderStatusSchema,
  subtotalPaise: paiseSchema,
  deliveryFeePaise: paiseSchema,
  discountPaise: paiseSchema,
  totalPaise: paiseSchema,
  subOrders: z.array(SubOrderSummaryDtoSchema),
});
export type OrderSummaryDto = z.infer<typeof OrderSummaryDtoSchema>;

// ============================================================================
// Standard API Envelopes
// ============================================================================

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  requestId?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
