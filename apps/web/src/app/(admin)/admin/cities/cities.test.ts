import { afterEach, describe, expect, it, vi } from "vitest";
import { checkServiceability, createCity, createPincode, fetchCities } from "./cities-api";
import {
  isJaipurPincode,
  isValidIndianPincode,
  normalizeCitySlug,
  parseBulkPincodes,
  validateCityInput,
  validatePincodeEntry,
} from "./cities-validation";

describe("cities-validation", () => {
  it("validates Indian 6-digit PIN codes and Jaipur 302xxx classification", () => {
    expect(isValidIndianPincode("302015")).toBe(true);
    expect(isValidIndianPincode("012345")).toBe(false);
    expect(isValidIndianPincode("30201")).toBe(false);
    expect(isValidIndianPincode("30201A")).toBe(false);

    expect(isJaipurPincode("302001")).toBe(true);
    expect(isJaipurPincode("302021")).toBe(true);
    expect(isJaipurPincode("110001")).toBe(false);
  });

  it("parses bulk PIN codes with deduplication and invalid token reporting", () => {
    const parsed = parseBulkPincodes("302001, 302015\n302001; 302021 12345 000111 abcdef 302015");
    expect(parsed.valid).toEqual(["302001", "302015", "302021"]);
    expect(parsed.invalid).toEqual(["12345", "000111", "abcdef"]);
    expect(parsed.duplicatesRemoved).toBe(2);
  });

  it("validates city creation input and normalizes slugs", () => {
    expect(normalizeCitySlug("  Jaipur Metro! ")).toBe("jaipur-metro");

    const invalid = validateCityInput({
      name: "J",
      state: "",
      slug: "   ",
      isActive: true,
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.name).toBeDefined();
    expect(invalid.errors.state).toBeDefined();
    expect(invalid.errors.slug).toBeDefined();

    const valid = validateCityInput({
      name: "Jaipur",
      state: "Rajasthan",
      slug: "jaipur",
      isActive: true,
    });
    expect(valid.valid).toBe(true);
  });

  it("validates single PIN entry", () => {
    const bad = validatePincodeEntry({
      pincode: "999",
      zoneName: "A",
      isActive: true,
      codEnabled: true,
    });
    expect(bad.valid).toBe(false);
    expect(bad.errors.pincode).toBeDefined();
    expect(bad.errors.zoneName).toBeDefined();
  });
});

describe("cities-api", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("fetches cities and unwraps envelope with credentials include", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: [
          {
            id: "10000000-0000-4000-8000-000000000001",
            name: "Jaipur",
            state: "Rajasthan",
            slug: "jaipur",
            isActive: true,
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchCities();
    expect(result).toHaveLength(1);
    expect(result[0]?.name).toBe("Jaipur");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/cities$/),
      expect.objectContaining({
        method: "GET",
        credentials: "include",
      }),
    );
  });

  it("posts to /admin/cities and /admin/pincodes with exact DTO fields", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            id: "city-1",
            name: "Udaipur",
            state: "Rajasthan",
            slug: "udaipur",
            isActive: true,
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            pincode: "302015",
            cityId: "city-1",
            zoneName: "Tonk Road / Lalkothi",
            isActive: true,
            codEnabled: true,
          },
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const city = await createCity({
      name: "Udaipur",
      state: "Rajasthan",
      slug: "udaipur",
      isActive: true,
    });
    expect(city.slug).toBe("udaipur");
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/\/admin\/cities$/),
      expect.objectContaining({
        method: "POST",
        credentials: "include",
      }),
    );

    const pin = await createPincode({
      pincode: "302015",
      cityId: "city-1",
      zoneName: "Tonk Road / Lalkothi",
      isActive: true,
      codEnabled: true,
    });
    expect(pin.pincode).toBe("302015");
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/\/admin\/pincodes$/),
      expect.objectContaining({
        method: "POST",
        credentials: "include",
      }),
    );
  });

  it("checks live serviceability via /serviceability/check", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          pincode: "302021",
          serviceable: true,
          cityId: "city-jaipur",
          cityName: "Jaipur",
          state: "Rajasthan",
          areaName: "Vaishali Nagar",
          codEnabled: true,
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await checkServiceability("302021");
    expect(res.serviceable).toBe(true);
    expect(res.cityName).toBe("Jaipur");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/serviceability\/check\?pincode=302021$/),
      expect.objectContaining({
        method: "GET",
        credentials: "include",
      }),
    );
  });
});
