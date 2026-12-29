import { Controller, HttpCode, HttpStatus, Post, Req, type RawBodyRequest } from "@nestjs/common";
import { ApiHeader, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { RateLimit } from "../../common/decorators/rate-limit.decorator.js";
import {
  ApiEnvelopeResponse,
  ApiStandardErrorResponses,
} from "../../common/dto/api-response.dto.js";
import { RazorpayWebhookAckDto } from "./dto/webhooks.openapi.dto.js";
import { PaymentsService, type WebhookResult } from "./payments.service.js";

/**
 * Razorpay server-to-server webhook endpoint.
 * Intentionally bypasses JwtAuthGuard, RolesGuard, and CsrfGuard; authenticity
 * is verified via HMAC-SHA256 (`X-Razorpay-Signature`) over `req.rawBody`.
 */
@ApiTags("webhooks")
@ApiStandardErrorResponses()
@RateLimit("none")
@Controller("webhooks")
export class WebhooksController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post("razorpay")
  @HttpCode(HttpStatus.OK)
  @ApiHeader({
    name: "X-Razorpay-Signature",
    required: true,
    description: "Mandatory HMAC-SHA256 hex digest of raw request body",
  })
  @ApiHeader({
    name: "X-Razorpay-Event-Id",
    required: false,
    description: "Idempotency event identifier from Razorpay",
  })
  @ApiOperation({ summary: "Handle Razorpay payment and refund webhooks" })
  @ApiEnvelopeResponse(RazorpayWebhookAckDto)
  handleRazorpay(@Req() req: RawBodyRequest<Request>): Promise<WebhookResult> {
    const sigHeader = req.headers["x-razorpay-signature"];
    const eventIdHeader = req.headers["x-razorpay-event-id"];
    return this.paymentsService.handleWebhook(
      req.rawBody,
      typeof sigHeader === "string" ? sigHeader : undefined,
      typeof eventIdHeader === "string" ? eventIdHeader : undefined,
      req.body,
    );
  }
}
