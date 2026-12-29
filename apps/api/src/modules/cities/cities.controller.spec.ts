import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException } from "@nestjs/common";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import { CitiesController, ServiceabilityController } from "./cities.controller.js";
import type { CitiesService } from "./cities.service.js";
import { ServiceabilityQuerySchema } from "./dto/cities.openapi.dto.js";
import type { ServiceabilityService } from "./serviceability.service.js";

describe("CitiesController & ServiceabilityController", () => {
  it("delegates listCities to CitiesService", async () => {
    const expected = [
      {
        id: "10000000-0000-4000-8000-000000000001",
        name: "Jaipur",
        state: "Rajasthan",
        slug: "jaipur",
        isActive: true,
      },
    ];
    const mockService = { getActiveCities: async () => expected } as unknown as CitiesService;
    const controller = new CitiesController(mockService);
    assert.deepEqual(await controller.listCities(), expected);
  });

  it("delegates check to ServiceabilityService", async () => {
    const expected = {
      pincode: "302021",
      serviceable: true,
      cityId: "10000000-0000-4000-8000-000000000001",
      cityName: "Jaipur",
      state: "Rajasthan",
      areaName: "Vaishali Nagar / Chitrakoot",
      codEnabled: true,
    };
    const mockService = {
      checkPincodeServiceability: async () => expected,
    } as unknown as ServiceabilityService;
    const controller = new ServiceabilityController(mockService);
    assert.deepEqual(await controller.check({ pincode: "302021" }), expected);
  });

  it("rejects malformed PIN codes via ServiceabilityQuerySchema pipe", () => {
    const pipe = new ZodValidationPipe(ServiceabilityQuerySchema);
    assert.throws(() => pipe.transform({ pincode: "12345" }), BadRequestException);
    assert.throws(() => pipe.transform({ pincode: "abcdef" }), BadRequestException);
    assert.deepEqual(pipe.transform({ pincode: "302021" }), { pincode: "302021" });
  });
});
