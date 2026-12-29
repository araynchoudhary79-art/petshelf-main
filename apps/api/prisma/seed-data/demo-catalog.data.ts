import type { PetSpecies } from "./pet-taxonomy.data.js";

export interface SeedDemoUser {
  id: string;
  email: string;
  phone: string;
  fullName: string;
  role: "ADMIN" | "SELLER" | "CUSTOMER";
  isActive: boolean;
}

export interface SeedDemoSeller {
  id: string;
  userId: string;
  businessName: string;
  slug: string;
  gstin: string;
  kycStatus: "APPROVED" | "PENDING";
  commissionBps: number;
  pickupAddress: string;
  pickupPincode: string;
  isActive: boolean;
  servicePincodes: readonly string[] | "ALL_JAIPUR";
  deliveryFeePaise: bigint;
  freeDeliveryAbovePaise: bigint | null;
}

export interface SeedDemoAddress {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  recipientPhone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  pincode: string;
  isDefault: boolean;
}

export interface SeedProductVariant {
  id: string;
  sku: string;
  variantName: string;
  attributes: { packSize: string; gstRateBps: number };
  mrpPaise: bigint;
  pricePaise: bigint;
  stockQuantity: number;
  weightGrams: number;
}

export interface SeedProduct {
  id: string;
  sellerSlug: string;
  categorySlug: string;
  brandSlug: string;
  title: string;
  slug: string;
  description: string;
  species: PetSpecies;
  variants: readonly SeedProductVariant[];
}

