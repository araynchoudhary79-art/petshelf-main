import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { Redis } from "ioredis";
import { EnvConfigService } from "../config/env-config.service.js";
import { HEALTH_PING_TIMEOUT_MS, withTimeout, type PingResult } from "./prisma.service.js";

export const DEFAULT_REDIS_CONNECT_TIMEOUT_MS = 5000;
export const DEFAULT_REDIS_COMMAND_TIMEOUT_MS = 2000;

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;

  constructor(private readonly envConfig: EnvConfigService) {
    this.client = new Redis(this.envConfig.redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      connectTimeout: this.envConfig.redisConnectTimeoutMs ?? DEFAULT_REDIS_CONNECT_TIMEOUT_MS,
      commandTimeout: this.envConfig.redisCommandTimeoutMs ?? DEFAULT_REDIS_COMMAND_TIMEOUT_MS,
    });
    this.client.on("error", (err: Error) => {
      this.logger.warn(`Redis client error: ${err.message}`);
    });
  }

  getClient(): Redis {
    return this.client;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status !== "end") {
      await this.client.quit();
    }
  }

  async ping(timeoutMs: number = HEALTH_PING_TIMEOUT_MS): Promise<PingResult> {
    const start = Date.now();
    try {
      const check = (async (): Promise<string> => {
        if (this.client.status === "wait") {
          await this.client.connect();
        }
        return this.client.ping();
      })();
      const reply = await withTimeout(check, timeoutMs);
      return { ok: reply === "PONG", latencyMs: Date.now() - start };
    } catch {
      return { ok: false, latencyMs: Date.now() - start };
    }
  }
}
