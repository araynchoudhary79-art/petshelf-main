import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Optional,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { randomUUID } from "node:crypto";
import { RedisService } from "../../infra/redis.service.js";
import {
  RATE_LIMIT_KEY,
  RATE_LIMIT_TIERS,
  type RateLimitConfig,
  type RateLimitMetadata,
} from "../decorators/rate-limit.decorator.js";

interface HttpRequestLike {
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
  socket?: { remoteAddress?: string };
}

interface HttpResponseLike {
  setHeader(name: string, value: string): unknown;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetEpochSeconds: number;
  retryAfterSeconds: number;
}

export interface RateLimitStore {
  consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult>;
}

const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

local window_start = now - window_ms
redis.call('ZREMRANGEBYSCORE', key, '-inf', window_start)
local current = redis.call('ZCARD', key)

if current < limit then
  redis.call('ZADD', key, now, member)
  redis.call('PEXPIRE', key, window_ms)
  return {1, limit - current - 1, math.ceil((now + window_ms) / 1000), 0}
else
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local reset_ms = now + window_ms
  if #oldest >= 2 then
    reset_ms = tonumber(oldest[2]) + window_ms
  end
  local retry_after = math.max(1, math.ceil((reset_ms - now) / 1000))
  return {0, 0, math.ceil(reset_ms / 1000), retry_after}
end
`;

export class InMemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, number[]>();

  async consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    const now = Date.now();
    const windowMs = windowSeconds * 1000;
    const windowStart = now - windowMs;

    const timestamps = (this.buckets.get(key) ?? []).filter((ts) => ts > windowStart);

    if (timestamps.length < limit) {
      timestamps.push(now);
      this.buckets.set(key, timestamps);
      return {
        allowed: true,
        remaining: limit - timestamps.length,
        resetEpochSeconds: Math.ceil((now + windowMs) / 1000),
        retryAfterSeconds: 0,
      };
    }

    const oldest = timestamps[0] ?? now;
    const resetMs = oldest + windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetMs - now) / 1000));
    this.buckets.set(key, timestamps);
    return {
      allowed: false,
      remaining: 0,
      resetEpochSeconds: Math.ceil(resetMs / 1000),
      retryAfterSeconds,
    };
  }
}

export function extractClientIp(req: HttpRequestLike): string {
  return req.ip ?? req.socket?.remoteAddress ?? "unknown";
}

export const RATE_LIMIT_STORE = Symbol("RATE_LIMIT_STORE");

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly fallbackStore = new InMemoryRateLimitStore();

  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
    @Optional() @Inject(RATE_LIMIT_STORE) private readonly customStore?: RateLimitStore,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const metadata = this.reflector.getAllAndOverride<RateLimitMetadata | undefined>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (metadata === "none") {
      return true;
    }

    const config: RateLimitConfig =
      metadata === undefined
        ? RATE_LIMIT_TIERS.general
        : typeof metadata === "string"
          ? RATE_LIMIT_TIERS[metadata]
          : metadata;

    const http = context.switchToHttp();
    const req = http.getRequest<HttpRequestLike>();
    const res = http.getResponse<HttpResponseLike>();

    const ip = extractClientIp(req);
    const tierKey = config.keyPrefix ?? "custom";
    const key = `rl:${tierKey}:${ip}`;

    const result = await this.consume(key, config.limit, config.windowSeconds);

    res.setHeader("X-RateLimit-Limit", String(config.limit));
    res.setHeader("X-RateLimit-Remaining", String(result.remaining));
    res.setHeader("X-RateLimit-Reset", String(result.resetEpochSeconds));

    if (!result.allowed) {
      res.setHeader("Retry-After", String(result.retryAfterSeconds));
      throw new HttpException(
        {
          code: "RATE_LIMIT_EXCEEDED",
          message: `Too many requests. Retry after ${result.retryAfterSeconds}s.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  private async consume(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<RateLimitResult> {
    if (this.customStore) {
      return this.customStore.consume(key, limit, windowSeconds);
    }

    try {
      const client = this.redis.getClient();
      if (client.status === "wait") {
        await client.connect();
      }
      const now = Date.now();
      const windowMs = windowSeconds * 1000;
      const member = `${now}-${randomUUID()}`;
      const raw = (await client.eval(
        SLIDING_WINDOW_LUA,
        1,
        key,
        String(now),
        String(windowMs),
        String(limit),
        member,
      )) as [number, number, number, number];

      return {
        allowed: Number(raw[0]) === 1,
        remaining: Number(raw[1]),
        resetEpochSeconds: Number(raw[2]),
        retryAfterSeconds: Number(raw[3]),
      };
    } catch {
      if (process.env.NODE_ENV === "test") {
        return this.fallbackStore.consume(key, limit, windowSeconds);
      }
      throw new HttpException(
        {
          code: "RATE_LIMIT_BACKEND_UNAVAILABLE",
          message: "Rate limiting service is temporarily unavailable.",
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }
}
