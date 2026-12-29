import { Controller, Get } from "@nestjs/common";
import { ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { RateLimit } from "../../common/decorators/rate-limit.decorator.js";
import {
  ApiEnvelopeResponse,
  ApiStandardErrorResponses,
} from "../../common/dto/api-response.dto.js";
import { ZodQuery } from "../../common/pipes/zod-validation.pipe.js";
import { CitiesService } from "./cities.service.js";
import {
  CityDto,
  ServiceabilityQuerySchema,
  ServiceabilityResponseDto,
  type ServiceabilityQuery,
} from "./dto/cities.openapi.dto.js";
import { ServiceabilityService } from "./serviceability.service.js";

@ApiTags("catalog")
@ApiStandardErrorResponses()
@Controller("cities")
export class CitiesController {
  constructor(private readonly citiesService: CitiesService) {}

  @Get()
  @ApiOperation({ summary: "List active cities" })
  @ApiEnvelopeResponse(CityDto, { isArray: true })
  listCities(): Promise<CityDto[]> {
    return this.citiesService.getActiveCities();
  }
}

@ApiTags("catalog")
@ApiStandardErrorResponses()
@Controller("serviceability")
export class ServiceabilityController {
  constructor(private readonly serviceabilityService: ServiceabilityService) {}

  @Get("check")
  @RateLimit("pincode")
  @ApiOperation({ summary: "Check PIN code serviceability and COD availability" })
  @ApiQuery({ name: "pincode", required: true, example: "302021" })
  @ApiEnvelopeResponse(ServiceabilityResponseDto)
  check(
    @ZodQuery(ServiceabilityQuerySchema) query: ServiceabilityQuery,
  ): Promise<ServiceabilityResponseDto> {
    return this.serviceabilityService.checkPincodeServiceability(query.pincode);
  }
}
