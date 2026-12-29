import { ApiProperty } from "@nestjs/swagger";

export class AddCartItemRequestDto {
  @ApiProperty({ example: "50000000-0000-4000-8000-000000000001" })
  variantId!: string;

  @ApiProperty({ example: 2, minimum: 1 })
  quantity!: number;
}

export class UpdateCartItemRequestDto {
  @ApiProperty({ example: 1, minimum: 1 })
  quantity!: number;
}

export class CartItemDto {
  @ApiProperty({ example: "90000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "50000000-0000-4000-8000-000000000001" })
  variantId!: string;

  @ApiProperty({ example: "Royal Canin Maxi Adult 3kg" })
  title!: string;

  @ApiProperty({ example: 2 })
  quantity!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 239900 })
  pricePaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 265000 })
  mrpPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 479800 })
  subtotalPaise!: number;
}

export class CartSellerGroupDto {
  @ApiProperty({ example: "60000000-0000-4000-8000-000000000001" })
  sellerId!: string;

  @ApiProperty({ example: "PinkCity Pet Supplies" })
  storeName!: string;

  @ApiProperty({ type: [CartItemDto] })
  items!: CartItemDto[];

  @ApiProperty({ type: "integer", format: "int64", example: 479800 })
  subtotalPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 4900 })
  deliveryFeePaise!: number;
}

export class CartResponseDto {
  @ApiProperty({ type: [CartSellerGroupDto] })
  groups!: CartSellerGroupDto[];

  @ApiProperty({ type: "integer", format: "int64", example: 479800 })
  subtotalPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 0 })
  discountPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 4900 })
  shippingPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 0 })
  taxPaise!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 484700 })
  totalPaise!: number;
}
