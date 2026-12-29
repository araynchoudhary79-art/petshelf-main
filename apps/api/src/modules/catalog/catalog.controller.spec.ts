import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException } from "@nestjs/common";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import type { ISearchService } from "../search/search.interface.js";
import type { BrandsService } from "./brands.service.js";
import { CatalogController } from "./catalog.controller.js";
import type { CategoriesService } from "./categories.service.js";
import {
  BrandsQuerySchema,
  CategoriesQuerySchema,
  type ProductDetailDto,
} from "./dto/catalog.openapi.dto.js";
import type { ProductsService } from "./products.service.js";

describe("CatalogController", () => {
  it("delegates listCategories, listBrands, listProducts, and getProductBySlug to injected services", async () => {
    const cats = [
      { id: "c1", parentId: null, name: "Dogs", slug: "dogs", species: "DOG" as const },
    ];
    const brands = [{ id: "b1", name: "Royal Canin", slug: "royal-canin" }];
    const productsResult = {
      data: [],
      meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
    };
    const pdp = { slug: "royal-canin-maxi-adult" } as unknown as ProductDetailDto;

    const mockCats = { getCategories: async () => cats } as unknown as CategoriesService;
    const mockBrands = { getBrands: async () => brands } as unknown as BrandsService;
    const mockProducts = { getProductBySlug: async () => pdp } as unknown as ProductsService;
    const mockSearch: ISearchService = { searchProducts: async () => productsResult };

    const controller = new CatalogController(mockCats, mockBrands, mockProducts, mockSearch);
    assert.deepEqual(await controller.listCategories({ species: "DOG", flat: false }), cats);
    assert.deepEqual(await controller.listBrands({ species: "DOG" }), brands);
    assert.deepEqual(await controller.listProducts({ page: 1, limit: 20 }), productsResult);
    assert.deepEqual(
      await controller.getProductBySlug({ slug: "royal-canin-maxi-adult" }, { pincode: "302021" }),
      pdp,
    );
  });

  it("rejects invalid species query parameter via ZodValidationPipe", () => {
    const catPipe = new ZodValidationPipe(CategoriesQuerySchema);
    const brandPipe = new ZodValidationPipe(BrandsQuerySchema);
    assert.throws(() => catPipe.transform({ species: "DINOSAUR" }), BadRequestException);
    assert.throws(() => brandPipe.transform({ species: "UNKNOWN" }), BadRequestException);
    assert.deepEqual(catPipe.transform({ species: "CAT", flat: "true" }), {
      species: "CAT",
      flat: true,
    });
  });
});