const uId = (n: number): string => `40000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const sId = (n: number): string => `50000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const aId = (n: number): string => `60000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const pId = (n: number): string => `70000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const vId = (n: number): string => `80000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const DEMO_USERS: readonly SeedDemoUser[] = [
  {
    id: uId(1),
    email: "admin@petshelf.in",
    phone: "+919829000001",
    fullName: "PetShelf Admin",
    role: "ADMIN",
    isActive: true,
  },
  {
    id: uId(2),
    email: "jaipurpetworld@petshelf.in",
    phone: "+919829000002",
    fullName: "Rajesh Agarwal",
    role: "SELLER",
    isActive: true,
  },
  {
    id: uId(3),
    email: "pinkcitypaws@petshelf.in",
    phone: "+919829000003",
    fullName: "Meera Rathore",
    role: "SELLER",
    isActive: true,
  },
  {
    id: uId(4),
    email: "newseller@petshelf.in",
    phone: "+919829000004",
    fullName: "Vikram Shekhawat",
    role: "SELLER",
    isActive: true,
  },
  {
    id: uId(5),
    email: "buyer@petshelf.in",
    phone: "+919829000005",
    fullName: "Aarav Sharma",
    role: "CUSTOMER",
    isActive: true,
  },
];

export const DEMO_SELLERS: readonly SeedDemoSeller[] = [
  {
    id: sId(1),
    userId: uId(2),
    businessName: "Jaipur Pet World — Vaishali Nagar",
    slug: "jaipur-pet-world-vaishali-nagar",
    gstin: "08AAAFJ1234A1Z5",
    kycStatus: "APPROVED",
    commissionBps: 1000,
    pickupAddress: "Shop 14, Gautam Marg, Vaishali Nagar, Jaipur",
    pickupPincode: "302021",
    isActive: true,
    servicePincodes: "ALL_JAIPUR",
    deliveryFeePaise: 4000n,
    freeDeliveryAbovePaise: 99900n,
  },
  {
    id: sId(2),
    userId: uId(3),
    businessName: "Pink City Paws — Malviya Nagar",
    slug: "pink-city-paws-malviya-nagar",
    gstin: "08AABCP5678B1Z2",
    kycStatus: "APPROVED",
    commissionBps: 1200,
    pickupAddress: "G-7, Gaurav Tower Marg, Malviya Nagar, Jaipur",
    pickupPincode: "302017",
    isActive: true,
    servicePincodes: ["302015", "302017", "302018", "302020", "302033"],
    deliveryFeePaise: 3000n,
    freeDeliveryAbovePaise: 79900n,
  },
  {
    id: sId(3),
    userId: uId(4),
    businessName: "Royal Paws Mansarovar",
    slug: "royal-paws-mansarovar",
    gstin: "08AADCR9012C1Z9",
    kycStatus: "PENDING",
    commissionBps: 1000,
    pickupAddress: "Plot 88, Madhyam Marg, Mansarovar, Jaipur",
    pickupPincode: "302020",
    isActive: false,
    servicePincodes: [],
    deliveryFeePaise: 4000n,
    freeDeliveryAbovePaise: null,
  },
];

export const DEMO_CUSTOMER_ADDRESSES: readonly SeedDemoAddress[] = [
  {
    id: aId(1),
    userId: uId(5),
    label: "Home",
    recipientName: "Aarav Sharma",
    recipientPhone: "+919829000005",
    line1: "Plot 42, Gautam Marg, Vaishali Nagar",
    line2: "Apartment 302",
    landmark: "Near Nursery Circle",
    pincode: "302021",
    isDefault: true,
  },
  {
    id: aId(2),
    userId: uId(5),
    label: "Parents Home",
    recipientName: "Aarav Sharma",
    recipientPhone: "+919829000005",
    line1: "B-19, Sector 4, Malviya Nagar",
    line2: null,
    landmark: "Behind World Trade Park",
    pincode: "302017",
    isDefault: false,
  },
];

export const DEMO_PRODUCTS: readonly SeedProduct[] = [
  {
    id: pId(1),
    sellerSlug: "jaipur-pet-world-vaishali-nagar",
    categorySlug: "dog-dry-food",
    brandSlug: "royal-canin",
    title: "Royal Canin Maxi Adult Dry Dog Food",
    slug: "royal-canin-maxi-adult-dry-dog-food",
    description:
      "Complete balanced nutrition for large breed adult dogs aged 15 months to 5 years.",
    species: "DOG",
    variants: [
      {
        id: vId(1),
        sku: "RC-MAXI-ADULT-1KG",
        variantName: "1 kg",
        attributes: { packSize: "1 kg", gstRateBps: 1800 },
        mrpPaise: 95000n,
        pricePaise: 85500n,
        stockQuantity: 30,
        weightGrams: 1000,
      },
      {
        id: vId(2),
        sku: "RC-MAXI-ADULT-4KG",
        variantName: "4 kg",
        attributes: { packSize: "4 kg", gstRateBps: 1800 },
        mrpPaise: 325000n,
        pricePaise: 292500n,
        stockQuantity: 18,
        weightGrams: 4000,
      },
      {
        id: vId(3),
        sku: "RC-MAXI-ADULT-10KG",
        variantName: "10 kg",
        attributes: { packSize: "10 kg", gstRateBps: 1800 },
        mrpPaise: 720000n,
        pricePaise: 648000n,
        stockQuantity: 8,
        weightGrams: 10000,
      },
    ],
  },
  {
    id: pId(2),
    sellerSlug: "jaipur-pet-world-vaishali-nagar",
    categorySlug: "dog-dry-food",
    brandSlug: "drools",
    title: "Drools Chicken & Egg Adult Dry Dog Food",
    slug: "drools-chicken-egg-adult-dry-dog-food",
    description:
      "High-protein adult dog kibble with real chicken, eggs, and essential omega fatty acids.",
    species: "DOG",
    variants: [
      {
        id: vId(4),
        sku: "DRL-CHK-EGG-3KG",
        variantName: "3 kg",
        attributes: { packSize: "3 kg", gstRateBps: 1800 },
        mrpPaise: 69900n,
        pricePaise: 59900n,
        stockQuantity: 45,
        weightGrams: 3000,
      },
      {
        id: vId(5),
        sku: "DRL-CHK-EGG-10KG",
        variantName: "10 kg",
        attributes: { packSize: "10 kg", gstRateBps: 1800 },
        mrpPaise: 199900n,
        pricePaise: 169900n,
        stockQuantity: 22,
        weightGrams: 10000,
      },
    ],
  },
  {
    id: pId(3),
    sellerSlug: "jaipur-pet-world-vaishali-nagar",
    categorySlug: "bird-seeds-pellets",
    brandSlug: "petslife",
    title: "Petslife Hand Feeding & Budgie Seed Mix",
    slug: "petslife-budgie-seed-mix",
    description: "Nutrient-rich daily seed blend for budgies, cockatiels, and lovebirds.",
    species: "BIRD",
    variants: [
      {
        id: vId(6),
        sku: "PL-BUDGIE-500G",
        variantName: "500 g",
        attributes: { packSize: "500 g", gstRateBps: 500 },
        mrpPaise: 24900n,
        pricePaise: 21500n,
        stockQuantity: 50,
        weightGrams: 500,
      },
      {
        id: vId(7),
        sku: "PL-BUDGIE-1KG",
        variantName: "1 kg",
        attributes: { packSize: "1 kg", gstRateBps: 500 },
        mrpPaise: 44900n,
        pricePaise: 38900n,
        stockQuantity: 35,
        weightGrams: 1000,
      },
    ],
  },
  {
    id: pId(4),
    sellerSlug: "pink-city-paws-malviya-nagar",
    categorySlug: "cat-dry-food",
    brandSlug: "whiskas",
    title: "Whiskas Adult Ocean Fish Dry Cat Food",
    slug: "whiskas-adult-ocean-fish-dry-cat-food",
    description: "Complete and balanced ocean fish dry food for healthy coat and urinary support.",
    species: "CAT",
    variants: [
      {
        id: vId(8),
        sku: "WHK-OCEAN-1.2KG",
        variantName: "1.2 kg",
        attributes: { packSize: "1.2 kg", gstRateBps: 1800 },
        mrpPaise: 45500n,
        pricePaise: 41000n,
        stockQuantity: 40,
        weightGrams: 1200,
      },
      {
        id: vId(9),
        sku: "WHK-OCEAN-3KG",
        variantName: "3 kg",
        attributes: { packSize: "3 kg", gstRateBps: 1800 },
        mrpPaise: 99900n,
        pricePaise: 89900n,
        stockQuantity: 20,
        weightGrams: 3000,
      },
      {
        id: vId(10),
        sku: "WHK-OCEAN-7KG",
        variantName: "7 kg",
        attributes: { packSize: "7 kg", gstRateBps: 1800 },
        mrpPaise: 219900n,
        pricePaise: 194900n,
        stockQuantity: 10,
        weightGrams: 7000,
      },
    ],
  },
  {
    id: pId(5),
    sellerSlug: "pink-city-paws-malviya-nagar",
    categorySlug: "cat-wet-food",
    brandSlug: "sheba",
    title: "Sheba Rich Premium Tuna & Pumpkin Gravy",
    slug: "sheba-premium-tuna-pumpkin-gravy",
    description: "Gourmet wet cat food pouches crafted with real tuna and pumpkin in savory gravy.",
    species: "CAT",
    variants: [
      {
        id: vId(11),
        sku: "SHB-TUNA-6X70G",
        variantName: "Pack of 6 x 70 g",
        attributes: { packSize: "420 g", gstRateBps: 1800 },
        mrpPaise: 36000n,
        pricePaise: 32500n,
        stockQuantity: 60,
        weightGrams: 420,
      },
      {
        id: vId(12),
        sku: "SHB-TUNA-12X70G",
        variantName: "Pack of 12 x 70 g",
        attributes: { packSize: "840 g", gstRateBps: 1800 },
        mrpPaise: 72000n,
        pricePaise: 62900n,
        stockQuantity: 28,
        weightGrams: 840,
      },
    ],
  },
  {
    id: pId(6),
    sellerSlug: "pink-city-paws-malviya-nagar",
    categorySlug: "fish-flakes-pellets",
    brandSlug: "taiyo",
    title: "Taiyo Special Aquarium Fish Food Pellets",
    slug: "taiyo-special-aquarium-fish-food",
    description: "Floating color-enhancing spirulina pellets suitable for tropical aquarium fish.",
    species: "FISH",
    variants: [
      {
        id: vId(13),
        sku: "TYO-SPEC-250G",
        variantName: "250 g",
        attributes: { packSize: "250 g", gstRateBps: 1800 },
        mrpPaise: 18000n,
        pricePaise: 15500n,
        stockQuantity: 55,
        weightGrams: 250,
      },
      {
        id: vId(14),
        sku: "TYO-SPEC-1KG",
        variantName: "1 kg",
        attributes: { packSize: "1 kg", gstRateBps: 1800 },
        mrpPaise: 59000n,
        pricePaise: 49900n,
        stockQuantity: 24,
        weightGrams: 1000,
      },
    ],
  },
];

export function computeMinPricePaise(variants: readonly SeedProductVariant[]): bigint {
  if (variants.length === 0) {
    throw new Error("Product must have at least one variant");
  }
  let min = variants[0]!.pricePaise;
  for (const v of variants) {
    if (v.pricePaise > v.mrpPaise) {
      throw new Error(
        `Variant ${v.sku}: pricePaise (${v.pricePaise}) exceeds mrpPaise (${v.mrpPaise})`,
      );
    }
    if (v.stockQuantity < 0) {
      throw new Error(`Variant ${v.sku}: stockQuantity (${v.stockQuantity}) must be >= 0`);
    }
    if (v.pricePaise < min) min = v.pricePaise;
  }
  return min;
}
