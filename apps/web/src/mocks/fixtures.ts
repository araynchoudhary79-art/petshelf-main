import {
  OrderStatus,
  SubOrderStatus,
  UserRole,
  type AuthUserDto,
  type CartSummaryDto,
  type OrderSummaryDto,
} from "@petshelf/shared-types";

export const MOCK_ACCESS_TOKEN = "mock-access-token-v1";
export const MOCK_REFRESHED_ACCESS_TOKEN = "mock-access-token-v2";

export const mockCustomerUser: AuthUserDto = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "customer@petshelf.test",
  phone: "9876543210",
  fullName: "Aarav Sharma",
  role: UserRole.CUSTOMER,
  isActive: true,
};

export const mockHealthResponse = {
  status: "ok" as const,
  timestamp: "2026-12-26T12:00:00.000Z",
  uptimeSeconds: 120,
  checks: {
    postgres: { status: "up" as const, latencyMs: 3 },
    redis: { status: "up" as const, latencyMs: 1 },
  },
};

export interface MockAddress {
  id: string;
  label: string;
  recipientName: string;
  recipientPhone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  pincode: string;
  isDefault: boolean;
}

export const mockAddresses: MockAddress[] = [
  {
    id: "22222222-2222-4222-8222-222222222222",
    label: "Home",
    recipientName: "Aarav Sharma",
    recipientPhone: "9876543210",
    line1: "14 Malviya Nagar",
    line2: null,
    landmark: "Near Central Park",
    pincode: "302017",
    isDefault: true,
  },
];

export const mockCartSummary: Omit<
  CartSummaryDto,
  "subtotalPaise" | "deliveryFeePaise" | "discountPaise" | "totalPaise"
> & {
  subtotalPaise: string;
  deliveryFeePaise: string;
  discountPaise: string;
  totalPaise: string;
} = {
  id: "33333333-3333-4333-8333-333333333333",
  couponCode: null,
  itemCount: 1,
  subtotalPaise: "49900",
  deliveryFeePaise: "4000",
  discountPaise: "0",
  totalPaise: "53900",
};

export type SerializableOrderSummary = Omit<
  OrderSummaryDto,
  "subtotalPaise" | "deliveryFeePaise" | "discountPaise" | "totalPaise" | "subOrders"
> & {
  subtotalPaise: string;
  deliveryFeePaise: string;
  discountPaise: string;
  totalPaise: string;
  subOrders: Array<
    Omit<
      OrderSummaryDto["subOrders"][number],
      "subtotalPaise" | "deliveryFeePaise" | "commissionPaise" | "sellerNetPaise"
    > & {
      subtotalPaise: string;
      deliveryFeePaise: string;
      commissionPaise: string;
      sellerNetPaise: string;
    }
  >;
};

export interface MockServiceabilityResponse {
  pincode: string;
  serviceable: boolean;
  cityId: string | null;
  cityName: string | null;
  state: string | null;
  areaName: string | null;
  codEnabled: boolean;
}

const JAIPUR_CITY_ID = "10000000-0000-4000-8000-000000000001";

export const mockServiceablePincodes: Record<string, MockServiceabilityResponse> = {
  "302001": {
    pincode: "302001",
    serviceable: true,
    cityId: JAIPUR_CITY_ID,
    cityName: "Jaipur",
    state: "Rajasthan",
    areaName: "MI Road / Bapu Bazar",
    codEnabled: true,
  },
  "302015": {
    pincode: "302015",
    serviceable: true,
    cityId: JAIPUR_CITY_ID,
    cityName: "Jaipur",
    state: "Rajasthan",
    areaName: "Tonk Road / Gandhi Nagar",
    codEnabled: true,
  },
  "302017": {
    pincode: "302017",
    serviceable: true,
    cityId: JAIPUR_CITY_ID,
    cityName: "Jaipur",
    state: "Rajasthan",
    areaName: "Malviya Nagar / Jagatpura",
    codEnabled: true,
  },
  "302020": {
    pincode: "302020",
    serviceable: true,
    cityId: JAIPUR_CITY_ID,
    cityName: "Jaipur",
    state: "Rajasthan",
    areaName: "Mansarovar",
    codEnabled: true,
  },
  "302021": {
    pincode: "302021",
    serviceable: true,
    cityId: JAIPUR_CITY_ID,
    cityName: "Jaipur",
    state: "Rajasthan",
    areaName: "Vaishali Nagar / Chitrakoot",
    codEnabled: true,
  },
};

export const mockOrderSummary: SerializableOrderSummary = {
  id: "44444444-4444-4444-8444-444444444444",
  orderNumber: "PS-2026-0001",
  status: OrderStatus.CONFIRMED,
  subtotalPaise: "49900",
  deliveryFeePaise: "4000",
  discountPaise: "0",
  totalPaise: "53900",
  subOrders: [
    {
      id: "55555555-5555-4555-8555-555555555555",
      subOrderNumber: "PS-2026-0001-A",
      sellerId: "66666666-6666-4666-8666-666666666666",
      status: SubOrderStatus.CONFIRMED,
      subtotalPaise: "49900",
      deliveryFeePaise: "4000",
      commissionBps: 1000,
      commissionPaise: "4990",
      sellerNetPaise: "44910",
    },
  ],
};

export const mockRazorpayCheckout = {
  razorpayOrderId: "order_mock_petshelf_0001",
  amountPaise: mockOrderSummary.totalPaise,
  currency: "INR",
  keyId: "rzp_test_mock_placeholder",
};

export const mockWishlistProduct = {
  id: "77777777-7777-4777-8777-777777777701",
  title: "Royal Canin Maxi Adult Dry Dog Food",
  slug: "royal-canin-maxi-adult-dry-dog-food",
  species: "DOG",
  minPricePaise: "49900",
  avgRating: 4.6,
  reviewCount: 12,
  status: "APPROVED",
};
