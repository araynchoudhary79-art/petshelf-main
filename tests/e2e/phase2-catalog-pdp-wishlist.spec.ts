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

const DOG_PRODUCT = {
  id: "cat-1",
  slug: "royal-canin-maxi-adult-4kg",
  title: "Royal Canin Maxi Adult Dry Dog Food — 4 kg",
  brandName: "Royal Canin",
  sellerName: "Pink City Pets",
  species: "dog",
  category: "food",
  lifeStage: "adult",
  breedSize: "large",
  pricePaise: 249900,
  mrpPaise: 299900,
  rating: 4.7,
  reviewCount: 128,
  badgeLabel: "Jaipur Fast",
  inStock: true,
  createdAt: "2026-12-20T10:00:00Z",
};

const DOG_PRODUCT_2 = {
  id: "cat-2",
  slug: "drools-focus-puppy-super-premium",
  title: "Drools Focus Puppy Super Premium Food — 4 kg",
  brandName: "Drools",
  sellerName: "Mansarovar Pet Hub",
  species: "dog",
  category: "food",
  lifeStage: "puppy-kitten",
  breedSize: "medium",
  pricePaise: 149900,
  mrpPaise: 185000,
  rating: 4.4,
  reviewCount: 61,
  inStock: true,
  createdAt: "2026-12-18T10:00:00Z",
};

const PRODUCT_DETAIL = {
  ...DOG_PRODUCT,
  description: "Balanced nutrition for large breed adult dogs sourced in Jaipur.",
  images: [],
  variants: [
    {
      id: "cat-1-v1",
      label: "Standard Pack",
      sku: "CAT-1-STD",
      pricePaise: 249900,
      mrpPaise: 299900,
      stockQuantity: 14,
      inStock: true,
    },
    {
      id: "cat-1-v2",
      label: "Value Pack (2x)",
      sku: "CAT-1-VAL",
      pricePaise: 462300,
      mrpPaise: 599800,
      stockQuantity: 6,
      inStock: true,
    },
    {
      id: "cat-1-v3",
      label: "Jumbo Pack",
      sku: "CAT-1-JMB",
      pricePaise: 649700,
      mrpPaise: 899700,
      stockQuantity: 0,
      inStock: false,
    },
  ],
  attributes: { Brand: "Royal Canin", Species: "dog", Category: "food" },
};

async function mockAuth(page: Page, authenticated: boolean) {
  await page.route(`${API_BASE}/auth/me`, (route) =>
    route.fulfill(
      authenticated
        ? {
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ success: true, data: MOCK_USER }),
          }
        : {
            status: 401,
            contentType: "application/problem+json",
            body: JSON.stringify({
              success: false,
              error: { code: "UNAUTHORIZED", message: "Auth required", requestId: "e2e-401" },
            }),
          },
    ),
  );
}

test.describe("Phase 2 Exit Gate: Search, Catalog, PDP & Wishlist", () => {
  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
  });

  test("shows debounced search suggestions, navigates to /search, and persists recent search", async ({
    page,
  }) => {
    await mockAuth(page, false);
    await page.route(`${API_BASE}/catalog/products*`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { items: [DOG_PRODUCT, DOG_PRODUCT_2], total: 2, page: 1, limit: 6, totalPages: 1 },
        }),
      }),
    );

    await page.goto("/");
    const searchInput = page.getByRole("searchbox", { name: /search pet products/i });
    await searchInput.fill("royal");
    await expect(page.getByText(/royal canin maxi adult/i).first()).toBeVisible();

    await searchInput.press("Enter");
    await expect(page).toHaveURL(/\/search\?q=royal/);

    await page.reload();
    await page.getByRole("searchbox", { name: /search pet products/i }).click();
    await expect(page.getByLabel("Recent searches").getByText("royal")).toBeVisible();
  });

  test("syncs faceted filters to URL, persists on reload, and clears all filters", async ({
    page,
  }) => {
    await mockAuth(page, false);
    await page.route(`${API_BASE}/catalog/products*`, (route) => {
      const url = new URL(route.request().url());
      const brand = url.searchParams.get("brand");
      const items = brand === "Drools" ? [DOG_PRODUCT_2] : [DOG_PRODUCT, DOG_PRODUCT_2];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { items, total: items.length, page: 1, limit: 6, totalPages: 1 },
        }),
      });
    });

    await page.goto("/species/dog");
    await expect(page.getByText(/royal canin maxi adult/i)).toBeVisible();

    await page.getByLabel("Brand").selectOption("Drools");
    await expect(page).toHaveURL(/brand=Drools/);
    await expect(page.getByText("Brand: Drools")).toBeVisible();

    await page.reload();
    await expect(page.getByText("Brand: Drools")).toBeVisible();

    await page.getByRole("button", { name: /clear all/i }).click();
    await expect(page).toHaveURL("/species/dog");
  });

  test("switches PDP variants dynamically and disables Add to Cart for out-of-stock pack", async ({
    page,
  }) => {
    await mockAuth(page, false);
    await page.route(`${API_BASE}/catalog/products/royal-canin-maxi-adult-4kg`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: PRODUCT_DETAIL }),
      }),
    );
    await page.route(`${API_BASE}/products/*/reviews*`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: [],
          meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
        }),
      }),
    );

    await page.goto("/products/royal-canin-maxi-adult-4kg");
    await expect(page.getByText("₹2,499")).toBeVisible();
    await expect(page.getByRole("button", { name: /add to cart/i })).toBeEnabled();

    await page.getByRole("button", { name: /value pack \(2x\)/i }).click();
    await expect(page.getByText("₹4,623")).toBeVisible();
    await expect(page.getByText(/sku: cat-1-val/i)).toBeVisible();

    const jumbo = page.getByRole("button", { name: /jumbo pack/i });
    await expect(jumbo).toHaveAttribute("aria-disabled", "true");
    await jumbo.click();
    await expect(page.getByRole("button", { name: /^out of stock$/i })).toBeDisabled();
  });

  test("toggles wishlist on PDP, verifies it on /account/wishlist, and removes it", async ({
    page,
  }) => {
    let wishlisted = false;
    await mockAuth(page, true);
    await page.route(`${API_BASE}/catalog/products/royal-canin-maxi-adult-4kg`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: PRODUCT_DETAIL }),
      }),
    );
    await page.route(`${API_BASE}/products/*/reviews*`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: [],
          meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
        }),
      }),
    );
    await page.route(`${API_BASE}/wishlist`, (route) => {
      if (route.request().method() === "POST") {
        wishlisted = true;
        return route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({ success: true, data: { productId: DOG_PRODUCT.id } }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: wishlisted ? [{ id: "w-1", productId: DOG_PRODUCT.id, ...DOG_PRODUCT }] : [],
        }),
      });
    });
    await page.route(`${API_BASE}/wishlist/*`, (route) => {
      wishlisted = false;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { deleted: true, productId: DOG_PRODUCT.id },
        }),
      });
    });

    await page.goto("/products/royal-canin-maxi-adult-4kg");
    await page.getByRole("button", { name: /add to wishlist/i }).click();
    await expect(page.getByRole("button", { name: /remove from wishlist/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await page.goto("/account/wishlist");
    await expect(page.getByText(/royal canin maxi adult/i)).toBeVisible();
    await page.getByRole("button", { name: /remove from wishlist/i }).click();
    await expect(page.getByText(/your wishlist is empty/i)).toBeVisible();
  });
});
