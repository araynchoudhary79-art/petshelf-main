import { Module } from "@nestjs/common";
import { InfraModule } from "../../infra/infra.module.js";
import { CitiesController, ServiceabilityController } from "./cities.controller.js";
import { CitiesService } from "./cities.service.js";
import { ServiceabilityService } from "./serviceability.service.js";

@Module({
  imports: [InfraModule],
  controllers: [CitiesController, ServiceabilityController],
  providers: [CitiesService, ServiceabilityService],
  exports: [CitiesService, ServiceabilityService],
})
export class CitiesModule {}
