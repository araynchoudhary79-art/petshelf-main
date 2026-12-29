import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { JobsOptions } from "bullmq";
import type { EnvConfigService } from "../../config/env-config.service.js";
import { QueueProducerService, type QueueLike } from "./queue-producer.service.js";
import { ALL_QUEUE_NAMES, DEFAULT_JOB_OPTIONS, QUEUE_NAMES } from "./queue.constants.js";

const mockEnv = { redisUrl: "redis://localhost:6379" } as unknown as EnvConfigService;

describe("QueueProducerService", () => {
  it("registers all 4 queues with exponential backoff and retention options", () => {
    assert.deepEqual(ALL_QUEUE_NAMES, [
      "notifications",
      "order-expiry",
      "media-opt",
      "settlements",
    ]);
    assert.equal(DEFAULT_JOB_OPTIONS[QUEUE_NAMES.NOTIFICATIONS].attempts, 5);
    assert.equal(DEFAULT_JOB_OPTIONS[QUEUE_NAMES.ORDER_EXPIRY].attempts, 3);
    assert.equal(DEFAULT_JOB_OPTIONS[QUEUE_NAMES.MEDIA_OPT].attempts, 3);
    assert.equal(DEFAULT_JOB_OPTIONS[QUEUE_NAMES.SETTLEMENTS].attempts, 3);

    for (const name of ALL_QUEUE_NAMES) {
      const opts = DEFAULT_JOB_OPTIONS[name];
      assert.deepEqual(opts.backoff, { type: "exponential", delay: 2000 });
      assert.deepEqual(opts.removeOnComplete, { count: 1000 });
      assert.equal(opts.removeOnFail, false);
    }
  });

  it("enqueues validated payloads across all 4 queues and closes cleanly on destroy", async () => {
    const recorded: Array<{
      queue: string;
      jobName: string;
      data: unknown;
      opts?: JobsOptions | undefined;
    }> = [];
    const closed: string[] = [];

    const producer = QueueProducerService.withFactory(mockEnv, (name): QueueLike => ({
      add: async (jobName, data, opts) => {
        recorded.push({ queue: name, jobName, data, opts });
        return { id: `job-${name}` };
      },
      close: async () => {
        closed.push(name);
      },
    }));

    const r1 = await producer.enqueueNotification({
      channel: "EMAIL",
      recipient: "buyer@petshelf.in",
      template: "order-confirmed",
      data: { orderNumber: "PS-JPR-001" },
    });
    const r2 = await producer.enqueueOrderExpiry(
      { orderId: "11111111-1111-4111-8111-111111111101", reason: "PAYMENT_TIMEOUT" },
      1800000,
    );
    const r3 = await producer.enqueueMediaOpt({
      productId: "70000000-0000-4000-8000-000000000001",
      mediaId: "40000000-0000-4000-8000-000000000001",
      sourceKey: "uploads/raw.png",
    });
    const r4 = await producer.enqueueSettlement({
      sellerId: "50000000-0000-4000-8000-000000000001",
      periodStart: "2026-12-01T00:00:00.000Z",
      periodEnd: "2026-12-07T23:59:59.000Z",
    });

    assert.deepEqual([r1.queued, r2.queued, r3.queued, r4.queued], [true, true, true, true]);
    assert.equal(recorded.length, 4);
    assert.equal(recorded[1]?.opts?.delay, 1800000);

    await producer.onModuleDestroy();
    assert.deepEqual(closed.sort(), [...ALL_QUEUE_NAMES].sort());
  });

  it("fails open gracefully when Redis/queue .add() rejects", async () => {
    const producer = QueueProducerService.withFactory(mockEnv, (): QueueLike => ({
      add: async () => {
        throw new Error("ECONNREFUSED");
      },
      close: async () => undefined,
    }));

    const result = await producer.enqueueOrderExpiry({
      orderId: "11111111-1111-4111-8111-111111111101",
      reason: "PAYMENT_TIMEOUT",
    });

    assert.equal(result.queued, false);
    assert.equal(result.queue, "order-expiry");
    assert.match(result.error ?? "", /ECONNREFUSED/);

    await producer.onModuleDestroy();
  });
});
