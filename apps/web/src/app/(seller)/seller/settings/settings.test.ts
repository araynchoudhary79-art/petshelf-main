import { describe, expect, it, vi } from "vitest";
import { fetchSellerSettings, updateSellerSettings } from "./settings-api";
import {
  MAX_LOGO_BYTES,
  parseBulkJaipurPins,
  rupeesInputToPaise,
  validateLogoFile,
  validateStoreProfile,
} from "./settings-validation";

describe("parseBulkJaipurPins", () => {
  it("parses comma/space/newline separated Jaipur PINs, deduplicates, and flags non-Jaipur PINs", () => {
    const result = parseBulkJaipurPins("302001, 302015\n302001 110001 invalid 302017", ["302017"]);

    expect(result.validPins).toEqual(["302001", "302015"]);
    expect(result.invalidTokens).toEqual(["110001", "invalid"]);
    expect(result.duplicatesSkipped).toBe(2);
  });
});

describe("validateStoreProfile & rupeesInputToPaise", () => {
  it("accepts valid store profile and rejects invalid phone/cutoff/name", () => {
    expect(
      validateStoreProfile({
        displayName: "PinkCity Paws",
        bio: "Jaipur pet nutrition",
        phone: "9829012345",
        pickupAddress: "Shop 12, MI Road, Jaipur",
        sameDayCutoff: "14:00",
        isActive: true,
      }),
    ).toEqual({ valid: true, errors: {} });

    const invalid = validateStoreProfile({
      displayName: "A",
      bio: "",
      phone: "12345",
      pickupAddress: "No",
      sameDayCutoff: "25:99",
      isActive: false,
    });
    expect(invalid.valid).toBe(false);
    expect(Object.keys(invalid.errors)).toEqual([
      "displayName",
      "phone",
      "pickupAddress",
      "sameDayCutoff",
    ]);
  });

  it("converts rupee strings to integer paise cleanly and validates logo files", () => {
    expect(rupeesInputToPaise("")).toEqual({ valid: true, paise: undefined });
    expect(rupeesInputToPaise("499.50")).toEqual({ valid: true, paise: 49950 });
    expect(rupeesInputToPaise("-10").valid).toBe(false);

    expect(
      validateLogoFile({ name: "logo.webp", type: "image/webp", size: 1024 } as File).valid,
    ).toBe(true);
    expect(
      validateLogoFile({ name: "huge.png", type: "image/png", size: MAX_LOGO_BYTES + 1 } as File)
        .valid,
    ).toBe(false);
  });
});

describe("settings-api", () => {
  it("unwraps { success: true, data } envelope on fetch and update", async () => {
    const payload = {
      profile: {
        displayName: "PinkCity Paws",
        bio: "Pet care",
        phone: "9829012345",
        pickupAddress: "MI Road, Jaipur",
        sameDayCutoff: "14:00",
        isActive: true,
        kycStatus: "APPROVED",
      },
      servicePins: [{ pinCode: "302001", isActive: true, minOrderPaise: 49900 }],
    };

    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: payload }),
    })) as unknown as typeof fetch;

    const fetched = await fetchSellerSettings(fetchMock, "http://localhost:4000/api/v1");
    expect(fetched.profile.displayName).toBe("PinkCity Paws");
    expect(fetched.servicePins).toHaveLength(1);

    const updated = await updateSellerSettings(
      { ...payload.profile, servicePins: payload.servicePins },
      fetchMock,
      "http://localhost:4000/api/v1",
    );
    expect(updated.servicePins[0]?.pinCode).toBe("302001");
  });

  it("throws clear errors on 401/403 and validation errors", async () => {
    const forbidden = vi.fn(async () => ({
      ok: false,
      status: 403,
    })) as unknown as typeof fetch;

    await expect(fetchSellerSettings(forbidden, "http://localhost:4000/api/v1")).rejects.toThrow(
      "403",
    );

    const validationErr = vi.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => ({ error: { message: "Invalid cutoff time" } }),
    })) as unknown as typeof fetch;

    await expect(
      updateSellerSettings(
        {
          displayName: "PinkCity Paws",
          bio: "",
          phone: "9829012345",
          pickupAddress: "MI Road",
          sameDayCutoff: "14:00",
          isActive: true,
          servicePins: [],
        },
        validationErr,
        "http://localhost:4000/api/v1",
      ),
    ).rejects.toThrow("Invalid cutoff time");
  });
});
