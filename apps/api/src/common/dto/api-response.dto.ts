import { applyDecorators, type Type } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from "@nestjs/swagger";
import { PaginationMetaDto } from "./pagination-query.dto.js";

export class ErrorDetailDto {
  @ApiProperty({ example: "pincode" })
  field!: string;

  @ApiProperty({ example: "Must be a valid 6-digit Indian PIN code" })
  issue!: string;
}

export class ErrorObjectDto {
  @ApiProperty({ example: "VALIDATION_ERROR" })
  code!: string;

  @ApiProperty({ example: "Request validation failed" })
  message!: string;

  @ApiPropertyOptional({ type: [ErrorDetailDto] })
  details?: ErrorDetailDto[];

  @ApiProperty({ example: "550e8400-e29b-41d4-a716-446655440000" })
  requestId!: string;
}

export class ErrorEnvelopeDto {
  @ApiProperty({ example: false, enum: [false] })
  success!: false;

  @ApiProperty({ type: ErrorObjectDto })
  error!: ErrorObjectDto;
}

export function ApiStandardErrorResponses(): ReturnType<typeof applyDecorators> {
  return applyDecorators(
    ApiExtraModels(ErrorEnvelopeDto, ErrorObjectDto, ErrorDetailDto),
    ApiBadRequestResponse({
      description: "Validation error or malformed request",
      type: ErrorEnvelopeDto,
    }),
    ApiUnauthorizedResponse({
      description: "Missing, invalid, or expired authentication credentials",
      type: ErrorEnvelopeDto,
    }),
    ApiForbiddenResponse({
      description: "Authenticated user lacks required role or ownership",
      type: ErrorEnvelopeDto,
    }),
    ApiNotFoundResponse({
      description: "Requested resource was not found",
      type: ErrorEnvelopeDto,
    }),
    ApiConflictResponse({
      description: "Resource conflict (duplicate key or idempotency mismatch)",
      type: ErrorEnvelopeDto,
    }),
    ApiTooManyRequestsResponse({
      description: "Rate limit exceeded",
      type: ErrorEnvelopeDto,
    }),
  );
}

interface EnvelopeOptions {
  description?: string;
  isArray?: boolean;
  status?: 200 | 201;
}

export function ApiEnvelopeResponse<TModel extends Type<unknown>>(
  model: TModel,
  options: EnvelopeOptions = {},
): ReturnType<typeof applyDecorators> {
  const decorator = options.status === 201 ? ApiCreatedResponse : ApiOkResponse;
  return applyDecorators(
    ApiExtraModels(model),
    decorator({
      description: options.description ?? "Successful response",
      schema: {
        type: "object",
        required: ["success", "data"],
        properties: {
          success: { type: "boolean", enum: [true] },
          data: options.isArray
            ? { type: "array", items: { $ref: getSchemaPath(model) } }
            : { $ref: getSchemaPath(model) },
        },
      },
    }),
  );
}

export function ApiPaginatedEnvelopeResponse<TModel extends Type<unknown>>(
  model: TModel,
  description = "Paginated response",
): ReturnType<typeof applyDecorators> {
  return applyDecorators(
    ApiExtraModels(model, PaginationMetaDto),
    ApiOkResponse({
      description,
      schema: {
        type: "object",
        required: ["success", "data", "meta"],
        properties: {
          success: { type: "boolean", enum: [true] },
          data: { type: "array", items: { $ref: getSchemaPath(model) } },
          meta: { $ref: getSchemaPath(PaginationMetaDto) },
        },
      },
    }),
  );
}
