import { describe, expect, it } from "vitest";
import {
  validateIndianPhone,
  validateJaipurPin,
  validateOptionalGstin,
  validateStoreDetails,
} from "./onboarding-validation";

describe("onboarding validation", () => {
  it("accepts valid Jaipur 6-digit PINs (302xxx) and rejects non-Jaipur or malformed PINs", () => {
    expect(validateJaipurPin("302001")).toBe(true);
    expect(validateJaipurPin("302017")).toBe(true);
    expect(validateJaipurPin("110001")).toBe(false);
    expect(validateJaipurPin("3020")).toBe(false);
  });

  it("validates 10-digit Indian mobile numbers", () => {
    expect(validateIndianPhone("9829012345")).toBe(true);
    expect(validateIndianPhone("1234567890")).toBe(false);
    expect(validateIndianPhone("98290")).toBe(false);
  });

  it("allows empty GSTIN or valid 15-char GSTIN and rejects malformed GSTIN", () => {
    expect(validateOptionalGstin("")).toBe(true);
    expect(validateOptionalGstin("08ABCDE1234F1Z5")).toBe(true);
    expect(validateOptionalGstin("INVALID123")).toBe(false);
  });

  it("validates complete store details payload", () => {
    const validResult = validateStoreDetails({
      storeName: "PinkCity Paws",
      ownerName: "Rohan Sharma",
      phone: "9829012345",
      gstin: "",
      addressLine: "Shop 12, MI Road, Jaipur",
      pinCode: "302001",
    });
    expect(validResult.valid).toBe(true);
    expect(validResult.errors).toEqual({});

    const invalidResult = validateStoreDetails({
      storeName: "A",
      ownerName: "",
      phone: "123",
      gstin: "BAD",
      addressLine: "Hi",
      pinCode: "560001",
    });
    expect(invalidResult.valid).toBe(false);
    expect(Object.keys(invalidResult.errors)).toHaveLength(6);
  });
});
