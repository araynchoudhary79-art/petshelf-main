import type { OrderDetailDto } from "@/lib/orders";

const INITIAL_ORDERS: OrderDetailDto[] = [
  {
    id: "ord-jaipur-1001",
    orderNumber: "PS-2026-1001",
    createdAt: "2026-12-20T10:00:00Z",
    paymentMethod: "COD",
    status: "CONFIRMED",
    shippingAddress: "14 Malviya Nagar, Near Central Park, Jaipur — 302017",
    subtotalPaise: 294800,
    discountPaise: 0,
    shippingPaise: 4000,
    taxPaise: 35376,
    grandTotalPaise: 334176,
    subOrders: [
      {
        id: "sub-1001-a",
        subOrderNumber: "PS-2026-1001-A",
        sellerId: "seller-pink-city",
        sellerName: "Pink City Pets",
        status: "CONFIRMED",
        subtotalPaise: 249900,
        courierName: null,
        awbNumber: null,
        canCancel: true,
        items: [
          {
            id: "oi-1",
            productId: "cat-1",
            title: "Royal Canin Maxi Adult Dry Dog Food — 4 kg",
            variantLabel: "Standard Pack",
            quantity: 1,
            unitPricePaise: 249900,
            lineTotalPaise: 249900,
          },
        ],
        timeline: [{ status: "CONFIRMED", timestamp: "2026-12-20T10:00:00Z" }],
      },
      {
        id: "sub-1001-b",
        subOrderNumber: "PS-2026-1001-B",
        sellerId: "seller-vaishali",
        sellerName: "Vaishali Pet Care",
        status: "SHIPPED",
        subtotalPaise: 44900,
        courierName: "Jaipur Express",
        awbNumber: "JPR-EXP-88412",
        canCancel: false,
        items: [
          {
            id: "oi-2",
            productId: "cat-5",
            title: "Whiskas Ocean Fish Dry Cat Food — 1.2 kg",
            variantLabel: "Standard Pack",
            quantity: 1,
            unitPricePaise: 44900,
            lineTotalPaise: 44900,
          },
        ],
        timeline: [
          { status: "CONFIRMED", timestamp: "2026-12-20T10:00:00Z" },
          { status: "PACKED", timestamp: "2026-12-20T13:30:00Z" },
          { status: "SHIPPED", timestamp: "2026-12-21T09:15:00Z" },
        ],
      },
    ],
  },
  {
    id: "ord-jaipur-1002",
    orderNumber: "PS-2026-1002",
    createdAt: "2026-12-10T10:00:00Z",
    paymentMethod: "UPI / Razorpay",
    status: "DELIVERED",
    shippingAddress: "22 Vaishali Nagar, Jaipur — 302021",
    subtotalPaise: 69900,
    discountPaise: 0,
    shippingPaise: 4000,
    taxPaise: 8388,
    grandTotalPaise: 82288,
    subOrders: [
      {
        id: "sub-1002-a",
        subOrderNumber: "PS-2026-1002-A",
        sellerId: "seller-vaishali",
        sellerName: "Vaishali Pet Care",
        status: "DELIVERED",
        subtotalPaise: 69900,
        courierName: "Jaipur Express",
        awbNumber: "JPR-EXP-77109",
        canCancel: false,
        items: [
          {
            id: "oi-3",
            productId: "cat-6",
            title: "Ultra-Clumping Lavender Bentonite Cat Litter — 10 kg",
            variantLabel: "Standard Pack",
            quantity: 1,
            unitPricePaise: 69900,
            lineTotalPaise: 69900,
          },
        ],
        timeline: [
          { status: "CONFIRMED", timestamp: "2026-12-10T10:00:00Z" },
          { status: "PACKED", timestamp: "2026-12-10T14:00:00Z" },
          { status: "SHIPPED", timestamp: "2026-12-11T09:00:00Z" },
          { status: "DELIVERED", timestamp: "2026-12-11T17:45:00Z" },
        ],
      },
    ],
  },
];

let mockOrders: OrderDetailDto[] = structuredClone(INITIAL_ORDERS);

export function resetMockOrders(): void {
  mockOrders = structuredClone(INITIAL_ORDERS);
}

export function getMockOrders(): OrderDetailDto[] {
  return mockOrders;
}

export function getMockOrderById(id: string): OrderDetailDto | null {
  return mockOrders.find((o) => o.id === id) ?? null;
}

export function cancelMockSubOrder(orderId: string, subOrderId: string): OrderDetailDto | null {
  const order = mockOrders.find((o) => o.id === orderId);
  if (!order) return null;
  const sub = order.subOrders.find((s) => s.id === subOrderId);
  if (!sub || !sub.canCancel) return null;

  sub.status = "CANCELLED";
  sub.canCancel = false;
  sub.timeline.push({ status: "CANCELLED", timestamp: new Date().toISOString() });
  return order;
}
