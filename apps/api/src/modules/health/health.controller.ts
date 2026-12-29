import { Controller, Get, HttpStatus, Res } from "@nestjs/common";
import type { Response } from "express";
import { RateLimit } from "../../common/decorators/rate-limit.decorator.js";
import { SkipResponseEnvelope } from "../../common/interceptors/response-envelope.interceptor.js";
import { PrismaService } from "../../infra/prisma.service.js";
import { RedisService } from "../../infra/redis.service.js";

export interface HealthDependencyCheck {
  status: "up" | "down";
  latencyMs: number;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  timestamp: string;
  uptimeSeconds: number;
  checks: {
    postgres: HealthDependencyCheck;
    redis: HealthDependencyCheck;
  };
}

@SkipResponseEnvelope()
@RateLimit("none")
@Controller("health")
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  async check(@Res({ passthrough: true }) res: Response): Promise<HealthResponse> {
    const [postgres, redis] = await Promise.all([this.prisma.ping(), this.redis.ping()]);
    const allHealthy = postgres.ok && redis.ok;

    const payload: HealthResponse = {
      status: allHealthy ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      checks: {
        postgres: { status: postgres.ok ? "up" : "down", latencyMs: postgres.latencyMs },
        redis: { status: redis.ok ? "up" : "down", latencyMs: redis.latencyMs },
      },
    };

    res.status(allHealthy ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return payload;
  }
}
