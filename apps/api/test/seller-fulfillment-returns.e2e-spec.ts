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

describe("Phase 3 Seller Fulfillment & Returns Lifecycle (E2E)", () => {
  it("enforces cross-seller SubOrder IDOR, fulfills CONFIRMED -> PACKED -> SHIPPED -> DELIVERED, and handles return windows", async (t) => {
    const prisma = new PrismaClient();
    const reachable = await canConnectToPostgres(prisma);
    if (!reachable) {
      await prisma.$disconnect();
      t.skip(
        "PostgreSQL is unreachable locally (DATABASE_URL unset or DB offline); skipping Phase 3 E2E test.",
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
      const login = async (email: string): Promise<string> => {
        const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password: demoPassword }),
        });
        assert.equal(res.status, 200);
        const body = (await res.json()) as Envelope<{ accessToken: string }>;
        return body.data!.accessToken;
      };

      const sellerAToken = await login("jaipurpetworld@petshelf.in");
      const sellerBToken = await login("pinkcitypaws@petshelf.in");
      const buyerToken = await login("buyer@petshelf.in");

      const sellerA = await prisma.seller.findFirstOrThrow({
        where: { user: { email: "jaipurpetworld@petshelf.in" } },
        include: { products: { include: { variants: true } } },
      });
      const buyer = await prisma.user.findUniqueOrThrow({ where: { email: "buyer@petshelf.in" } });
      const jaipur = await prisma.city.findUniqueOrThrow({ where: { slug: "jaipur" } });
      const variant = sellerA.products[0]!.variants[0]!;

      const order = await prisma.order.create({
        data: {
          orderNumber: `PS-E2E-${Date.now()}`,
          userId: buyer.id,
          cityId: jaipur.id,
          idempotencyKey: `e2e-p3-${Date.now()}`,
          status: "CONFIRMED",
          subtotalPaise: variant.pricePaise,
          deliveryFeePaise: 4000n,
          discountPaise: 0n,
          totalPaise: variant.pricePaise + 4000n,
          addressSnapshot: { city: "Jaipur", pincode: "302021" },
          subOrders: {
            create: {
              subOrderNumber: `PS-E2E-SUB-${Date.now()}`,
              sellerId: sellerA.id,
              status: "CONFIRMED",
              subtotalPaise: variant.pricePaise,
              deliveryFeePaise: 4000n,
              commissionBps: 1000,
              commissionPaise: variant.pricePaise / 10n,
              sellerNetPaise: variant.pricePaise - variant.pricePaise / 10n,
              items: {
                create: {
                  variantId: variant.id,
                  productTitle: sellerA.products[0]!.title,
                  variantName: variant.variantName,
                  sku: variant.sku,
                  quantity: 1,
                  unitMrpPaise: variant.mrpPaise,
                  unitPricePaise: variant.pricePaise,
                  lineTotalPaise: variant.pricePaise,
                },
              },
            },
          },
        },
        include: { subOrders: true },
      });

      const subOrderId = order.subOrders[0]!.id;

      // 1. Cross-seller IDOR: Seller B gets 403 on GET and PATCH
      const idorGet = await fetch(`${baseUrl}/api/v1/seller/sub-orders/${subOrderId}`, {
        headers: { Authorization: `Bearer ${sellerBToken}` },
      });
      assert.equal(idorGet.status, 403);

      const idorPatch = await fetch(`${baseUrl}/api/v1/seller/sub-orders/${subOrderId}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sellerBToken}`,
        },
        body: JSON.stringify({ status: "PACKED" }),
      });
      assert.equal(idorPatch.status, 403);

      // 2. Seller A progresses CONFIRMED -> PACKED -> SHIPPED -> DELIVERED
      for (const payload of [
        { status: "PACKED" },
        { status: "SHIPPED", courierName: "Delhivery", trackingNumber: "AWB-E2E-123" },
        { status: "DELIVERED" },
      ]) {
        const res = await fetch(`${baseUrl}/api/v1/seller/sub-orders/${subOrderId}/status`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${sellerAToken}`,
          },
          body: JSON.stringify(payload),
        });
        assert.equal(res.status, 200);
      }

      // 3. Buyer requests return within window -> 201 RETURN_REQUESTED
      const retRes = await fetch(`${baseUrl}/api/v1/sub-orders/${subOrderId}/return`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${buyerToken}`,
        },
        body: JSON.stringify({
          reason: "Package arrived torn open near the seal.",
          photoUrls: ["https://cdn.petshelf.in/returns/e2e-proof.webp"],
        }),
      });
      assert.equal(retRes.status, 201);
      const retBody = (await retRes.json()) as Envelope<{ status: string }>;
      assert.equal(retBody.data?.status, "RETURN_REQUESTED");

      // 4. Clean up test order
      await prisma.order.delete({ where: { id: order.id } });
    } finally {
      await app.close();
      await prisma.$disconnect();
    }
  });
});
