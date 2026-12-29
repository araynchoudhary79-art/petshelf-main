import type { IncomingMessage, ServerResponse } from "node:http";
import type { Params } from "nestjs-pino";
import { REQUEST_ID_HEADER, extractRequestId } from "../middleware/request-id.middleware.js";

export function createPinoConfig(): Params {
  const isProd = process.env.NODE_ENV === "production";
  return {
    pinoHttp: {
      level: process.env.LOG_LEVEL ?? (isProd ? "info" : "debug"),
      genReqId: (req: IncomingMessage, res: ServerResponse): string => {
        const id = extractRequestId(req as Parameters<typeof extractRequestId>[0]);
        res.setHeader(REQUEST_ID_HEADER, id);
        return id;
      },
      redact: {
        paths: ["req.headers.authorization", "req.headers.cookie", "*.password", "*.token"],
        censor: "[REDACTED]",
      },
    },
  };
}
