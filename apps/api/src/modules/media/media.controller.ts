import { Controller, HttpCode, HttpStatus, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import {
  ApiEnvelopeResponse,
  ApiStandardErrorResponses,
} from "../../common/dto/api-response.dto.js";
import { ZodBody } from "../../common/pipes/zod-validation.pipe.js";
import { CurrentUser, Roles } from "../auth/auth.decorators.js";
import type { AuthenticatedUser } from "../auth/auth.types.js";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";
import { RolesGuard } from "../auth/guards/roles.guard.js";
import {
  MediaOptimizeService,
  mediaOptimizeRequestSchema,
  type MediaOptimizeRequest,
  type MediaOptimizeResponse,
} from "./media-optimize.service.js";
import {
  KycPresignViewRequestDto,
  KycPresignViewRequestSchema,
  KycPresignViewResponseDto,
  PresignMediaRequestDto,
  PresignMediaRequestSchema,
  PresignMediaResponseDto,
  type KycPresignViewRequest,
  type KycPresignViewResponse,
  type PresignMediaRequest,
  type PresignMediaResponse,
} from "./media-presign.dto.js";
import { MediaPresignService } from "./media-presign.service.js";

@ApiTags("media")
@ApiBearerAuth("access-token")
@ApiStandardErrorResponses()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller("media")
export class MediaController {
  constructor(
    private readonly presignService: MediaPresignService,
    private readonly optimizeService: MediaOptimizeService,
  ) {}

  @Post("presign")
  @Roles("CUSTOMER", "SELLER", "ADMIN")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Generate a 5-minute presigned PUT URL scoped by role and purpose",
    description:
      "PRODUCT_IMAGE and KYC_DOCUMENT are restricted to SELLER/ADMIN. RETURN_PROOF is restricted to CUSTOMER/ADMIN. Object keys are UUID-scoped under the authenticated userId.",
  })
  @ApiBody({ type: PresignMediaRequestDto })
  @ApiEnvelopeResponse(PresignMediaResponseDto)
  presign(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(PresignMediaRequestSchema) body: PresignMediaRequest,
  ): Promise<PresignMediaResponse> {
    return this.presignService.createPresignedUpload(body, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Post("kyc/presign-view")
  @Roles("ADMIN")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Generate an audited 60-second presigned GET URL for a private KYC document (ADMIN only)",
  })
  @ApiBody({ type: KycPresignViewRequestDto })
  @ApiEnvelopeResponse(KycPresignViewResponseDto)
  presignKycView(
    @CurrentUser() admin: AuthenticatedUser,
    @ZodBody(KycPresignViewRequestSchema) body: KycPresignViewRequest,
    @Req() req: Request,
  ): Promise<KycPresignViewResponse> {
    const ipAddress = req.ip ?? req.socket?.remoteAddress ?? null;
    return this.presignService.createKycViewUrl(
      body.key,
      { userId: admin.userId, role: admin.role },
      ipAddress,
    );
  }

  @Post("optimize")
  @Roles("SELLER", "ADMIN")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Enqueue WebP image optimization for a seller-owned product upload",
  })
  optimize(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(mediaOptimizeRequestSchema) body: MediaOptimizeRequest,
  ): Promise<MediaOptimizeResponse> {
    return this.optimizeService.enqueueOptimization(body, {
      userId: user.userId,
      role: user.role,
    });
  }
}
