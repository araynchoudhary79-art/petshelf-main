import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { apiClient } from "./api-client";
import { orderKeys } from "./query-keys";

export const SUB_ORDER_STATUSES = [
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
] as const;

export type SubOrderStatusType = (typeof SUB_ORDER_STATUSES)[number];

export const OrderSubItemSchema = z.object({
  id: z.string(),
  productId: z.string(),
  title: z.string(),
  variantLabel: z.string(),
  quantity: z.number(),
  unitPricePaise: z.number(),
  lineTotalPaise: z.number(),
});

export const OrderTimelineEventSchema = z.object({
  status: z.enum(SUB_ORDER_STATUSES),
  timestamp: z.string(),
  note: z.string().optional(),
});

export const SubOrderSchema = z.object({
  id: z.string(),
  subOrderNumber: z.string(),
  sellerId: z.string(),
  sellerName: z.string(),
  status: z.enum(SUB_ORDER_STATUSES),
  subtotalPaise: z.number(),
  courierName: z.string().nullable(),
  awbNumber: z.string().nullable(),
  canCancel: z.boolean(),
  items: z.array(OrderSubItemSchema),
  timeline: z.array(OrderTimelineEventSchema),
});

export type SubOrderDto = z.infer<typeof SubOrderSchema>;

export const OrderDetailSchema = z.object({
  id: z.string(),
  orderNumber: z.string(),
  createdAt: z.string(),
  paymentMethod: z.string(),
  status: z.string(),
  shippingAddress: z.string(),
  subtotalPaise: z.number(),
  discountPaise: z.number(),
  shippingPaise: z.number(),
  taxPaise: z.number(),
  grandTotalPaise: z.number(),
  subOrders: z.array(SubOrderSchema),
});

export type OrderDetailDto = z.infer<typeof OrderDetailSchema>;

export function listOrders(signal?: AbortSignal): Promise<OrderDetailDto[]> {
  return apiClient.get<OrderDetailDto[]>("/api/v1/orders", {
    schema: z.array(OrderDetailSchema),
    ...(signal ? { signal } : {}),
  });
}

export function getOrderById(id: string, signal?: AbortSignal): Promise<OrderDetailDto> {
  return apiClient.get<OrderDetailDto>(`/api/v1/orders/${encodeURIComponent(id)}`, {
    schema: OrderDetailSchema,
    ...(signal ? { signal } : {}),
  });
}

export function cancelSubOrder(orderId: string, subOrderId: string): Promise<OrderDetailDto> {
  return apiClient.post<OrderDetailDto>(
    `/api/v1/orders/${encodeURIComponent(orderId)}/sub-orders/${encodeURIComponent(subOrderId)}/cancel`,
    undefined,
    { schema: OrderDetailSchema },
  );
}

export function useOrdersQuery() {
  return useQuery({
    queryKey: orderKeys.list(),
    queryFn: ({ signal }) => listOrders(signal),
    staleTime: 30_000,
  });
}

export function useOrderDetailQuery(id: string) {
  return useQuery({
    queryKey: orderKeys.detail(id),
    queryFn: ({ signal }) => getOrderById(id, signal),
    enabled: id.length > 0,
    retry: false,
    staleTime: 30_000,
  });
}
