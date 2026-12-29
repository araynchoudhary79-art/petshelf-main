import { expect, test } from "@playwright/test";

const API_BASE = "**/api/v1";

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

const CAT_LITTER_DETAIL = {
  id: "cat-6",
  slug: "bentonite-lavender-cat-litter-10kg",
  title: "Ultra-Clumping Lavender Bentonite Cat Litter — 10 kg",
  brandName: "PurePaw",
  sellerName: "Vaishali Pet Care",
  species: "cat",
  category: "litter",
  lifeStage: "all",
  breedSize: "all",
  pricePaise: 69900,
  mrpPaise: 89900,
  rating: 4.8,
  reviewCount: 1,
  inStock: true,
  createdAt: "2026-12-22T10:00:00Z",
  description: "Dust-free lavender scented clumping bentonite cat litter.",
  images: [],
  variants: [
    {
      id: "cat-6-v1",
      label: "Standard Pack",
      sku: "CAT-6-STD",
      pricePaise: 69900,
      mrpPaise: 89900,
      stockQuantity: 10,
      inStock: true,
    },
  ],
  attributes: { Brand: "PurePaw", Species: "cat", Category: "litter" },
};

test.describe("Phase 4 Critical Journeys (Journeys 4–6)", () => {
  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
  });

  test("Journey 4: authenticates as SELLER and loads Seller Portal shell", async ({ page }) => {
    await page.route(`${API_BASE}/auth/me`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            id: "seller-user-1",
            email: "seller@petshelf.test",
            phone: "9876543211",
            fullName: "Priya Verma",
            role: "SELLER",
            isActive: true,
          },
        }),
      }),
    );

    await page.goto("/seller");
    await expect(page.getByRole("link", { name: /orders/i }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /products/i }).first()).toBeVisible();
  });

  test("Journey 5: authenticates as ADMIN and loads Admin Console shell", async ({ page }) => {
    await page.route(`${API_BASE}/auth/me`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            id: "admin-user-1",
            email: "admin@petshelf.test",
            phone: "9876543212",
            fullName: "Vikram Rathore",
            role: "ADMIN",
            isActive: true,
          },
        }),
      }),
    );

    await page.goto("/admin");
    await expect(page.getByRole("link", { name: /kyc/i }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /moderation/i }).first()).toBeVisible();
  });

  test("Journey 6: submits a verified review from a delivered order and displays it on PDP", async ({
    page,
  }) => {
    const reviews: Array<{
      id: string;
      authorName: string;
      rating: number;
      comment: string;
      verifiedPurchase: boolean;
      createdAt: string;
    }> = [];

    await page.route(`${API_BASE}/auth/me`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            id: "cust-1",
            email: "aarav@petshelf.test",
            phone: "9876543210",
            fullName: "Aarav Sharma",
            role: "CUSTOMER",
            isActive: true,
          },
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
    await page.route(`${API_BASE}/catalog/products/bentonite-lavender-cat-litter-10kg`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: CAT_LITTER_DETAIL }),
      }),
    );
    await page.route(`${API_BASE}/products/cat-6/reviews*`, async (route) => {
      if (route.request().method() === "POST") {
        const body = route.request().postDataJSON() as { rating: number; comment: string };
        reviews.push({
          id: "rev-e2e-1",
          authorName: "Aarav Sharma",
          rating: body.rating,
          comment: body.comment,
          verifiedPurchase: true,
          createdAt: "2026-12-27T10:00:00Z",
        });
        await route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({ success: true, data: { id: "rev-e2e-1", productId: "cat-6" } }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: reviews,
          meta: { page: 1, limit: 10, total: reviews.length, totalPages: 1 },
        }),
      });
    });

    await page.goto("/account/orders/ord-jaipur-1002");
    await page.getByRole("button", { name: /write review/i }).click();
    await page.getByRole("button", { name: "5 stars" }).click();
    await page
      .getByLabel(/your review/i)
      .fill("Fresh clumping litter delivered quickly in Jaipur!");
    await page.getByRole("button", { name: /submit review/i }).click();
    await expect(page.getByText(/your verified review has been submitted/i)).toBeVisible();

    await page.goto("/products/bentonite-lavender-cat-litter-10kg");
    await expect(page.getByText("Aarav Sharma")).toBeVisible();
    await expect(
      page.getByText("Fresh clumping litter delivered quickly in Jaipur!"),
    ).toBeVisible();
  });
});
