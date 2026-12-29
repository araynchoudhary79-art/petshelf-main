export type PetSpecies = "DOG" | "CAT" | "BIRD" | "FISH" | "SMALL_PET";

export interface SeedCategory {
  id: string;
  parentId: string | null;
  parentSlug: string | null;
  name: string;
  slug: string;
  species: PetSpecies;
  returnWindowDays: number;
  isConsumable: boolean;
}

const catId = (n: number): string =>
  `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const PET_CATEGORIES: readonly SeedCategory[] = [
  // DOG
  { id: catId(1), parentId: null, parentSlug: null, name: "Dog Food & Treats", slug: "dog-food-treats", species: "DOG", returnWindowDays: 2, isConsumable: true },
  { id: catId(2), parentId: catId(1), parentSlug: "dog-food-treats", name: "Dry Food", slug: "dog-dry-food", species: "DOG", returnWindowDays: 2, isConsumable: true },
  { id: catId(3), parentId: catId(1), parentSlug: "dog-food-treats", name: "Wet Food", slug: "dog-wet-food", species: "DOG", returnWindowDays: 2, isConsumable: true },
  { id: catId(4), parentId: catId(1), parentSlug: "dog-food-treats", name: "Treats & Chews", slug: "dog-treats-chews", species: "DOG", returnWindowDays: 2, isConsumable: true },
  { id: catId(5), parentId: null, parentSlug: null, name: "Dog Essentials & Accessories", slug: "dog-essentials", species: "DOG", returnWindowDays: 7, isConsumable: false },
  { id: catId(6), parentId: catId(5), parentSlug: "dog-essentials", name: "Grooming & Hygiene", slug: "dog-grooming-hygiene", species: "DOG", returnWindowDays: 7, isConsumable: false },
  { id: catId(7), parentId: catId(5), parentSlug: "dog-essentials", name: "Toys & Enrichment", slug: "dog-toys-enrichment", species: "DOG", returnWindowDays: 7, isConsumable: false },
  { id: catId(8), parentId: catId(5), parentSlug: "dog-essentials", name: "Beds & Collars", slug: "dog-beds-collars", species: "DOG", returnWindowDays: 7, isConsumable: false },

  // CAT
  { id: catId(101), parentId: null, parentSlug: null, name: "Cat Food & Treats", slug: "cat-food-treats", species: "CAT", returnWindowDays: 2, isConsumable: true },
  { id: catId(102), parentId: catId(101), parentSlug: "cat-food-treats", name: "Dry Food", slug: "cat-dry-food", species: "CAT", returnWindowDays: 2, isConsumable: true },
  { id: catId(103), parentId: catId(101), parentSlug: "cat-food-treats", name: "Wet Food", slug: "cat-wet-food", species: "CAT", returnWindowDays: 2, isConsumable: true },
  { id: catId(104), parentId: catId(101), parentSlug: "cat-food-treats", name: "Treats & Catnip", slug: "cat-treats-catnip", species: "CAT", returnWindowDays: 2, isConsumable: true },
  { id: catId(105), parentId: null, parentSlug: null, name: "Cat Essentials & Accessories", slug: "cat-essentials", species: "CAT", returnWindowDays: 7, isConsumable: false },
  { id: catId(106), parentId: catId(105), parentSlug: "cat-essentials", name: "Grooming & Hygiene", slug: "cat-grooming-hygiene", species: "CAT", returnWindowDays: 7, isConsumable: false },
  { id: catId(107), parentId: catId(105), parentSlug: "cat-essentials", name: "Toys & Scratchers", slug: "cat-toys-scratchers", species: "CAT", returnWindowDays: 7, isConsumable: false },
  { id: catId(108), parentId: catId(105), parentSlug: "cat-essentials", name: "Beds & Collars", slug: "cat-beds-collars", species: "CAT", returnWindowDays: 7, isConsumable: false },

  // BIRD
  { id: catId(201), parentId: null, parentSlug: null, name: "Bird Food & Nutrition", slug: "bird-food-nutrition", species: "BIRD", returnWindowDays: 2, isConsumable: true },
  { id: catId(202), parentId: catId(201), parentSlug: "bird-food-nutrition", name: "Seed Mixes & Pellets", slug: "bird-seeds-pellets", species: "BIRD", returnWindowDays: 2, isConsumable: true },
  { id: catId(203), parentId: catId(201), parentSlug: "bird-food-nutrition", name: "Bird Treats", slug: "bird-treats", species: "BIRD", returnWindowDays: 2, isConsumable: true },
  { id: catId(204), parentId: null, parentSlug: null, name: "Bird Housing & Accessories", slug: "bird-housing", species: "BIRD", returnWindowDays: 7, isConsumable: false },
  { id: catId(205), parentId: catId(204), parentSlug: "bird-housing", name: "Cages & Perches", slug: "bird-cages-perches", species: "BIRD", returnWindowDays: 7, isConsumable: false },
  { id: catId(206), parentId: catId(204), parentSlug: "bird-housing", name: "Toys & Feeders", slug: "bird-toys-feeders", species: "BIRD", returnWindowDays: 7, isConsumable: false },

  // FISH
  { id: catId(301), parentId: null, parentSlug: null, name: "Fish Food & Water Care", slug: "fish-food-water-care", species: "FISH", returnWindowDays: 2, isConsumable: true },
  { id: catId(302), parentId: catId(301), parentSlug: "fish-food-water-care", name: "Flakes & Pellets", slug: "fish-flakes-pellets", species: "FISH", returnWindowDays: 2, isConsumable: true },
  { id: catId(303), parentId: catId(301), parentSlug: "fish-food-water-care", name: "Water Conditioners", slug: "fish-water-conditioners", species: "FISH", returnWindowDays: 2, isConsumable: true },
  { id: catId(304), parentId: null, parentSlug: null, name: "Aquarium Equipment", slug: "fish-aquarium-equipment", species: "FISH", returnWindowDays: 7, isConsumable: false },
  { id: catId(305), parentId: catId(304), parentSlug: "fish-aquarium-equipment", name: "Aquariums & Filters", slug: "fish-aquariums-filters", species: "FISH", returnWindowDays: 7, isConsumable: false },
  { id: catId(306), parentId: catId(304), parentSlug: "fish-aquarium-equipment", name: "Lighting & Decor", slug: "fish-lighting-decor", species: "FISH", returnWindowDays: 7, isConsumable: false },

  // SMALL_PET
  { id: catId(401), parentId: null, parentSlug: null, name: "Small Pet Food & Hay", slug: "small-pet-food-hay", species: "SMALL_PET", returnWindowDays: 2, isConsumable: true },
  { id: catId(402), parentId: catId(401), parentSlug: "small-pet-food-hay", name: "Pellets & Hay", slug: "small-pet-pellets-hay", species: "SMALL_PET", returnWindowDays: 2, isConsumable: true },
  { id: catId(403), parentId: catId(401), parentSlug: "small-pet-food-hay", name: "Small Pet Treats", slug: "small-pet-treats", species: "SMALL_PET", returnWindowDays: 2, isConsumable: true },
  { id: catId(404), parentId: null, parentSlug: null, name: "Small Pet Housing & Care", slug: "small-pet-housing", species: "SMALL_PET", returnWindowDays: 7, isConsumable: false },
  { id: catId(405), parentId: catId(404), parentSlug: "small-pet-housing", name: "Cages & Bedding", slug: "small-pet-cages-bedding", species: "SMALL_PET", returnWindowDays: 7, isConsumable: false },
  { id: catId(406), parentId: catId(404), parentSlug: "small-pet-housing", name: "Exercise & Toys", slug: "small-pet-exercise-toys", species: "SMALL_PET", returnWindowDays: 7, isConsumable: false },
];
