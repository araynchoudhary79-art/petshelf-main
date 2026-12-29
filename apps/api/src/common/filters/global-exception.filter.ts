import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Response } from "express";
import { ZodError } from "zod";
import { captureSentryException } from "../../observability/sentry.js";
import { RequestWithId, extractRequestId } from "../middleware/request-id.middleware.js";

export interface ErrorDetail {
  field: string;
  issue: string;
}

export interface ErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ErrorDetail[];
    requestId: string;
  };
}

interface NormalizedError {
  status: number;
  code: string;
  message: string;
  details?: ErrorDetail[];
}

const HTTP_STATUS_CODES: Record<number, string> = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  422: "UNPROCESSABLE_ENTITY",
  429: "TOO_MANY_REQUESTS",
  500: "INTERNAL_SERVER_ERROR",
};

function isPrismaKnownError(
  err: unknown,
): err is Error & { code: string; meta?: { target?: unknown } } {
  return (
    err instanceof Error &&
    err.name === "PrismaClientKnownRequestError" &&
    "code" in err &&
    typeof err.code === "string"
  );
}

function isPrismaValidationError(err: unknown): err is Error {
  return err instanceof Error && err.name === "PrismaClientValidationError";
}

function normalizeError(exception: unknown): NormalizedError {
  if (exception instanceof ZodError) {
    return {
      status: HttpStatus.BAD_REQUEST,
      code: "VALIDATION_ERROR",
      message: "Request validation failed",
      details: exception.issues.map((i) => ({
        field: i.path.join(".") || "body",
        issue: i.message,
      })),
    };
  }

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const res = exception.getResponse();
    const defaultCode = HTTP_STATUS_CODES[status] ?? `HTTP_${status}`;
    if (typeof res === "string") return { status, code: defaultCode, message: res };
    if (typeof res === "object" && res !== null) {
      const r = res as Record<string, unknown>;
      const code = typeof r.code === "string" ? r.code : defaultCode;
      if (Array.isArray(r.message)) {
        const details = r.message
          .filter((m): m is string => typeof m === "string")
          .map((issue) => ({ field: "request", issue }));
        return { status, code, message: "Request validation failed", details };
      }
      return {
        status,
        code,
        message: typeof r.message === "string" ? r.message : exception.message,
      };
    }
    return { status, code: defaultCode, message: exception.message };
  }

  if (isPrismaKnownError(exception)) {
    if (exception.code === "P2002") {
      const target = Array.isArray(exception.meta?.target)
        ? exception.meta.target.join(".")
        : "unique";
      return {
        status: HttpStatus.CONFLICT,
        code: "CONFLICT",
        message: "A record with this value already exists",
        details: [{ field: target, issue: "Must be unique" }],
      };
    }
    if (exception.code === "P2025") {
      return {
        status: HttpStatus.NOT_FOUND,
        code: "NOT_FOUND",
        message: "Requested record was not found",
      };
    }
    if (exception.code === "P2003") {
      return {
        status: HttpStatus.BAD_REQUEST,
        code: "FOREIGN_KEY_VIOLATION",
        message: "Invalid reference to related record",
      };
    }
    return {
      status: HttpStatus.BAD_REQUEST,
      code: "DATABASE_ERROR",
      message: `Database error (${exception.code})`,
    };
  }

  if (isPrismaValidationError(exception)) {
    return {
      status: HttpStatus.BAD_REQUEST,
      code: "DATABASE_VALIDATION_ERROR",
      message: "Invalid database query parameters",
    };
  }

  const hideDetails = process.env.NODE_ENV === "production" || process.env.NODE_ENV === "staging";
  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    code: "INTERNAL_SERVER_ERROR",
    message:
      !hideDetails && exception instanceof Error
        ? exception.message
        : "An unexpected error occurred",
  };
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<RequestWithId>();
    const response = ctx.getResponse<Response>();
    const requestId = extractRequestId(request);
    const { status, code, message, details } = normalizeError(exception);

    const payload: ErrorEnvelope = {
      success: false,
      error: { code, message, ...(details ? { details } : {}), requestId },
    };

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      captureSentryException(exception, {
        tags: { requestId, status: String(status), code },
      });
      this.logger.error(
        { requestId, status, code, err: exception instanceof Error ? exception : undefined },
        message,
      );
    } else {
      this.logger.warn({ requestId, status, code }, message);
    }

    response.status(status).setHeader("Content-Type", "application/problem+json").json(payload);
  }
}
