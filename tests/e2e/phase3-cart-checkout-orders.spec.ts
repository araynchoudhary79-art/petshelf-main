import { expect, test, type Page } from "@playwright/test";

const API_BASE = "**/api/v1";

const MOCK_USER = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "aarav@petshelf.test",
  phone: "9876543210",
  fullName: "Aarav Sharma",
  role: "CUSTOMER",
  isActive: true,
};

const MOCK_ADDRESS = {
  id: "addr-1",
  label: "Home",
  recipientName: "Aarav Sharma",
  recipientPhone: "9876543210",
  line1: "14 Malviya Nagar",
  line2: null,
  landmark: "Near Central Park",
  pincode: "302017",
  isDefault: true,
};

const MOCK_CART = {
  id: "cart-1",
  couponCode: null as string | null,
  itemCount: 2,
  sellerGroups: [
    {
      sellerId: "seller-pink-city",
      sellerName: "Pink City Pets",
      subtotalPaise: 100000,
      shippingPaise: 0,
      items: [
        {
          id: "item-1",
          productId: "cat-1",
          variantId: "cat-1-v1",
          slug: "royal-canin-maxi-adult-4kg",
          title: "Royal Canin Maxi Adult Dry Dog Food — 4 kg",
          variantLabel: "Standard Pack",
          sellerId: "seller-pink-city",
          sellerName: "Pink City Pets",
          unitPricePaise: 100000,
          quantity: 1,
          stockQuantity: 5,
          lineTotalPaise: 100000,
        },
      ],
    },
    {
      sellerId: "seller-vaishali",
      sellerName: "Vaishali Pet Care",
      subtotalPaise: 50000,
      shippingPaise: 4000,
      items: [
        {
          id: "item-2",
          productId: "cat-5",
          variantId: "cat-5-v1",
          slug: "whiskas-ocean-fish-adult-cat-food",
          title: "Whiskas Ocean Fish Dry Cat Food — 1.2 kg",
          variantLabel: "Standard Pack",
          sellerId: "seller-vaishali",
          sellerName: "Vaishali Pet Care",
          unitPricePaise: 50000,
          quantity: 1,
          stockQuantity: 5,
          lineTotalPaise: 50000,
        },
      ],
    },
  ],
  subtotalPaise: 150000,
  discountPaise: 0,
  shippingPaise: 4000,
  taxPaise: 18000,
  grandTotalPaise: 172000,
  hasStockIssue: false,
};

const DELIVERED_ORDER = {
  id: "ord-jaipur-1002",
  orderNumber: "PS-2026-1002",
  createdAt: "2026-12-10T10:00:00Z",
  paymentMethod: "UPI / Razorpay",
  status: "DELIVERED",
  shippingAddress: "14 Malviya Nagar, Jaipur — 302017",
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
};

async function mockCommonAuth(page: Page) {
  await page.route(`${API_BASE}/auth/me`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: MOCK_USER }),
    }),
  );
  await page.route(`${API_BASE}/serviceability/check*`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: {
          pincode: "302017",
          serviceable: true,
          cityId: "city-jaipur",
          cityName: "Jaipur",
          state: "Rajasthan",
          areaName: "Malviya Nagar",
          codEnabled: true,
        },
      }),
    }),
  );
}

