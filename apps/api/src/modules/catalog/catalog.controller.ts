import { Controller, Get, Inject } from "@nestjs/common";
import { ApiOperation, ApiParam, ApiQuery, ApiTags } from "@nestjs/swagger";
import {
  ApiEnvelopeResponse,
  ApiPaginatedEnvelopeResponse,
  ApiStandardErrorResponses,
} from "../../common/dto/api-response.dto.js";
import type { PaginationMetaDto } from "../../common/dto/pagination-query.dto.js";
import { ZodParams, ZodQuery } from "../../common/pipes/zod-validation.pipe.js";
import { SEARCH_SERVICE, type ISearchService } from "../search/search.interface.js";
import { BrandsService } from "./brands.service.js";
import { CategoriesService } from "./categories.service.js";
import {
  BrandDto,
  BrandsQuerySchema,
  CATALOG_SPECIES,
  CategoriesQuerySchema,
  CategoryDto,
  PRODUCT_SORTS,
  ProductDetailDto,
  ProductDetailQuerySchema,
  ProductSlugParamSchema,
  ProductSummaryDto,
  ProductsQuerySchema,
  type BrandsQuery,
  type CategoriesQuery,
  type ProductDetailQuery,
  type ProductSlugParam,
  type ProductsQuery,
} from "./dto/catalog.openapi.dto.js";
import { ProductsService } from "./products.service.js";

@ApiTags("catalog")
@ApiStandardErrorResponses()
@Controller()
export class CatalogController {
  constructor(
    private readonly categoriesService: CategoriesService,
    private readonly brandsService: BrandsService,
    private readonly productsService: ProductsService,
    @Inject(SEARCH_SERVICE) private readonly searchService: ISearchService,
  ) {}

  @Get("categories")
  @ApiOperation({
    summary: "List pet categories (hierarchical tree or flat, optional species filter)",
  })
  @ApiQuery({ name: "species", required: false, enum: [...CATALOG_SPECIES] })
  @ApiQuery({ name: "flat", required: false, type: Boolean, example: false })
  @ApiEnvelopeResponse(CategoryDto, { isArray: true })
  listCategories(@ZodQuery(CategoriesQuerySchema) query: CategoriesQuery): Promise<CategoryDto[]> {
    return this.categoriesService.getCategories(query);
  }

  @Get("brands")
  @ApiOperation({ summary: "List active pet brands (optional species filter)" })
  @ApiQuery({ name: "species", required: false, enum: [...CATALOG_SPECIES] })
  @ApiEnvelopeResponse(BrandDto, { isArray: true })
  listBrands(@ZodQuery(BrandsQuerySchema) query: BrandsQuery): Promise<BrandDto[]> {
    return this.brandsService.getBrands(query);
  }

  @Get("products")
  @ApiOperation({ summary: "Search and filter catalog products with pagination" })
  @ApiQuery({ name: "cityId", required: false, example: "10000000-0000-4000-8000-000000000001" })
  @ApiQuery({ name: "pincode", required: false, example: "302021" })
  @ApiQuery({ name: "q", required: false, example: "royal canin" })
  @ApiQuery({ name: "species", required: false, enum: [...CATALOG_SPECIES] })
  @ApiQuery({ name: "categoryId", required: false })
  @ApiQuery({ name: "brandId", required: false })
  @ApiQuery({ name: "lifeStage", required: false, example: "ADULT" })
  @ApiQuery({ name: "breedSize", required: false, example: "LARGE" })
  @ApiQuery({ name: "minPrice", required: false, type: Number, example: 50000 })
  @ApiQuery({ name: "maxPrice", required: false, type: Number, example: 500000 })
  @ApiQuery({ name: "inStock", required: false, type: Boolean, example: true })
  @ApiQuery({
    name: "sort",
    required: false,
    enum: [...PRODUCT_SORTS],
    example: "relevance",
  })
  @ApiQuery({ name: "page", required: false, type: Number, example: 1 })
  @ApiQuery({ name: "limit", required: false, type: Number, example: 20 })
  @ApiPaginatedEnvelopeResponse(ProductSummaryDto)
  listProducts(
    @ZodQuery(ProductsQuerySchema) query: ProductsQuery,
  ): Promise<{ data: ProductSummaryDto[]; meta: PaginationMetaDto }> {
    return this.searchService.searchProducts(query);
  }

  @Get("products/:slug")
  @ApiOperation({ summary: "Get full product detail page (PDP) by slug" })
  @ApiParam({ name: "slug", example: "royal-canin-maxi-adult-dry-dog-food" })
  @ApiQuery({ name: "pincode", required: false, example: "302021" })
  @ApiQuery({ name: "cityId", required: false })
  @ApiEnvelopeResponse(ProductDetailDto)
  getProductBySlug(
    @ZodParams(ProductSlugParamSchema) params: ProductSlugParam,
    @ZodQuery(ProductDetailQuerySchema) query: ProductDetailQuery,
  ): Promise<ProductDetailDto> {
    return this.productsService.getProductBySlug(params.slug, query);
  }
}
