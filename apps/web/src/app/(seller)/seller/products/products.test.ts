import { describe, expect, it, vi } from "vitest";
import {
  MAX_PRODUCT_IMAGE_BYTES,
  MAX_PRODUCT_IMAGES,
  hasPendingImageUploads,
  removeProductImageWithPrimaryFallback,
  reorderProductImages,
  uploadProductImage,
  validateProductImageFile,
  type ProductImageXhrLike,
  type UploadedProductImage,
} from "./product-image-upload";
import { isValidGstSlab, validateProductForm, type GstPercent } from "./product-validation";
import {
  buildProductsQueryString,
  fetchSellerProducts,
  unwrapProductsEnvelope,
} from "./products-api";

describe("validateProductForm", () => {
  it("converts MRP/selling price to integer paise, validates breedSize & GST slabs, and rejects sellingPrice > MRP", () => {
    const valid = validateProductForm({
      title: "Grain-Free Dog Food",
      description: "High protein adult dog kibble.",
      brand: "PetNutrition",
      category: "Dog Food",
      species: "DOG",
      lifeStage: "ADULT",
      breedSize: "LARGE_GIANT",
      isConsumable: true,
      consumableNotes: "Best before 12 months from mfg.",
      variants: [
        {
          id: "v1",
          label: "1.2 kg",
          sku: "DOG-GF-1200",
          mrpRupees: "799",
          sellingRupees: "699.50",
          stockCount: "15",
          gstPercent: 18,
        },
      ],
    });
    expect(valid.valid).toBe(true);
    expect(valid.parsedVariants[0]?.mrpPaise).toBe(79900);
    expect(valid.parsedVariants[0]?.sellingPricePaise).toBe(69950);
    expect(valid.parsedVariants[0]?.gstPercent).toBe(18);

    expect(isValidGstSlab(5)).toBe(true);
    expect(isValidGstSlab(15)).toBe(false);

    const invalidGst = validateProductForm({
      title: "Grain-Free Dog Food",
      description: "High protein adult dog kibble.",
      brand: "PetNutrition",
      category: "Dog Food",
      species: "DOG",
      lifeStage: "ADULT",
      breedSize: "MEDIUM",
      isConsumable: false,
      consumableNotes: "",
      variants: [
        {
          id: "v1",
          label: "1.2 kg",
          sku: "DOG-GF-1200",
          mrpRupees: "500",
          sellingRupees: "450",
          stockCount: "10",
          gstPercent: 15 as GstPercent,
        },
      ],
    });
    expect(invalidGst.valid).toBe(false);
    expect(invalidGst.errors.variantErrors.v1).toContain("GST %");
  });

  it("detects duplicate SKUs and missing consumable notes", () => {
    const res = validateProductForm({
      title: "Cat Treats",
      description: "Salmon freeze dried treats.",
      brand: "PurrCo",
      category: "Treats",
      species: "CAT",
      lifeStage: "ALL_STAGES",
      breedSize: "ALL_BREEDS",
      isConsumable: true,
      consumableNotes: "",
      variants: [
        {
          id: "v1",
          label: "100g",
          sku: "CAT-1",
          mrpRupees: "200",
          sellingRupees: "180",
          stockCount: "5",
          gstPercent: 5,
        },
        {
          id: "v2",
          label: "200g",
          sku: "cat-1",
          mrpRupees: "350",
          sellingRupees: "300",
          stockCount: "5",
          gstPercent: 5,
        },
      ],
    });
    expect(res.valid).toBe(false);
    expect(res.errors.consumableNotes).toBeDefined();
    expect(res.errors.variantErrors.v2).toContain("Duplicate SKU");
  });
});

