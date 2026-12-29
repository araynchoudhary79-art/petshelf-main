import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import type { Request } from "express";
import { EnvConfigService } from "../../config/env-config.service.js";

export const CSRF_HEADER_NAME = "x-requested-with";
export const CSRF_HEADER_VALUE = "XMLHttpRequest";

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly envConfig: EnvConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();

    const rawHeader = req.headers[CSRF_HEADER_NAME];
    const headerValue = typeof rawHeader === "string" ? rawHeader.trim() : "";

    if (headerValue.toLowerCase() !== CSRF_HEADER_VALUE.toLowerCase()) {
      throw new ForbiddenException({
        code: "CSRF_VALIDATION_FAILED",
        message: "Missing or invalid X-Requested-With header",
      });
    }

    const allowedOrigins = new Set(this.envConfig.corsAllowedOrigins);

    const originHeader = req.headers.origin;
    if (typeof originHeader === "string" && originHeader.trim().length > 0) {
      if (!allowedOrigins.has(originHeader.trim())) {
        throw new ForbiddenException({
          code: "CSRF_VALIDATION_FAILED",
          message: "Request origin is not allowed",
        });
      }
      return true;
    }

    const refererHeader = req.headers.referer;
    if (typeof refererHeader === "string" && refererHeader.trim().length > 0) {
      let refererOrigin: string;
      try {
        refererOrigin = new URL(refererHeader.trim()).origin;
      } catch {
        throw new ForbiddenException({
          code: "CSRF_VALIDATION_FAILED",
          message: "Malformed Referer header",
        });
      }

      if (!allowedOrigins.has(refererOrigin)) {
        throw new ForbiddenException({
          code: "CSRF_VALIDATION_FAILED",
          message: "Request referer origin is not allowed",
        });
      }
    }

    return true;
  }
}
