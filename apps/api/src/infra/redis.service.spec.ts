import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EnvConfigService } from "../config/env-config.service.js";
import { withTimeout } from "./prisma.service.js";
import { RedisService } from "./redis.service.js";

describe("RedisService", () => {
  it("handles client 'error' events gracefully without throwing unhandled errors", async () => {
    const envConfig = { redisUrl: "redis://127.0.0.1:1" } as EnvConfigService;
    const service = new RedisService(envConfig);
    try {
      const client = service.getClient();
      assert.ok(client.listenerCount("error") >= 1);
      assert.doesNotThrow(() => {
        client.emit("error", new Error("Simulated Redis disconnect"));
      });
    } finally {
      service.getClient().disconnect();
    }
  });

  it("times out a hanging ping within the bounded window and returns ok: false", async () => {
    const envConfig = { redisUrl: "redis://127.0.0.1:1" } as EnvConfigService;
    const service = new RedisService(envConfig);
    const client = service.getClient() as unknown as {
      status: string;
      connect: () => Promise<void>;
      ping: () => Promise<string>;
      disconnect: () => void;
    };
    const origConnect = client.connect;
    const origPing = client.ping;
    client.connect = async () => {
      // Never resolves to simulate a stalled socket
      await new Promise(() => {});
    };
    client.ping = async () => "PONG";

    try {
      const start = Date.now();
      const result = await service.ping(60);
      const elapsed = Date.now() - start;
      assert.equal(result.ok, false);
      assert.ok(elapsed < 500, `Expected bounded timeout (<500ms), got ${elapsed}ms`);
    } finally {
      client.connect = origConnect;
      client.ping = origPing;
      client.disconnect();
    }
  });
});

describe("withTimeout", () => {
  it("resolves promptly when promise finishes before timeout", async () => {
    const value = await withTimeout(Promise.resolve("ok"), 500);
    assert.equal(value, "ok");
  });

  it("rejects promptly when promise exceeds timeout", async () => {
    await assert.rejects(
      () => withTimeout(new Promise(() => {}), 40),
      /Health check timed out after 40ms/,
    );
  });
});
