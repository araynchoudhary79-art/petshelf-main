import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { ApiErrorResponse } from "@petshelf/shared-types";
import { captureSentryException } from "../../observability/sentry.js";

interface HttpRequestLike {
  headers: Record<string, string | string[] | undefined>;
}

interface HttpResponseLike {
  setHeader(name: string, value: string): unknown;
  status(code: number): HttpResponseLike;
  json(body: ApiErrorResponse): unknown;
}

function resolveRequestId(req: HttpRequestLike): string {
  const incoming = req.headers["x-request-id"];
  if (typeof incoming === "string" && incoming.trim().length > 0 && incoming.length <= 128) {
    return incoming.trim();
  }
  return randomUUID();
}

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<HttpRequestLike>();
    const res = ctx.getResponse<HttpResponseLike>();

    const requestId = resolveRequestId(req);
    res.setHeader("X-Request-Id", requestId);

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = "INTERNAL_SERVER_ERROR";
    let message = "An unexpected error occurred";
    let details: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const response = exception.getResponse();

      if (typeof response === "string") {
        code = HttpStatus[status] ?? "HTTP_ERROR";
        message = response;
      } else if (typeof response === "object" && response !== null) {
        const body = response as Record<string, unknown>;
        code = typeof body.code === "string" ? body.code : (HttpStatus[status] ?? "HTTP_ERROR");
        message =
          typeof body.message === "string"
            ? body.message
            : Array.isArray(body.message)
              ? body.message.join("; ")
              : exception.message;
        if (body.details !== undefined) {
          details = body.details;
        }
      }
    } else if (
      process.env.NODE_ENV !== "production" &&
      process.env.NODE_ENV !== "staging" &&
      exception instanceof Error
    ) {
      message = exception.message;
    }

    const errorBody: ApiErrorResponse["error"] = {
      code,
      message,
      requestId,
      ...(details !== undefined ? { details } : {}),
    };

    const payload: ApiErrorResponse = {
      success: false,
      error: errorBody,
    };

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      captureSentryException(exception, {
        tags: { requestId, status: String(status), code },
      });
    }

    res.status(status).json(payload);
  }
}
