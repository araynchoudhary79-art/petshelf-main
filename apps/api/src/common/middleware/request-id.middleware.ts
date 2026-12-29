import { randomUUID } from "node:crypto";
import { Injectable, NestMiddleware } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

export const REQUEST_ID_HEADER = "x-request-id";

export type RequestWithId = Request & { id?: string | number };

export function extractRequestId(request: RequestWithId): string {
  if (request.id !== undefined) {
    return String(request.id);
  }
  const header = request.headers[REQUEST_ID_HEADER];
  if (typeof header === "string" && header.trim().length > 0) {
    return header.trim();
  }
  return randomUUID();
}

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: RequestWithId, res: Response, next: NextFunction): void {
    const requestId = extractRequestId(req);
    req.id = requestId;
    req.headers[REQUEST_ID_HEADER] = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);
    next();
  }
}
