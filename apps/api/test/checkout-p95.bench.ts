import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { Module, type INestApplication } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_FILTER, APP_INTERCEPTOR, NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import "reflect-metadata";
import { GlobalExceptionFilter } from "../src/common/filters/global-exception.filter.js";
import { ResponseEnvelopeInterceptor } from "../src/common/interceptors/response-envelope.interceptor.js";
import { validateEnv } from "../src/config/env.schema.js";
import { InfraModule } from "../src/infra/infra.module.js";
import { PrismaService } from "../src/infra/prisma.service.js";
import { AuditLogModule } from "../src/modules/audit/audit-log.module.js";
import { AuthModule } from "../src/modules/auth/auth.module.js";
import { TokenService } from "../src/modules/auth/token.service.js";
import { CartModule } from "../src/modules/cart/cart.module.js";
import { LedgerModule } from "../src/modules/ledger/ledger.module.js";
import { CustomerOrdersService } from "../src/modules/orders/customer-orders.service.js";
import { OrdersController } from "../src/modules/orders/orders.controller.js";
import { OrdersService } from "../src/modules/orders/orders.service.js";
import { PaymentsService } from "../src/modules/payments/payments.service.js";
import {
  RAZORPAY_GATEWAY,
  type RazorpayGateway,
} from "../src/modules/payments/razorpay.gateway.js";
import { WebhooksController } from "../src/modules/payments/webhooks.controller.js";
import { setupPostgresTestHarness } from "./helpers/postgres-test-harness.js";
import {
  createTestCategory,
  createTestCity,
  createTestProductWithVariant,
  createTestSeller,
} from "./helpers/test-factories.js";

const WARMUP_RUNS = 5;
const MEASURED_RUNS = 30;
const P95_BUDGET_MS = 600;

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  const idx = Math.max(0, Math.min(sorted.length - 1, rank));
  return sorted[idx] ?? 0;
}

