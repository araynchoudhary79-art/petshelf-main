import { SetMetadata } from "@nestjs/common";

export const RATE_LIMIT_KEY = "petshelf:rate_limit";

export type RateLimitTier = "auth" | "pincode" | "general" | "none";

export interface RateLimitConfig {
  limit: number;
  windowSeconds: number;
  keyPrefix?: string;
}

export const RATE_LIMIT_TIERS: Record<Exclude<RateLimitTier, "none">, RateLimitConfig> = {
  auth: { limit: 5, windowSeconds: 60, keyPrefix: "auth" },
  pincode: { limit: 30, windowSeconds: 60, keyPrefix: "pincode" },
  general: { limit: 100, windowSeconds: 60, keyPrefix: "general" },
};

export type RateLimitMetadata = RateLimitTier | RateLimitConfig;

export function RateLimit(tierOrConfig: RateLimitMetadata): MethodDecorator & ClassDecorator {
  return SetMetadata(RATE_LIMIT_KEY, tierOrConfig);
}
