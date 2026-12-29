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

const JAIPUR_302001 = {
  pincode: "302001",
  serviceable: true,
  cityId: "10000000-0000-4000-8000-000000000001",
  cityName: "Jaipur",
  state: "Rajasthan",
  areaName: "MI Road / Bapu Bazar",
  codEnabled: true,
};

async function mockServiceability(page: Page) {
  await page.route(`${API_BASE}/serviceability/check*`, async (route) => {
    const url = new URL(route.request().url());
    const pincode = url.searchParams.get("pincode") ?? "";
    if (pincode === "302001") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: JAIPUR_302001 }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: {
          pincode,
          serviceable: false,
          cityId: null,
          cityName: null,
          state: null,
          areaName: null,
          codEnabled: false,
        },
      }),
    });
  });
}

test.describe("Phase 1 Exit Gate: Auth, Addresses & Jaipur PIN", () => {
  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
  });

  test("checks Jaipur PIN serviceability and persists selection across reload", async ({
    page,
  }) => {
    await mockServiceability(page);
    await page.route(`${API_BASE}/auth/me`, (route) =>
      route.fulfill({
        status: 401,
        contentType: "application/problem+json",
        body: JSON.stringify({
          success: false,
          error: { code: "UNAUTHORIZED", message: "Auth required", requestId: "e2e-1" },
        }),
      }),
    );

    await page.goto("/");
    await page.getByRole("button", { name: /change delivery location/i }).click();

    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/delivery pin code/i).fill("123");
    await dialog.getByRole("button", { name: /check availability/i }).click();
    await expect(dialog.getByRole("alert")).toContainText("Enter a valid 6-digit Indian PIN code.");

    await dialog.getByLabel(/delivery pin code/i).fill("302001");
    await dialog.getByRole("button", { name: /check availability/i }).click();
    await expect(dialog.getByText(/mi road \/ bapu bazar/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /jaipur — 302001/i })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("button", { name: /jaipur — 302001/i })).toBeVisible();
  });

  test("validates and completes customer registration flow", async ({ page }) => {
    let registered = false;
    await page.route(`${API_BASE}/auth/me`, (route) =>
      route.fulfill(
        registered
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
                error: { code: "UNAUTHORIZED", message: "Auth required", requestId: "e2e-2" },
              }),
            },
      ),
    );
    await page.route(`${API_BASE}/auth/register`, (route) => {
      registered = true;
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { accessToken: "e2e-token", expiresIn: 900, user: MOCK_USER },
        }),
      });
    });

    await page.goto("/register");
    await page.getByLabel(/full name/i).fill("Aarav Sharma");
    await page.getByLabel(/email address/i).fill("aarav@petshelf.test");
    await page.getByLabel(/^password/i).fill("Password123!");
    await page.getByLabel(/confirm password/i).fill("Mismatch123!");
    await page.getByRole("button", { name: /create account/i }).click();
    await expect(page.getByRole("alert")).toContainText("Passwords do not match");

    await page.getByLabel(/confirm password/i).fill("Password123!");
    await page.getByRole("button", { name: /create account/i }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("button", { name: /aarav sharma/i })).toBeVisible();
  });

  test("redirects unauthenticated users to login and back to /account/addresses", async ({
    page,
  }) => {
    let loggedIn = false;
    await page.route(`${API_BASE}/auth/me`, (route) =>
      route.fulfill(
        loggedIn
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
                error: { code: "UNAUTHORIZED", message: "Auth required", requestId: "e2e-3" },
              }),
            },
      ),
    );
    await page.route(`${API_BASE}/auth/login`, (route) => {
      loggedIn = true;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { accessToken: "e2e-token", expiresIn: 900, user: MOCK_USER },
        }),
      });
    });
    await page.route(`${API_BASE}/addresses`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: [] }),
      }),
    );

    await page.goto("/account/addresses");
    await expect(page).toHaveURL(/\/login\?next=%2Faccount%2Faddresses/);

    await page.getByLabel(/email address/i).fill("aarav@petshelf.test");
    await page.getByLabel(/password/i).fill("Password123!");
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL("/account/addresses");
    await expect(page.getByRole("heading", { name: "Saved Addresses" })).toBeVisible();
  });

  test("creates a new Jaipur address with PIN serviceability check", async ({ page }) => {
    await mockServiceability(page);
    const saved: Array<Record<string, unknown>> = [];

    await page.route(`${API_BASE}/auth/me`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: MOCK_USER }),
      }),
    );
    await page.route(`${API_BASE}/addresses`, async (route) => {
      if (route.request().method() === "POST") {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        const created = {
          id: "addr-e2e-1",
          line2: null,
          landmark: null,
          isDefault: false,
          ...body,
        };
        saved.push(created);
        await route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({ success: true, data: created }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: saved }),
      });
    });

    await page.goto("/account/addresses");
    await page.getByRole("button", { name: /add address/i }).click();

    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/recipient name/i).fill("Aarav Sharma");
    await dialog.getByLabel(/mobile number/i).fill("9876543210");
    await dialog.getByLabel(/address line 1/i).fill("12 MI Road");
    await dialog.getByLabel(/pin code/i).fill("302001");
    await dialog.getByRole("button", { name: /check pin/i }).click();
    await expect(dialog.getByText(/mi road \/ bapu bazar is serviceable/i)).toBeVisible();

    await dialog.getByRole("button", { name: /save address/i }).click();
    await expect(page.getByText("12 MI Road")).toBeVisible();
  });
});