async function runBenchmark(): Promise<void> {
  const harness = await setupPostgresTestHarness();
  let app: INestApplication | undefined;

  try {
    process.env.NODE_ENV = "test";
    process.env.PORT = "4000";
    process.env.DATABASE_URL = harness.databaseUrl;
    process.env.REDIS_URL = "redis://127.0.0.1:6379";
    process.env.CORS_ALLOWED_ORIGINS = "https://petshelf.in";
    process.env.JWT_ACCESS_SECRET = "bench_access_secret_more_than_32_characters_00001";
    process.env.JWT_REFRESH_SECRET = "bench_refresh_secret_more_than_32_characters_00002";
    process.env.ENCRYPTION_KEY_HEX =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    process.env.RAZORPAY_KEY_ID = "rzp_test_bench";
    process.env.RAZORPAY_KEY_SECRET = "rzp_test_bench_secret";
    process.env.RAZORPAY_WEBHOOK_SECRET = "rzp_test_bench_webhook_secret";
    process.env.RAZORPAY_MODE = "test";

    let seq = 0;
    const mockGateway: RazorpayGateway = {
      createOrder: async (input) => {
        seq++;
        return {
          id: `order_bench_${seq}`,
          amountPaise: input.amountPaise,
          currency: input.currency,
          status: "created",
        };
      },
      fetchOrderPayments: async () => [],
      createRefund: async (paymentId, amountPaise) => ({
        id: `rfnd_bench_${paymentId.slice(0, 8)}`,
        paymentId,
        amountPaise,
        currency: "INR",
        status: "processed",
      }),
    };

    @Module({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: validateEnv,
        }),
        InfraModule,
        AuditLogModule,
        AuthModule,
        CartModule,
        LedgerModule,
      ],
      controllers: [OrdersController, WebhooksController],
      providers: [
        { provide: RAZORPAY_GATEWAY, useValue: mockGateway },
        PaymentsService,
        OrdersService,
        CustomerOrdersService,
        { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
        { provide: APP_FILTER, useClass: GlobalExceptionFilter },
      ],
    })
    class CheckoutBenchModule {}

    app = await NestFactory.create(CheckoutBenchModule, { logger: false, rawBody: true });
    app.use(cookieParser());
    app.setGlobalPrefix("api/v1", { exclude: ["health"] });
    await app.listen(0, "127.0.0.1");

    const addr = app.getHttpServer().address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    const prisma = app.get(PrismaService);
    const tokenService = app.get(TokenService);

    const city = await createTestCity(prisma);
    const pincode = `30${String(Math.floor(Math.random() * 9000 + 1000))}`;
    const pin = await prisma.serviceablePincode.create({
      data: { pincode, cityId: city.id, areaName: "Vaishali Nagar", isServiceable: true },
    });
    const seller = await createTestSeller(prisma, city.id);
    await prisma.sellerServiceArea.create({
      data: {
        sellerId: seller.seller.id,
        pincodeId: pin.id,
        deliveryFeePaise: 4900n,
        isActive: true,
      },
    });
    const category = await createTestCategory(prisma);
    const { variant } = await createTestProductWithVariant(prisma, {
      sellerId: seller.seller.id,
      categoryId: category.id,
      mrpPaise: 120000n,
      pricePaise: 95000n,
      stockQuantity: 1000,
    });

    const user = await prisma.user.create({
      data: {
        email: `bench-${randomUUID().slice(0, 8)}@petshelf.test`,
        passwordHash: "hash",
        fullName: "Benchmark Buyer",
        role: "CUSTOMER",
      },
    });
    const address = await prisma.address.create({
      data: {
        userId: user.id,
        cityId: city.id,
        label: "Home",
        recipientName: "Benchmark Buyer",
        recipientPhone: "9876543210",
        line1: "1 Bench Street",
        pincode,
        isDefault: true,
      },
    });
    const cart = await prisma.cart.create({ data: { userId: user.id } });
    const accessToken = tokenService.signAccessToken({ id: user.id, role: "CUSTOMER" }).accessToken;

    const runSingleCheckout = async (): Promise<number> => {
      await prisma.cartItem.create({
        data: { cartId: cart.id, variantId: variant.id, quantity: 1 },
      });
      const start = performance.now();
      const res = await fetch(`${baseUrl}/api/v1/orders/checkout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
          "Idempotency-Key": `bench-${randomUUID()}`,
        },
        body: JSON.stringify({ addressId: address.id }),
      });
      const elapsedMs = performance.now() - start;
      assert.equal(res.status, 201, `Unexpected checkout HTTP status ${res.status}`);
      await res.json();
      return elapsedMs;
    };

    for (let i = 0; i < WARMUP_RUNS; i++) {
      await runSingleCheckout();
    }

    const latenciesMs: number[] = [];
    for (let i = 0; i < MEASURED_RUNS; i++) {
      latenciesMs.push(await runSingleCheckout());
    }

    const sorted = [...latenciesMs].sort((a, b) => a - b);
    const min = sorted[0] ?? 0;
    const p50 = percentile(sorted, 50);
    const p95 = percentile(sorted, 95);
    const p99 = percentile(sorted, 99);
    const max = sorted[sorted.length - 1] ?? 0;

    console.log(
      `Checkout p95 Benchmark (${WARMUP_RUNS} warmup + ${MEASURED_RUNS} sequential HTTP requests)`,
    );
    console.log(
      `  min=${min.toFixed(2)}ms  p50=${p50.toFixed(2)}ms  p95=${p95.toFixed(2)}ms  p99=${p99.toFixed(2)}ms  max=${max.toFixed(2)}ms`,
    );

    assert.ok(
      p95 < P95_BUDGET_MS,
      `Checkout p95 latency ${p95.toFixed(2)}ms exceeded ${P95_BUDGET_MS}ms budget`,
    );
  } finally {
    if (app) {
      await app.close();
    }
    await harness.teardown();
  }
}

runBenchmark().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
