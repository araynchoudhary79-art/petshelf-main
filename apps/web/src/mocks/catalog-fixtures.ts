import type { CatalogListResponse, CatalogProduct, ProductDetail } from "@/lib/catalog";

export const mockCatalogProducts: CatalogProduct[] = [
  {
    id: "cat-1",
    slug: "royal-canin-maxi-adult-4kg",
    title: "Royal Canin Maxi Adult Dry Dog Food — 4 kg",
    brandName: "Royal Canin",
    sellerName: "Pink City Pets",
    species: "dog",
    category: "food",
    lifeStage: "adult",
    breedSize: "large",
    pricePaise: 249900,
    mrpPaise: 299900,
    rating: 4.7,
    reviewCount: 128,
    badgeLabel: "Jaipur Fast",
    inStock: true,
    createdAt: "2026-12-20T10:00:00Z",
  },
  {
    id: "cat-2",
    slug: "drools-focus-puppy-super-premium",
    title: "Drools Focus Puppy Super Premium Food — 4 kg",
    brandName: "Drools",
    sellerName: "Mansarovar Pet Hub",
    species: "dog",
    category: "food",
    lifeStage: "puppy-kitten",
    breedSize: "medium",
    pricePaise: 149900,
    mrpPaise: 185000,
    rating: 4.4,
    reviewCount: 61,
    badgeLabel: "COD Eligible",
    inStock: true,
    createdAt: "2026-12-18T10:00:00Z",
  },
  {
    id: "cat-3",
    slug: "himalaya-erina-ep-tick-shampoo",
    title: "Himalaya Erina-EP Anti-Tick Pet Shampoo — 200 ml",
    brandName: "Himalaya",
    sellerName: "C-Scheme Vet Supplies",
    species: "dog",
    category: "grooming",
    lifeStage: "all",
    breedSize: "all",
    pricePaise: 28500,
    mrpPaise: 32000,
    rating: 4.3,
    reviewCount: 73,
    inStock: true,
    createdAt: "2026-12-15T10:00:00Z",
  },
  {
    id: "cat-4",
    slug: "rope-chew-toy-combo-set",
    title: "Durable Cotton Rope Chew Toy Combo Set (3 Pack)",
    brandName: "PawPlay",
    sellerName: "Pink City Pets",
    species: "dog",
    category: "toys",
    lifeStage: "all",
    breedSize: "small",
    pricePaise: 39900,
    mrpPaise: 59900,
    rating: 4.2,
    reviewCount: 54,
    inStock: false,
    createdAt: "2026-12-10T10:00:00Z",
  },
  {
    id: "cat-5",
    slug: "whiskas-ocean-fish-adult-cat-food",
    title: "Whiskas Ocean Fish Adult Dry Cat Food — 1.2 kg",
    brandName: "Whiskas",
    sellerName: "Vaishali Pet Care",
    species: "cat",
    category: "food",
    lifeStage: "adult",
    breedSize: "all",
    pricePaise: 44900,
    mrpPaise: 52000,
    rating: 4.6,
    reviewCount: 94,
    badgeLabel: "Jaipur Fast",
    inStock: true,
    createdAt: "2026-12-19T10:00:00Z",
  },
  {
    id: "cat-6",
    slug: "bentonite-lavender-cat-litter-10kg",
    title: "Ultra-Clumping Lavender Bentonite Cat Litter — 10 kg",
    brandName: "PurePaw",
    sellerName: "Vaishali Pet Care",
    species: "cat",
    category: "litter",
    lifeStage: "all",
    breedSize: "all",
    pricePaise: 69900,
    mrpPaise: 89900,
    rating: 4.8,
    reviewCount: 210,
    badgeLabel: "Best Seller",
    inStock: true,
    createdAt: "2026-12-22T10:00:00Z",
  },
  {
    id: "cat-7",
    slug: "whiskas-kitten-tuna-pouch-pack",
    title: "Whiskas Kitten Tuna Wet Food Pouches (12 Pack)",
    brandName: "Whiskas",
    sellerName: "Mansarovar Pet Hub",
    species: "cat",
    category: "treats",
    lifeStage: "puppy-kitten",
    breedSize: "all",
    pricePaise: 54000,
    mrpPaise: 60000,
    rating: 4.5,
    reviewCount: 41,
    inStock: true,
    createdAt: "2026-12-14T10:00:00Z",
  },
  {
    id: "cat-8",
    slug: "natural-seed-mix-budgies-1kg",
    title: "Vitamin-Enriched Natural Seed Mix for Budgies — 1 kg",
    brandName: "FeatherJoy",
    sellerName: "C-Scheme Vet Supplies",
    species: "bird",
    category: "food",
    lifeStage: "all",
    breedSize: "all",
    pricePaise: 32900,
    mrpPaise: 39900,
    rating: 4.1,
    reviewCount: 29,
    inStock: true,
    createdAt: "2026-12-12T10:00:00Z",
  },
  {
    id: "cat-9",
    slug: "aqualife-tropical-fish-flakes",
    title: "AquaLife Color-Boost Tropical Fish Flakes — 250 g",
    brandName: "AquaLife",
    sellerName: "Pink City Pets",
    species: "fish",
    category: "food",
    lifeStage: "all",
    breedSize: "all",
    pricePaise: 24900,
    mrpPaise: 29900,
    rating: 4.3,
    reviewCount: 18,
    inStock: true,
    createdAt: "2026-12-11T10:00:00Z",
  },
  {
    id: "cat-10",
    slug: "cozy-paper-bedding-hamsters",
    title: "CozyBedding Dust-Free Paper Bedding for Small Pets — 10 L",
    brandName: "CozyBedding",
    sellerName: "Vaishali Pet Care",
    species: "small-pet",
    category: "accessories",
    lifeStage: "all",
    breedSize: "small",
    pricePaise: 49900,
    mrpPaise: 59900,
    rating: 4.5,
    reviewCount: 22,
    inStock: true,
    createdAt: "2026-12-13T10:00:00Z",
  },
  {
    id: "cat-11",
    slug: "drools-senior-dog-joint-care",
    title: "Drools Senior Dog Joint Care Dry Food — 3 kg",
    brandName: "Drools",
    sellerName: "Mansarovar Pet Hub",
    species: "dog",
    category: "food",
    lifeStage: "senior",
    breedSize: "large",
    pricePaise: 129900,
    mrpPaise: 159900,
    rating: 4.4,
    reviewCount: 37,
    inStock: true,
    createdAt: "2026-12-09T10:00:00Z",
  },
  {
    id: "cat-12",
    slug: "pawplay-feather-wand-cat-toy",
    title: "PawPlay Interactive Feather Wand Cat Toy",
    brandName: "PawPlay",
    sellerName: "C-Scheme Vet Supplies",
    species: "cat",
    category: "toys",
    lifeStage: "all",
    breedSize: "all",
    pricePaise: 19900,
    mrpPaise: 24900,
    rating: 4.0,
    reviewCount: 33,
    inStock: true,
    createdAt: "2026-12-08T10:00:00Z",
  },
];