test.describe("Phase 3 Exit Gate: Cart, Razorpay Checkout, Orders & Returns", () => {
  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
  });

  test("groups cart by seller, updates quantity, and applies coupon JAIPUR10", async ({ page }) => {
    await mockCommonAuth(page);
    const cartState = structuredClone(MOCK_CART);

    await page.route(`${API_BASE}/cart`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: cartState }),
      }),
    );
    await page.route(`${API_BASE}/cart/items/*`, (route) => {
      const item = cartState.sellerGroups[0]!.items[0]!;
      item.quantity = 2;
      item.lineTotalPaise = 200000;
      cartState.sellerGroups[0]!.subtotalPaise = 200000;
      cartState.subtotalPaise = 250000;
      cartState.taxPaise = 30000;
      cartState.grandTotalPaise = 284000;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: cartState }),
      });
    });
    await page.route(`${API_BASE}/cart/coupon`, (route) => {
      cartState.couponCode = "JAIPUR10";
      cartState.discountPaise = 25000;
      cartState.grandTotalPaise = 256000;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: cartState }),
      });
    });

    await page.goto("/cart");
    await expect(page.getByText("Pink City Pets")).toBeVisible();
    await expect(page.getByText("Vaishali Pet Care")).toBeVisible();

    await page.getByRole("button", { name: /increase quantity for royal canin/i }).click();
    await expect(page.getByText("₹2,000").first()).toBeVisible();

    await page.getByLabel(/coupon code/i).fill("JAIPUR10");
    await page.getByRole("button", { name: /^apply$/i }).click();
    await expect(page.getByText("JAIPUR10 applied")).toBeVisible();
    await expect(page.getByText("-₹250")).toBeVisible();
  });

  test("completes Razorpay test mode checkout with Idempotency-Key and redirects", async ({
    page,
  }) => {
    await mockCommonAuth(page);
    let seenIdempotencyKey: string | null = null;

    await page.addInitScript(() => {
      (window as unknown as Record<string, unknown>).Razorpay = class {
        options: {
          order_id: string;
          handler: (res: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => void;
        };
        constructor(options: typeof this.options) {
          this.options = options;
        }
        on() {}
        open() {
          this.options.handler({
            razorpay_order_id: this.options.order_id,
            razorpay_payment_id: "pay_e2e_1",
            razorpay_signature: "sig_e2e_1",
          });
        }
      };
    });

    await page.route(`${API_BASE}/addresses`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: [MOCK_ADDRESS] }),
      }),
    );
    await page.route(`${API_BASE}/cart`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: MOCK_CART }),
      }),
    );
    await page.route(`${API_BASE}/orders/checkout`, (route) => {
      seenIdempotencyKey = route.request().headers()["idempotency-key"] ?? null;
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            orderId: "ord-jaipur-1002",
            orderNumber: "PS-2026-1002",
            razorpay: {
              keyId: "rzp_test_petshelf",
              razorpayOrderId: "order_rzp_e2e",
              amountPaise: 172000,
              currency: "INR",
            },
          },
        }),
      });
    });
    await page.route(`${API_BASE}/payments/razorpay/verify`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { orderId: "ord-jaipur-1002", status: "CONFIRMED" },
        }),
      }),
    );
    await page.route(`${API_BASE}/orders/ord-jaipur-1002`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: DELIVERED_ORDER }),
      }),
    );

    await page.goto("/checkout");
    await page
      .getByRole("button", { name: /place order/i })
      .first()
      .click();

    await expect(page).toHaveURL("/orders/ord-jaipur-1002/confirmation");
    expect(seenIdempotencyKey).toBeTruthy();
  });

  test("shows Retry Payment banner when Razorpay modal is dismissed", async ({ page }) => {
    await mockCommonAuth(page);

    await page.addInitScript(() => {
      (window as unknown as Record<string, unknown>).Razorpay = class {
        options: { modal?: { ondismiss?: () => void } };
        constructor(options: typeof this.options) {
          this.options = options;
        }
        on() {}
        open() {
          this.options.modal?.ondismiss?.();
        }
      };
    });

    await page.route(`${API_BASE}/addresses`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: [MOCK_ADDRESS] }),
      }),
    );
    await page.route(`${API_BASE}/cart`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: MOCK_CART }),
      }),
    );
    await page.route(`${API_BASE}/orders/checkout`, (route) =>
      route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            orderId: "ord-jaipur-1002",
            orderNumber: "PS-2026-1002",
            razorpay: {
              keyId: "rzp_test_petshelf",
              razorpayOrderId: "order_rzp_e2e",
              amountPaise: 172000,
              currency: "INR",
            },
          },
        }),
      }),
    );

    await page.goto("/checkout");
    await page
      .getByRole("button", { name: /place order/i })
      .first()
      .click();
    await expect(page.getByText(/payment was cancelled/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /retry payment/i })).toBeVisible();
  });

  test("shows tracking timeline, courier/AWB, WriteReviewModal, and ReturnRequestModal", async ({
    page,
  }) => {
    await mockCommonAuth(page);
    await page.route(`${API_BASE}/orders/ord-jaipur-1002`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: DELIVERED_ORDER }),
      }),
    );

    await page.goto("/account/orders/ord-jaipur-1002");
    await expect(page.getByText(/JPR-EXP-77109/i)).toBeVisible();
    await expect(page.getByText("CONFIRMED")).toBeVisible();
    await expect(page.getByText("PACKED")).toBeVisible();
    await expect(page.getByText("SHIPPED")).toBeVisible();
    await expect(page.getByText("DELIVERED").first()).toBeVisible();

    await page.getByRole("button", { name: /write review/i }).click();
    await expect(page.getByRole("dialog", { name: /write a verified review/i })).toBeVisible();
    await page.getByRole("button", { name: /close dialog/i }).click();

    await page.getByRole("button", { name: /request return/i }).click();
    await expect(page.getByRole("dialog", { name: /request a return/i })).toBeVisible();
  });
});
