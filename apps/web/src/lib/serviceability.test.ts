import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "@/mocks/server";
import { ApiClientError } from "./api-client";
import { checkServiceability } from "./serviceability";

describe("checkServiceability", () => {
  it("returns serviceable response shape for a Jaipur PIN", async () => {
    const result = await checkServiceability("302017");

    expect(result).toEqual({
      pincode: "302017",
      serviceable: true,
      cityId: "10000000-0000-4000-8000-000000000001",
      cityName: "Jaipur",
      state: "Rajasthan",
      areaName: "Malviya Nagar / Jagatpura",
      codEnabled: true,
    });
  });

  it("returns unserviceable response shape for a non-Jaipur PIN", async () => {
    const result = await checkServiceability("110001");

    expect(result).toEqual({
      pincode: "110001",
      serviceable: false,
      cityId: null,
      cityName: null,
      state: null,
      areaName: null,
      codEnabled: false,
    });
  });

  it("throws ApiClientError for 400 VALIDATION_ERROR envelope", async () => {
    await expect(checkServiceability("123")).rejects.toMatchObject({
      name: "ApiClientError",
      status: 400,
      code: "VALIDATION_ERROR",
    } satisfies Partial<ApiClientError>);
  });

  it("rejects cleanly on network failure", async () => {
    server.use(
      http.get("http://localhost:4000/api/v1/serviceability/check", () => HttpResponse.error()),
    );

    await expect(checkServiceability("302017")).rejects.toThrow();
  });
});