export function filterAndPaginateCatalog(reqUrl: URL): CatalogListResponse {
  const q = reqUrl.searchParams.get("q")?.trim().toLowerCase();
  const species = reqUrl.searchParams.get("species")?.toLowerCase();
  const category = reqUrl.searchParams.get("category")?.toLowerCase();
  const brand = reqUrl.searchParams.get("brand");
  const lifeStage = reqUrl.searchParams.get("lifeStage");
  const breedSize = reqUrl.searchParams.get("breedSize");
  const minPricePaise = Number(reqUrl.searchParams.get("minPricePaise"));
  const maxPricePaise = Number(reqUrl.searchParams.get("maxPricePaise"));
  const inStockOnly = reqUrl.searchParams.get("inStock") === "true";
  const sort = reqUrl.searchParams.get("sort") ?? "relevance";
  const page = Math.max(1, Number(reqUrl.searchParams.get("page") ?? "1") || 1);
  const limit = Math.max(1, Number(reqUrl.searchParams.get("limit") ?? "6") || 6);

  const filtered = mockCatalogProducts.filter((item) => {
    if (
      q &&
      !item.title.toLowerCase().includes(q) &&
      !item.brandName.toLowerCase().includes(q) &&
      !item.species.toLowerCase().includes(q) &&
      !item.category.toLowerCase().includes(q)
    ) {
      return false;
    }
    if (species && item.species !== species) return false;
    if (category && item.category !== category) return false;
    if (brand && item.brandName !== brand) return false;
    if (lifeStage && item.lifeStage !== lifeStage) return false;
    if (breedSize && item.breedSize !== breedSize) return false;
    if (Number.isFinite(minPricePaise) && minPricePaise > 0 && item.pricePaise < minPricePaise) {
      return false;
    }
    if (Number.isFinite(maxPricePaise) && maxPricePaise > 0 && item.pricePaise > maxPricePaise) {
      return false;
    }
    if (inStockOnly && !item.inStock) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (sort === "price_asc") return a.pricePaise - b.pricePaise;
    if (sort === "price_desc") return b.pricePaise - a.pricePaise;
    if (sort === "rating") return b.rating - a.rating;
    if (sort === "newest") return b.createdAt.localeCompare(a.createdAt);
    return 0;
  });

  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;

  return {
    items: sorted.slice(start, start + limit),
    total,
    page: safePage,
    limit,
    totalPages,
  };
}

export function getMockProductDetail(slug: string): ProductDetail | null {
  const base = mockCatalogProducts.find((item) => item.slug === slug);
  if (!base) return null;

  const baseMrp = base.mrpPaise ?? Math.round(base.pricePaise * 1.15);
  return {
    ...base,
    description: `${base.title} sourced directly from verified Jaipur seller ${base.sellerName}. Carefully packed for fast local delivery across Jaipur launch zones.`,
    images: [],
    variants: [
      {
        id: `${base.id}-v1`,
        label: "Standard Pack",
        sku: `${base.id.toUpperCase()}-STD`,
        pricePaise: base.pricePaise,
        mrpPaise: baseMrp,
        stockQuantity: base.inStock ? 14 : 0,
        inStock: base.inStock,
      },
      {
        id: `${base.id}-v2`,
        label: "Value Pack (2x)",
        sku: `${base.id.toUpperCase()}-VAL`,
        pricePaise: Math.round(base.pricePaise * 1.85),
        mrpPaise: baseMrp * 2,
        stockQuantity: base.inStock ? 6 : 0,
        inStock: base.inStock,
      },
      {
        id: `${base.id}-v3`,
        label: "Jumbo Pack",
        sku: `${base.id.toUpperCase()}-JMB`,
        pricePaise: Math.round(base.pricePaise * 2.6),
        mrpPaise: baseMrp * 3,
        stockQuantity: 0,
        inStock: false,
      },
    ],
    attributes: {
      Brand: base.brandName,
      Species: base.species,
      Category: base.category,
      "Life Stage": base.lifeStage,
      "Breed Size": base.breedSize,
      Seller: base.sellerName,
    },
  };
}
