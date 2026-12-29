import { BadRequestException, Body, Injectable, Param, PipeTransform, Query } from "@nestjs/common";
import { z, type ZodTypeAny } from "zod";

export interface ValidationIssueDetail {
  path: string;
  message: string;
  code: string;
}

@Injectable()
export class ZodValidationPipe<T extends ZodTypeAny> implements PipeTransform<unknown, z.infer<T>> {
  private readonly effectiveSchema: ZodTypeAny;

  constructor(schema: T) {
    this.effectiveSchema = schema instanceof z.ZodObject ? schema.strip() : schema;
  }

  transform(value: unknown): z.infer<T> {
    const result = this.effectiveSchema.safeParse(value);
    if (!result.success) {
      const details: ValidationIssueDetail[] = result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
        code: issue.code,
      }));
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details,
      });
    }
    return result.data as z.infer<T>;
  }
}

export function ZodBody<T extends ZodTypeAny>(schema: T): ParameterDecorator {
  return Body(new ZodValidationPipe(schema));
}

export function ZodQuery<T extends ZodTypeAny>(schema: T): ParameterDecorator {
  return Query(new ZodValidationPipe(schema));
}

export function ZodParams<T extends ZodTypeAny>(schema: T): ParameterDecorator {
  return Param(new ZodValidationPipe(schema));
}
