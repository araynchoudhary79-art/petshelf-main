import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException } from "@nestjs/common";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import {
  SellerOnboardingSchema,
  UpsertSellerServiceAreasSchema,
} from "./dto/seller-portal.openapi.dto.js";

describe("SellerPortalController Validation Schemas", () => {
  it("rejects invalid Indian PAN and GSTIN formats", () => {
    const pipe = new ZodValidationPipe(SellerOnboardingSchema);
    assert.throws(
      () =>
        pipe.transform({
          businessName: "Test Store",
          cityId: "10000000-0000-4000-8000-000000000001",
          pan: "INVALIDPAN",
          pickupAddress: "Shop 14, Jaipur",
          pickupPincode: "302021",
          kycDocKeys: ["kyc/pan.webp"],
        }),
      BadRequestException,
    );

    assert.throws(
      () =>
        pipe.transform({
          businessName: "Test Store",
          cityId: "10000000-0000-4000-8000-000000000001",
          pan: "ABCDE1234F",
          gstin: "BADGSTIN",
          pickupAddress: "Shop 14, Jaipur",
          pickupPincode: "302021",
          kycDocKeys: ["kyc/pan.webp"],
        }),
      BadRequestException,
    );
  });

  it("accepts valid Jaipur onboarding and service area payloads", () => {
    const onboardingPipe = new ZodValidationPipe(SellerOnboardingSchema);
    const parsed = onboardingPipe.transform({
      businessName: "PinkCity Pet Supplies",
      cityId: "10000000-0000-4000-8000-000000000001",
      pan: "abcde1234f",
      gstin: "08abcde1234f1z5",
      pickupAddress: "Shop 14, Vaishali Nagar, Jaipur",
      pickupPincode: "302021",
      kycDocKeys: ["kyc/pan.webp"],
    });
    assert.equal(parsed.pan, "ABCDE1234F");
    assert.equal(parsed.gstin, "08ABCDE1234F1Z5");

    const areaPipe = new ZodValidationPipe(UpsertSellerServiceAreasSchema);
    const areaParsed = areaPipe.transform({
      pincodes: ["302021", "302017"],
      deliveryFeePaise: 4000,
    });
    assert.equal(areaParsed.deliverySpeed, "NEXT_DAY");
  });

  it("rejects unsafe kycDocKeys (traversal, wrong prefix, leading slash, null bytes, missing extension)", () => {
    const pipe = new ZodValidationPipe(SellerOnboardingSchema);
    const badKeys = [
      ["../secret.pdf"],
      ["kyc/../other/pan.webp"],
      ["/kyc/pan.webp"],
      ["public/pan.webp"],
      ["kyc/sub//pan.webp"],
      ["kyc/pan\0.webp"],
      ["kyc/noext"],
      ["kyc/file name with spaces.webp"],
    ];
    for (const kycDocKeys of badKeys) {
      assert.throws(
        () =>
          pipe.transform({
            businessName: "Test Store",
            cityId: "10000000-0000-4000-8000-000000000001",
            pan: "ABCDE1234F",
            pickupAddress: "Shop 14, Jaipur",
            pickupPincode: "302021",
            kycDocKeys,
          }),
        BadRequestException,
        `Expected rejection for kycDocKeys=${JSON.stringify(kycDocKeys)}`,
      );
    }
  });
});
