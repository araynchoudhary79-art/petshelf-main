import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { z } from "zod";

export const ORDER_SUB_STATUSES = [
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

export const CustomerOrdersQuerySchema = z.object({
  status: z.enum(ORDER_SUB_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type CustomerOrdersQuery = z.infer<typeof CustomerOrdersQuerySchema>;

export const CustomerCancelOrderSchema = z.object({
  reason: z.string().trim().min(3).max(500).optional(),
  subOrderIds: z.array(z.string().uuid()).min(1).optional(),
});
export type CustomerCancelOrderInput = z.infer<typeof CustomerCancelOrderSchema>;

export const SubOrderIdParamSchema = z.object({
  id: z.string().uuid(),
});
export type SubOrderIdParam = z.infer<typeof SubOrderIdParamSchema>;

export const CreateReturnRequestSchema = z.object({
  reason: z.string().trim().min(10).max(1000),
  photoUrls: z.array(z.string().trim().min(1).max(2048)).max(10).optional(),
  itemIds: z.array(z.string().uuid()).min(1).optional(),
});
export type CreateReturnRequestInput = z.infer<typeof CreateReturnRequestSchema>;

export class CheckoutRequestDto {
  @ApiProperty({ example: "22222222-2222-4222-8222-222222222201" })
  addressId!: string;

  @ApiProperty({ enum: ["RAZORPAY", "COD"], example: "RAZORPAY" })
  paymentMethod!: "RAZORPAY" | "COD";

  @ApiPropertyOptional({ example: "JAIPUR10" })
  couponCode?: string;
}

export class CheckoutResponseDto {
  @ApiProperty({ example: "a0000000-0000-4000-8000-000000000001" })
  orderId!: string;

  @ApiProperty({ example: "PS-JPR-20261226-0001" })
  orderNumber!: string;

  @ApiPropertyOptional({ example: "order_Q1a2b3c4d5e6f7" })
  razorpayOrderId?: string;

  @ApiProperty({ type: "integer", format: "int64", example: 484700 })
  amountPaise!: number;

  @ApiProperty({ example: "INR", enum: ["INR"] })
  currency!: "INR";
}

export class CancelOrderRequestDto {
  @ApiPropertyOptional({ example: "Ordered wrong weight variant by mistake" })
  reason?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ["b0000000-0000-4000-8000-000000000001"],
  })
  subOrderIds?: string[];
}

export class CreateReturnRequestDto {
  @ApiProperty({ example: "Package arrived torn near bottom seal." })
  reason!: string;

  @ApiPropertyOptional({
    type: [String],
    example: ["https://cdn.petshelf.in/returns/photo-1.webp"],
  })
  photoUrls?: string[];

  @ApiPropertyOptional({
    type: [String],
    example: ["c0000000-0000-4000-8000-000000000001"],
  })
  itemIds?: string[];
}

export class ReturnRequestResponseDto {
  @ApiProperty({ example: "b0000000-0000-4000-8000-000000000001" })
  subOrderId!: string;

  @ApiProperty({ example: "PS-JPR-20261226-0001-S1" })
  subOrderNumber!: string;

  @ApiProperty({ example: "RETURN_REQUESTED" })
  status!: string;

  @ApiProperty({ type: "integer", format: "int32", example: 2 })
  returnWindowDays!: number;

  @ApiProperty({ example: true })
  isConsumable!: boolean;
}

export class SubOrderDto {
  @ApiProperty({ example: "b0000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "60000000-0000-4000-8000-000000000001" })
  sellerId!: string;

  @ApiProperty({ example: "CONFIRMED" })
  status!: string;

  @ApiProperty({ type: "integer", format: "int64", example: 479800 })
  subtotalPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 4900 })
  deliveryFeePaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 47980 })
  commissionPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 431820 })
  sellerNetPaise!: number;
}

export class OrderResponseDto {
  @ApiProperty({ example: "a0000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "PS-JPR-20261226-0001" })
  orderNumber!: string;

  @ApiProperty({ example: "CONFIRMED" })
  status!: string;

  @ApiProperty({ type: "integer", format: "int64", example: 479800 })
  subtotalPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 0 })
  discountPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 4900 })
  shippingPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 0 })
  taxPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 484700 })
  totalPaise!: number;

  @ApiProperty({ type: [SubOrderDto] })
  subOrders!: SubOrderDto[];

  @ApiProperty({ example: "2026-12-26T10:00:00.000Z" })
  createdAt!: string;
}
