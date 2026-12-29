import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HttpStatus } from "@nestjs/common";
import type { Response } from "express";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { RedisService } from "../../infra/redis.service.js";
import { HealthController } from "./health.controller.js";

function createMockResponse(): { res: Response; getStatus: () => number } {
  let statusCode = 0;
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
  } as unknown as Response;
  return { res, getStatus: () => statusCode };
}

describe("HealthController", () => {
  it("returns 200 ok when both postgres and redis pings succeed", async () => {
    const prisma = { ping: async () => ({ ok: true, latencyMs: 5 }) } as PrismaService;
    const redis = { ping: async () => ({ ok: true, latencyMs: 2 }) } as RedisService;
    const controller = new HealthController(prisma, redis);
    const { res, getStatus } = createMockResponse();

    const body = await controller.check(res);
    assert.equal(getStatus(), HttpStatus.OK);
    assert.equal(body.status, "ok");
    assert.equal(body.checks.postgres.status, "up");
    assert.equal(body.checks.redis.status, "up");
  });

  it("returns 503 with degraded status and checks when postgres ping fails", async () => {
    const prisma = { ping: async () => ({ ok: false, latencyMs: 10 }) } as PrismaService;
    const redis = { ping: async () => ({ ok: true, latencyMs: 2 }) } as RedisService;
    const controller = new HealthController(prisma, redis);
    const { res, getStatus } = createMockResponse();

    const body = await controller.check(res);
    assert.equal(getStatus(), HttpStatus.SERVICE_UNAVAILABLE);
    assert.equal(body.status, "degraded");
    assert.equal(body.checks.postgres.status, "down");
    assert.equal(body.checks.redis.status, "up");
  });

  it("returns 503 with degraded status and checks when redis ping fails", async () => {
    const prisma = { ping: async () => ({ ok: true, latencyMs: 4 }) } as PrismaService;
    const redis = { ping: async () => ({ ok: false, latencyMs: 15 }) } as RedisService;
    const controller = new HealthController(prisma, redis);
    const { res, getStatus } = createMockResponse();

    const body = await controller.check(res);
    assert.equal(getStatus(), HttpStatus.SERVICE_UNAVAILABLE);
    assert.equal(body.status, "degraded");
    assert.equal(body.checks.postgres.status, "up");
    assert.equal(body.checks.redis.status, "down");
  });
});
