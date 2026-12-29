import type { PaginationMetaDto } from "../../common/dto/pagination-query.dto.js";
import type { ProductSummaryDto, ProductsQuery } from "../catalog/dto/catalog.openapi.dto.js";

export const SEARCH_SERVICE = Symbol("SEARCH_SERVICE");

export interface PaginatedProductsResult {
  data: ProductSummaryDto[];
  meta: PaginationMetaDto;
}

/**
 * Swappable search contract (PostgreSQL FTS today, Meilisearch/Typesense in Phase 3).
 */
export interface ISearchService {
  searchProducts(query: ProductsQuery): Promise<PaginatedProductsResult>;
}
