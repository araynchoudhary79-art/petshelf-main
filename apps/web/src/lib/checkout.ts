import { z } from "zod";
import { apiClient } from "./api-client";

export const CheckoutOrderResponseSchema = z.object({
  orderId: z.string(),
  orderNumber: z.string(),
  razorpay: z.object({
    keyId: z.string(),
    razorpayOrderId: z.string(),
    amountPaise: z.number(),
    currency: z.string(),
  }),
});

export type CheckoutOrderResponse = z.infer<typeof CheckoutOrderResponseSchema>;

export const VerifyPaymentResponseSchema = z.object({
  orderId: z.string(),
  status: z.string(),
});

export type VerifyPaymentResponse = z.infer<typeof VerifyPaymentResponseSchema>;

export function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `ps-chk-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function createCheckoutOrder(params: {
  addressId: string;
  idempotencyKey: string;
}): Promise<CheckoutOrderResponse> {
  return apiClient.post<CheckoutOrderResponse>(
    "/api/v1/orders/checkout",
    { addressId: params.addressId },
    {
      headers: { "Idempotency-Key": params.idempotencyKey },
      schema: CheckoutOrderResponseSchema,
    },
  );
}

export function verifyRazorpayPayment(params: {
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): Promise<VerifyPaymentResponse> {
  return apiClient.post<VerifyPaymentResponse>("/api/v1/payments/razorpay/verify", params, {
    schema: VerifyPaymentResponseSchema,
  });
}
