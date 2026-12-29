import { Module } from "@nestjs/common";
import { InfraModule } from "../../infra/infra.module.js";
import { SearchModule } from "../search/search.module.js";
import { BrandsService } from "./brands.service.js";
import { CatalogController } from "./catalog.controller.js";
import { CategoriesService } from "./categories.service.js";
import { ProductsService } from "./products.service.js";

@Module({
  imports: [InfraModule, SearchModule],
  controllers: [CatalogController],
  providers: [CategoriesService, BrandsService, ProductsService],
  exports: [CategoriesService, BrandsService, ProductsService],
})
export class CatalogModule {}