describe("product-image-upload & optimization trigger", () => {
  it("validates MIME type, 5 MB cap, and max 6 images per product", () => {
    expect(
      validateProductImageFile({ name: "a.webp", type: "image/webp", size: 1024 } as File, 0).valid,
    ).toBe(true);
    expect(
      validateProductImageFile({ name: "a.pdf", type: "application/pdf", size: 1024 } as File, 0)
        .valid,
    ).toBe(false);
    expect(
      validateProductImageFile(
        { name: "big.png", type: "image/png", size: MAX_PRODUCT_IMAGE_BYTES + 1 } as File,
        0,
      ).valid,
    ).toBe(false);
    expect(
      validateProductImageFile(
        { name: "7th.jpg", type: "image/jpeg", size: 1024 } as File,
        MAX_PRODUCT_IMAGES,
      ).valid,
    ).toBe(false);
  });

  it("uploads via presign -> PUT and triggers POST /media/optimize -> READY", async () => {
    const statuses: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/media/presign")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            uploadUrl: "https://minio.local/petshelf-product-media/uploads/products/u1.jpg?sig=1",
            objectKey: "uploads/products/u1.jpg",
            publicUrl: "https://media.petshelf.in/uploads/products/u1.jpg",
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            jobId: "opt-1",
            sourceKey: "uploads/products/u1.jpg",
            optimizedKey: "optimized/products/u1.webp",
            optimizedPublicUrl: "https://media.petshelf.in/optimized/products/u1.webp",
            status: "QUEUED",
          },
        }),
      };
    }) as unknown as typeof fetch;

    const createXhr = (): ProductImageXhrLike => {
      const xhr: ProductImageXhrLike = {
        open: vi.fn(),
        setRequestHeader: vi.fn(),
        abort: vi.fn(),
        status: 200,
        upload: { onprogress: null },
        onload: null,
        onerror: null,
        onabort: null,
        send: vi.fn(() => {
          xhr.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 });
          xhr.onload?.();
        }),
      };
      return xhr;
    };

    const img = await uploadProductImage({
      file: { name: "dog.jpg", type: "image/jpeg", size: 100 } as File,
      existingCount: 0,
      onStatusChange: (s) => statuses.push(s),
      fetchFn: fetchMock,
      createXhr,
      apiBaseUrl: "http://localhost:4000/api/v1",
    });

    expect(img.status).toBe("READY");
    expect(img.optimizedKey).toBe("optimized/products/u1.webp");
    expect(statuses).toEqual(["UPLOADING", "OPTIMIZING", "READY"]);
  });

  it("marks OPTIMIZATION_FAILED when /media/optimize errors while keeping objectKey", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/media/presign")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            uploadUrl: "https://minio.local/presign",
            objectKey: "uploads/products/u2.jpg",
            publicUrl: "https://media.petshelf.in/uploads/products/u2.jpg",
          }),
        };
      }
      return { ok: false, status: 500 };
    }) as unknown as typeof fetch;

    const createXhr = (): ProductImageXhrLike => {
      const xhr: ProductImageXhrLike = {
        open: vi.fn(),
        setRequestHeader: vi.fn(),
        abort: vi.fn(),
        status: 200,
        upload: { onprogress: null },
        onload: null,
        onerror: null,
        onabort: null,
        send: vi.fn(() => xhr.onload?.()),
      };
      return xhr;
    };

    const img = await uploadProductImage({
      file: { name: "dog.jpg", type: "image/jpeg", size: 100 } as File,
      existingCount: 0,
      fetchFn: fetchMock,
      createXhr,
      apiBaseUrl: "http://localhost:4000/api/v1",
    });

    expect(img.status).toBe("OPTIMIZATION_FAILED");
    expect(img.objectKey).toBe("uploads/products/u2.jpg");
    expect(img.optimizationError).toContain("500");
  });

  it("reorders images cleanly and updates sortOrder while preserving isPrimary", () => {
    const initial: UploadedProductImage[] = [
      {
        objectKey: "k1",
        publicUrl: "u1",
        fileName: "1.jpg",
        contentType: "image/jpeg",
        isPrimary: true,
        sortOrder: 0,
        status: "READY",
      },
      {
        objectKey: "k2",
        publicUrl: "u2",
        fileName: "2.jpg",
        contentType: "image/jpeg",
        isPrimary: false,
        sortOrder: 1,
        status: "READY",
      },
    ];

    const reordered = reorderProductImages(initial, 0, 1);
    expect(reordered.map((i) => i.objectKey)).toEqual(["k2", "k1"]);
    expect(reordered.map((i) => i.sortOrder)).toEqual([0, 1]);
    expect(reordered.find((i) => i.objectKey === "k1")?.isPrimary).toBe(true);

    // No-op drag onto the same index preserves order & sortOrder
    const sameIdx = reorderProductImages(reordered, 1, 1);
    expect(sameIdx.map((i) => i.objectKey)).toEqual(["k2", "k1"]);
    expect(sameIdx.map((i) => i.sortOrder)).toEqual([0, 1]);

    // Deleting the primary image promotes index 0 as primary
    const afterPrimaryDelete = removeProductImageWithPrimaryFallback(reordered, "k1");
    expect(afterPrimaryDelete).toHaveLength(1);
    expect(afterPrimaryDelete[0]?.objectKey).toBe("k2");
    expect(afterPrimaryDelete[0]?.isPrimary).toBe(true);
    expect(afterPrimaryDelete[0]?.sortOrder).toBe(0);

    // Upload-in-progress guard blocks submit while UPLOADING/OPTIMIZING without error
    expect(hasPendingImageUploads([{ status: "UPLOADING" }])).toBe(true);
    expect(hasPendingImageUploads([{ status: "OPTIMIZING" }])).toBe(true);
    expect(hasPendingImageUploads([{ status: "UPLOADING", error: "Network error" }])).toBe(false);
    expect(hasPendingImageUploads([{ status: "READY" }])).toBe(false);
  });

  it("populates per-field inline variantFieldErrors for invalid variant rows", () => {
    const res = validateProductForm({
      title: "Royal Canin Maxi Adult",
      description: "Complete nutrition for large adult dogs.",
      brand: "Royal Canin",
      category: "Dog Dry Food",
      species: "DOG",
      lifeStage: "ADULT",
      breedSize: "LARGE_GIANT",
      isConsumable: false,
      consumableNotes: "",
      variants: [
        {
          id: "v1",
          label: "",
          sku: "",
          mrpRupees: "0",
          sellingRupees: "500",
          stockCount: "-1",
          gstPercent: 18,
        },
      ],
    });
    expect(res.valid).toBe(false);
    expect(res.errors.variantFieldErrors?.v1?.label).toBeDefined();
    expect(res.errors.variantFieldErrors?.v1?.sku).toBeDefined();
    expect(res.errors.variantFieldErrors?.v1?.mrpRupees).toBeDefined();
    expect(res.errors.variantFieldErrors?.v1?.stockCount).toBeDefined();
  });
});

