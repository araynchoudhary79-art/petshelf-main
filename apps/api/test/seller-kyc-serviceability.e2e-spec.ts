import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NestFactory } from "@nestjs/core";
import { PrismaClient } from "@prisma/client";
import { runSeed } from "../prisma/seed.js";

async function canConnectToPostgres(prisma: PrismaClient): Promise<boolean> {
  if (!process.env.DATABASE_URL) {
    return false;
  }
  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

interface Envelope<T> {
  success: boolean;
  data?: T;
}

describe("Phase 1 Seller KYC & Serviceability Lifecycle (E2E)", () => {
  it("runs onboarding -> admin KYC approve -> service areas -> admin suspend -> refresh 401", async (t) => {
    const prisma = new PrismaClient();
    const reachable = await canConnectToPostgres(prisma);
    if (!reachable) {
      await prisma.$disconnect();
      t.skip(
        "PostgreSQL is unreachable locally (DATABASE_URL unset or DB offline); skipping Phase 1 E2E test.",
      );
      return;
    }

    await runSeed(prisma);
    const { AppModule } = await import("../src/app.module.js");
    const app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix("api/v1", { exclude: ["health"] });
    await app.listen(0);
    const baseUrl = await app.getUrl();

    try {
      const demoPassword = process.env.SEED_DEMO_PASSWORD ?? "PetShelf@Demo2026";
      const uniqueEmail = `e2e-seller-${Date.now()}@petshelf.in`;

      // 1. Register customer
      const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "E2E Seller",
          email: uniqueEmail,
          phone: `+9198${String(Date.now()).slice(-8)}`,
          password: demoPassword,
        }),
      });
      assert.equal(regRes.status, 201);
      const refreshCookie = regRes.headers.get("set-cookie") ?? "";
      const regBody = (await regRes.json()) as Envelope<{
        accessToken: string;
        user: { id: string };
      }>;
      const customerToken = regBody.data!.accessToken;
      const customerId = regBody.data!.user.id;

      // 2. Submit seller onboarding
      const jaipur = await prisma.city.findUniqueOrThrow({ where: { slug: "jaipur" } });
      const onboardRes = await fetch(`${baseUrl}/api/v1/seller/onboarding`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${customerToken}`,
        },
        body: JSON.stringify({
          businessName: `E2E Pet Store ${Date.now()}`,
          cityId: jaipur.id,
          pan: "ABCDE1234F",
          pickupAddress: "Shop 10, Vaishali Nagar, Jaipur",
          pickupPincode: "302021",
          kycDocKeys: ["kyc/e2e-pan.webp"],
        }),
      });
      assert.equal(onboardRes.status, 201);
      const onboardBody = (await onboardRes.json()) as Envelope<{ id: string; kycStatus: string }>;
      assert.equal(onboardBody.data?.kycStatus, "PENDING");
      const sellerId = onboardBody.data!.id;

      // 3. Check onboarding status
      const statusRes = await fetch(`${baseUrl}/api/v1/seller/onboarding/status`, {
        headers: { Authorization: `Bearer ${customerToken}` },
      });
      const statusBody = (await statusRes.json()) as Envelope<{
        hasProfile: boolean;
        kycStatus: string;
      }>;
      assert.equal(statusBody.data?.hasProfile, true);
      assert.equal(statusBody.data?.kycStatus, "PENDING");

      // 4. Admin login & list PENDING sellers
      const adminLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@petshelf.in", password: demoPassword }),
      });
      const adminLogin = (await adminLoginRes.json()) as Envelope<{ accessToken: string }>;
      const adminToken = adminLogin.data!.accessToken;

      const listRes = await fetch(`${baseUrl}/api/v1/admin/sellers?kycStatus=PENDING`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(listRes.status, 200);

      // 5. Admin approves seller
      const approveRes = await fetch(`${baseUrl}/api/v1/admin/sellers/${sellerId}/kyc`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ status: "APPROVED" }),
      });
      assert.equal(approveRes.status, 200);

      const auditCount = await prisma.auditLog.count({
        where: { entityType: "SELLER", entityId: sellerId, action: "SELLER_KYC_UPDATED" },
      });
      assert.ok(auditCount >= 1);

      // 6. Seller configures Jaipur service areas and fails on out-of-city PIN
      const sellerLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: uniqueEmail, password: demoPassword }),
      });
      const sellerLogin = (await sellerLoginRes.json()) as Envelope<{ accessToken: string }>;
      const sellerToken = sellerLogin.data!.accessToken;

      const areaOkRes = await fetch(`${baseUrl}/api/v1/seller/service-areas`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sellerToken}`,
        },
        body: JSON.stringify({ pincodes: ["302021", "302017"], deliveryFeePaise: 4000 }),
      });
      assert.equal(areaOkRes.status, 201);

      const areaBadRes = await fetch(`${baseUrl}/api/v1/seller/service-areas`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sellerToken}`,
        },
        body: JSON.stringify({ pincodes: ["110001"], deliveryFeePaise: 4000 }),
      });
      assert.equal(areaBadRes.status, 400);

      // 7. Admin suspends user -> refresh token revoked (401)
      const suspendRes = await fetch(`${baseUrl}/api/v1/admin/users/${customerId}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ isActive: false, reason: "E2E suspension check" }),
      });
      assert.equal(suspendRes.status, 200);

      const refreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
        method: "POST",
        headers: {
          Cookie: refreshCookie,
          "X-Requested-With": "XMLHttpRequest",
        },
      });
      assert.equal(refreshRes.status, 401);
    } finally {
      await app.close();
      await prisma.$disconnect();
    }
  });
});
