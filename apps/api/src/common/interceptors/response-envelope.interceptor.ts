import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Observable, map } from "rxjs";

export const SKIP_RESPONSE_ENVELOPE_KEY = "petshelf:skip_response_envelope";

export function SkipResponseEnvelope(): MethodDecorator & ClassDecorator {
  return SetMetadata(SKIP_RESPONSE_ENVELOPE_KEY, true);
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface SuccessEnvelope<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

function isPaginationMeta(value: unknown): value is PaginationMeta {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.page === "number" &&
    typeof r.limit === "number" &&
    typeof r.total === "number" &&
    typeof r.totalPages === "number"
  );
}

function isSuccessEnvelope(value: unknown): value is SuccessEnvelope<unknown> {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  return r.success === true && "data" in r;
}

function isPaginatedPayload(value: unknown): value is { data: unknown; meta: PaginationMeta } {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  return "data" in r && "meta" in r && isPaginationMeta(r.meta);
}

@Injectable()
export class ResponseEnvelopeInterceptor<T> implements NestInterceptor<T, SuccessEnvelope<T> | T> {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<SuccessEnvelope<T> | T> {
    const skip = this.reflector.getAllAndOverride<boolean | undefined>(SKIP_RESPONSE_ENVELOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) {
      return next.handle();
    }

    return next.handle().pipe(
      map((payload) => {
        if (isSuccessEnvelope(payload)) return payload as SuccessEnvelope<T>;
        if (isPaginatedPayload(payload)) {
          return { success: true, data: payload.data as T, meta: payload.meta };
        }
        return { success: true, data: payload };
      }),
    );
  }
}