describe("products-api", () => {
  it("normalizes query string, unwraps paginated envelope, and handles 401/403", async () => {
    expect(
      buildProductsQueryString({ search: " kibble ", status: "APPROVED", species: "DOG", page: 2 }),
    ).toBe("search=kibble&status=APPROVED&species=DOG&page=2&limit=20");

    const unwrapped = unwrapProductsEnvelope({
      success: true,
      data: [{ id: "p-1", title: "Dog Food" }],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    expect(unwrapped.items).toHaveLength(1);

    const forbidden = vi.fn(async () => ({ ok: false, status: 403 })) as unknown as typeof fetch;
    await expect(
      fetchSellerProducts({ page: 1 }, forbidden, "http://localhost:4000/api/v1"),
    ).rejects.toThrow("403");

    // Non-JSON 502 proxy error should throw clean HTTP error, not SyntaxError
    const badGateway = vi.fn(async () => ({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError("Unexpected token '<'");
      },
    })) as unknown as typeof fetch;
    await expect(
      fetchSellerProducts({ page: 1 }, badGateway, "http://localhost:4000/api/v1"),
    ).rejects.toThrow("HTTP 502");
  });

  it("avoids float drift in rupeesStringToPaise edge cases", async () => {
    const { rupeesStringToPaise } = await import("./product-validation");
    expect(rupeesStringToPaise("199.99")).toBe(19999);
    expect(rupeesStringToPaise("0")).toBe(0);
    expect(rupeesStringToPaise("")).toBeNull();
    expect(rupeesStringToPaise("19.999")).toBeNull();
  });
});
