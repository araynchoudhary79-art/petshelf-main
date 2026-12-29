import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiTags } from "@nestjs/swagger";
import {
  AddressIdParamSchema,
  CreateAddressSchema,
  UpdateAddressSchema,
  type AddressIdParam,
  type CreateAddressInput,
  type UpdateAddressInput,
} from "@petshelf/shared-types";
import type { Address } from "@prisma/client";
import {
  ApiEnvelopeResponse,
  ApiStandardErrorResponses,
} from "../../common/dto/api-response.dto.js";
import { ZodBody, ZodParams } from "../../common/pipes/zod-validation.pipe.js";
import { CurrentUser } from "../auth/auth.decorators.js";
import type { AuthenticatedUser } from "../auth/auth.types.js";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";
import { AddressesService } from "./addresses.service.js";
import {
  AddressResponseDto,
  CreateAddressRequestDto,
  DeleteResultDto,
  UpdateAddressRequestDto,
} from "./dto/addresses.openapi.dto.js";

@ApiTags("addresses")
@ApiBearerAuth("access-token")
@ApiStandardErrorResponses()
@UseGuards(JwtAuthGuard)
@Controller("addresses")
export class AddressesController {
  constructor(private readonly addressesService: AddressesService) {}

  @Get()
  @ApiOperation({ summary: "List current user's saved addresses" })
  @ApiEnvelopeResponse(AddressResponseDto, { isArray: true })
  list(@CurrentUser() user: AuthenticatedUser): Promise<Address[]> {
    return this.addressesService.list(user.userId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Add a new address (validated against serviceable pincodes)" })
  @ApiBody({ type: CreateAddressRequestDto })
  @ApiEnvelopeResponse(AddressResponseDto, { status: 201 })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateAddressSchema) body: CreateAddressInput,
  ): Promise<Address> {
    return this.addressesService.create(user.userId, body);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Update an address owned by the current user" })
  @ApiParam({ name: "id", example: "22222222-2222-4222-8222-222222222201" })
  @ApiBody({ type: UpdateAddressRequestDto })
  @ApiEnvelopeResponse(AddressResponseDto)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(AddressIdParamSchema) params: AddressIdParam,
    @ZodBody(UpdateAddressSchema) body: UpdateAddressInput,
  ): Promise<Address> {
    return this.addressesService.update(user.userId, params.id, body);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Delete an address owned by the current user" })
  @ApiParam({ name: "id", example: "22222222-2222-4222-8222-222222222201" })
  @ApiEnvelopeResponse(DeleteResultDto)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParams(AddressIdParamSchema) params: AddressIdParam,
  ): Promise<{ deleted: true; id: string }> {
    return this.addressesService.remove(user.userId, params.id);
  }
}
