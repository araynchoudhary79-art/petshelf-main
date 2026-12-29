import { describe, expect, it, vi } from "vitest";
import {
  createBrand,
  createCategory,
  fetchCategories,
  normalizeSlug,
  unwrapTaxonomyEnvelope,
  validateBrandInput,
  validateCategoryInput,
} from "./taxonomy-api";

describe("normalizeSlug & validation", () => {
  it("normalizes category and brand names to lowercase kebab-case slugs", () => {
    expect(normalizeSlug("  Dog Dental Chews & Treats!  ")).toBe("dog-dental-chews-treats");
    expect(normalizeSlug("Royal Canin India")).toBe("royal-canin-india");
  });

  it("validates category returnWindowDays, species mapping, and name", () => {
    const valid = validateCategoryInput({
      name: "Dog Food",
      slug: "",
      parentId: "",
      mappedSpecies: ["DOG"],
      isConsumable: true,
      returnWindowDays: "0",
      isActive: true,
    });
    expect(valid.valid).toBe(true);
    expect(valid.normalizedSlug).toBe("dog-food");
    expect(valid.returnWindowDays).toBe(0);

    const invalid = validateCategoryInput({
      name: "A",
      slug: "BAD SLUG!",
      parentId: "",
      mappedSpecies: [],
      isConsumable: false,
      returnWindowDays: "-2",
      isActive: true,
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.name).toBeDefined();
    expect(invalid.errors.mappedSpecies).toBeDefined();
    expect(invalid.errors.returnWindowDays).toBeDefined();
  });

  it("validates brand name, slug, and optional website URL", () => {
    expect(
      validateBrandInput({
        name: "Drools",
        slug: "",
        description: "Pet nutrition",
        websiteUrl: "https://drools.com",
        logoUrl: "",
        isActive: true,
      }),
    ).toEqual({ valid: true, errors: {}, normalizedSlug: "drools" });

    const badUrl = validateBrandInput({
      name: "Drools",
      slug: "drools",
      description: "",
      websiteUrl: "not-a-url",
      logoUrl: "",
      isActive: true,
    });
    expect(badUrl.valid).toBe(false);
    expect(badUrl.errors.websiteUrl).toBeDefined();
  });
});

describe("taxonomy API client", () => {
  it("unwraps { success: true, data } envelopes", async () => {
    const items = unwrapTaxonomyEnvelope<{ id: string }>({
      success: true,
      data: [{ id: "cat-1" }],
      meta: { total: 1 },
    });
    expect(items).toEqual([{ id: "cat-1" }]);

    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: [{ id: "c1", name: "Dog Food" }] }),
    })) as unknown as typeof fetch;

    const cats = await fetchCategories(fetchMock, "http://localhost:4000/api/v1");
    expect(cats).toHaveLength(1);
  });

  it("maps 401, 403, and 409 duplicate slug errors cleanly", async () => {
    const forbidden = vi.fn(async () => ({ ok: false, status: 403 })) as unknown as typeof fetch;
    await expect(
      createCategory(
        { name: "Dog Food", slug: "dog-food", species: "DOG" },
        forbidden,
        "http://localhost:4000/api/v1",
      ),
    ).rejects.toThrow("403");

    const conflict = vi.fn(async () => ({ ok: false, status: 409 })) as unknown as typeof fetch;
    await expect(
      createBrand({ name: "Drools", slug: "drools" }, conflict, "http://localhost:4000/api/v1"),
    ).rejects.toThrow("409");
  });
});
