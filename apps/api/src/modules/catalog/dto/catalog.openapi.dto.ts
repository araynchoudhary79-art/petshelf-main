import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { z } from "zod";

export const CATALOG_SPECIES = ["DOG", "CAT", "BIRD", "FISH", "SMALL_PET"] as const;
export type CatalogSpecies = (typeof CATALOG_SPECIES)[number];

export const CatalogSpeciesSchema = z.enum(CATALOG_SPECIES);

export const CategoriesQuerySchema = z.object({
  species: CatalogSpeciesSchema.optional(),
  flat: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});
export type CategoriesQuery = z.infer<typeof CategoriesQuerySchema>;

export const BrandsQuerySchema = z.object({
  species: CatalogSpeciesSchema.optional(),
});
export type BrandsQuery = z.infer<typeof BrandsQuerySchema>;

export const PRODUCT_SORTS = ["relevance", "price_asc", "price_desc", "rating", "newest"] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export const ProductsQuerySchema = z
  .object({
    cityId: z.string().uuid().optional(),
    pincode: z
      .string()
      .regex(/^\d{6}$/, "PIN code must be 6 digits")
      .optional(),
    q: z.string().trim().min(1).max(120).optional(),
    species: CatalogSpeciesSchema.optional(),
    categoryId: z.string().uuid().optional(),
    brandId: z.string().uuid().optional(),
    lifeStage: z.string().trim().min(1).max(40).optional(),
    breedSize: z.string().trim().min(1).max(40).optional(),
    minPrice: z.coerce.number().int().min(0).optional(),
    maxPrice: z.coerce.number().int().min(0).optional(),
    inStock: z
      .enum(["true", "false"])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === "true")),
    sort: z.enum(PRODUCT_SORTS).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .superRefine((val, ctx) => {
    if (val.minPrice !== undefined && val.maxPrice !== undefined && val.minPrice > val.maxPrice) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["minPrice"],
        message: "minPrice must be less than or equal to maxPrice",
      });
    }
  });
export type ProductsQuery = z.infer<typeof ProductsQuerySchema>;

export class CategoryDto {
  @ApiProperty({ example: "20000000-0000-4000-8000-000000000002" })
  id!: string;

  @ApiPropertyOptional({ example: "20000000-0000-4000-8000-000000000001", nullable: true })
  parentId!: string | null;

  @ApiProperty({ example: "Dry Food" })
  name!: string;

  @ApiProperty({ example: "dog-dry-food" })
  slug!: string;

  @ApiProperty({ enum: ["DOG", "CAT", "BIRD", "FISH", "SMALL_PET"], example: "DOG" })
  species!: CatalogSpecies;

  @ApiPropertyOptional({ example: 2 })
  returnWindowDays?: number;

  @ApiPropertyOptional({ example: true })
  isConsumable?: boolean;

  @ApiPropertyOptional({ type: () => [CategoryDto] })
  children?: CategoryDto[];
}

export class BrandDto {
  @ApiProperty({ example: "30000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "Royal Canin" })
  name!: string;

  @ApiProperty({ example: "royal-canin" })
  slug!: string;
}

export class ProductMediaDto {
  @ApiProperty({ example: "40000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "https://cdn.petshelf.in/products/rc-maxi-adult-3kg.webp" })
  url!: string;

  @ApiProperty({ example: "Royal Canin Maxi Adult 3kg" })
  altText!: string;

  @ApiProperty({ example: 0 })
  sortOrder!: number;
}

export const ProductSlugParamSchema = z.object({
  slug: z.string().trim().min(1).max(200),
});
export type ProductSlugParam = z.infer<typeof ProductSlugParamSchema>;

export const ProductDetailQuerySchema = z.object({
  pincode: z
    .string()
    .regex(/^\d{6}$/, "PIN code must be 6 digits")
    .optional(),
  cityId: z.string().uuid().optional(),
});
export type ProductDetailQuery = z.infer<typeof ProductDetailQuerySchema>;

export class ProductLocationServiceabilityDto {
  @ApiProperty({ example: true })
  isServiceableForLocation!: boolean;

  @ApiPropertyOptional({ type: "integer", format: "int64", nullable: true, example: 4000 })
  deliveryFeePaise!: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 1 })
  estimatedDays!: number | null;
}

export class ProductVariantDto {
  @ApiProperty({ example: "50000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "RC-MAXI-ADULT-3KG" })
  sku!: string;

  @ApiProperty({ example: "3 kg" })
  label!: string;

  @ApiProperty({ type: "integer", format: "int64", example: 239900 })
  pricePaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 265000 })
  mrpPaise!: number;

  @ApiProperty({ example: 18 })
  stockQuantity!: number;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiPropertyOptional({ example: 1800 })
  gstRateBps?: number;

  @ApiPropertyOptional({ example: "2027-06-30" })
  expiryDate?: string;

  @ApiPropertyOptional({ example: "Best before 12 months from mfg" })
  bestBeforeNotes?: string;
}

export class SellerBadgeDto {
  @ApiProperty({ example: "60000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "PinkCity Pet Supplies" })
  storeName!: string;

  @ApiProperty({ example: 4.8 })
  rating!: number;

  @ApiProperty({ example: true })
  isVerified!: boolean;
}

export class RatingSummaryDto {
  @ApiProperty({ example: 4.6 })
  average!: number;

  @ApiProperty({ example: 38 })
  count!: number;
}

export class ProductSummaryDto {
  @ApiProperty({ example: "70000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "royal-canin-maxi-adult-dry-dog-food" })
  slug!: string;

  @ApiProperty({ example: "Royal Canin Maxi Adult Dry Dog Food" })
  title!: string;

  @ApiProperty({ enum: ["DOG", "CAT", "BIRD", "FISH", "SMALL_PET"], example: "DOG" })
  species!: "DOG" | "CAT" | "BIRD" | "FISH" | "SMALL_PET";

  @ApiProperty({ example: "ADULT" })
  lifeStage!: string;

  @ApiProperty({ example: "LARGE" })
  breedSize!: string;

  @ApiProperty({ type: "integer", format: "int64", example: 239900 })
  pricePaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 239900 })
  minPricePaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 265000 })
  mrpPaise!: number;

  @ApiProperty({ example: 9 })
  discountPercent!: number;

  @ApiProperty({ example: true })
  inStock!: boolean;

  @ApiPropertyOptional({ type: BrandDto, nullable: true })
  brand!: BrandDto | null;

  @ApiProperty({ type: SellerBadgeDto })
  seller!: SellerBadgeDto;

  @ApiProperty({ type: RatingSummaryDto })
  rating!: RatingSummaryDto;

  @ApiProperty({ example: 38 })
  reviewCount!: number;

  @ApiPropertyOptional({
    example: "https://cdn.petshelf.in/products/rc-maxi-adult-3kg.webp",
    nullable: true,
  })
  thumbnailUrl?: string | null;
}

export class ProductDetailDto extends ProductSummaryDto {
  @ApiProperty({ example: "Complete feed for large breed adult dogs aged 15 months to 5 years." })
  description!: string;

  @ApiProperty({ type: CategoryDto })
  category!: CategoryDto;

  @ApiProperty({ type: [ProductVariantDto] })
  variants!: ProductVariantDto[];

  @ApiProperty({ type: [ProductMediaDto] })
  media!: ProductMediaDto[];

  @ApiPropertyOptional({ type: ProductLocationServiceabilityDto, nullable: true })
  serviceability?: ProductLocationServiceabilityDto | null;

  @ApiProperty({ example: "2026-12-26T10:00:00.000Z" })
  updatedAt!: string;
}
