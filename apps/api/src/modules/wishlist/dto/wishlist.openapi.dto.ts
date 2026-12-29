import { ApiProperty } from "@nestjs/swagger";

export class AddWishlistItemRequestDto {
  @ApiProperty({ example: "70000000-0000-4000-8000-000000000001" })
  productId!: string;
}

export class WishlistItemResponseDto {
  @ApiProperty({ example: "70000000-0000-4000-8000-000000000001" })
  productId!: string;

  @ApiProperty({ example: "royal-canin-maxi-adult-dry-dog-food" })
  slug!: string;

  @ApiProperty({ example: "Royal Canin Maxi Adult Dry Dog Food" })
  title!: string;

  @ApiProperty({ type: "integer", format: "int64", example: 239900 })
  pricePaise!: number;

  @ApiProperty({ example: "2026-12-26T10:00:00.000Z" })
  addedAt!: string;
}

export class RemoveWishlistResponseDto {
  @ApiProperty({ example: true, enum: [true] })
  deleted!: true;

  @ApiProperty({ example: "70000000-0000-4000-8000-000000000001" })
  productId!: string;
}
