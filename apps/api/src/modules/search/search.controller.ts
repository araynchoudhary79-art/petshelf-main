import { Controller, Get, Inject } from "@nestjs/common";
import { ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import {
  ApiPaginatedEnvelopeResponse,
  ApiStandardErrorResponses,
} from "../../common/dto/api-response.dto.js";
import type { PaginationMetaDto } from "../../common/dto/pagination-query.dto.js";
import { ZodQuery } from "../../common/pipes/zod-validation.pipe.js";
import {
  CATALOG_SPECIES,
  PRODUCT_SORTS,
  ProductSummaryDto,
  ProductsQuerySchema,
  type ProductsQuery,
} from "../catalog/dto/catalog.openapi.dto.js";
import { SEARCH_SERVICE, type ISearchService } from "./search.interface.js";

@ApiTags("search")
@ApiStandardErrorResponses()
@Controller("search")
export class SearchController {
  constructor(@Inject(SEARCH_SERVICE) private readonly searchService: ISearchService) {}

  @Get()
  @ApiOperation({
    summary: "Search approved catalog products using PostgreSQL FTS and GIN trigram matching",
  })
  @ApiQuery({ name: "cityId", required: false })
  @ApiQuery({ name: "pincode", required: false, example: "302017" })
  @ApiQuery({ name: "q", required: false, example: "royal canin" })
  @ApiQuery({ name: "species", required: false, enum: [...CATALOG_SPECIES] })
  @ApiQuery({ name: "categoryId", required: false })
  @ApiQuery({ name: "brandId", required: false })
  @ApiQuery({ name: "minPrice", required: false, type: Number })
  @ApiQuery({ name: "maxPrice", required: false, type: Number })
  @ApiQuery({ name: "inStock", required: false, type: Boolean })
  @ApiQuery({ name: "sort", required: false, enum: [...PRODUCT_SORTS] })
  @ApiQuery({ name: "page", required: false, type: Number, example: 1 })
  @ApiQuery({ name: "limit", required: false, type: Number, example: 20 })
  @ApiPaginatedEnvelopeResponse(ProductSummaryDto)
  search(
    @ZodQuery(ProductsQuerySchema) query: ProductsQuery,
  ): Promise<{ data: ProductSummaryDto[]; meta: PaginationMetaDto }> {
    return this.searchService.searchProducts(query);
  }
}
