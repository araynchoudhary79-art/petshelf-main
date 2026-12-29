import { Module } from "@nestjs/common";
import { InfraModule } from "../../infra/infra.module.js";
import { PostgresSearchService } from "./postgres-search.service.js";
import { SearchController } from "./search.controller.js";
import { SEARCH_SERVICE } from "./search.interface.js";

@Module({
  imports: [InfraModule],
  controllers: [SearchController],
  providers: [
    PostgresSearchService,
    { provide: SEARCH_SERVICE, useExisting: PostgresSearchService },
  ],
  exports: [SEARCH_SERVICE, PostgresSearchService],
})
export class SearchModule {}
