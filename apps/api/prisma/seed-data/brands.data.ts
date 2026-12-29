export interface SeedBrand {
  id: string;
  name: string;
  slug: string;
}

const brandId = (n: number): string =>
  `30000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const PET_BRANDS: readonly SeedBrand[] = [
  { id: brandId(1), name: "Royal Canin", slug: "royal-canin" },
  { id: brandId(2), name: "Pedigree", slug: "pedigree" },
  { id: brandId(3), name: "Drools", slug: "drools" },
  { id: brandId(4), name: "Farmina N&D", slug: "farmina-nd" },
  { id: brandId(5), name: "Whiskas", slug: "whiskas" },
  { id: brandId(6), name: "Sheba", slug: "sheba" },
  { id: brandId(7), name: "Himalaya Companion Care", slug: "himalaya-companion-care" },
  { id: brandId(8), name: "Heads Up For Tails", slug: "heads-up-for-tails" },
  { id: brandId(9), name: "Petslife", slug: "petslife" },
  { id: brandId(10), name: "Boltz", slug: "boltz" },
  { id: brandId(11), name: "Orijen", slug: "orijen" },
  { id: brandId(12), name: "Meat Up", slug: "meat-up" },
  { id: brandId(13), name: "Purepet", slug: "purepet" },
  { id: brandId(14), name: "Taiyo", slug: "taiyo" },
  { id: brandId(15), name: "Vitapol", slug: "vitapol" },
];
