import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CreateReviewRequestDto {
  @ApiProperty({ example: 5, minimum: 1, maximum: 5 })
  rating!: number;

  @ApiPropertyOptional({ example: "Great kibble quality" })
  title?: string;

  @ApiProperty({ example: "Delivered in 4 hours to Vaishali Nagar, fresh sealed bag." })
  comment!: string;
}

export class ReviewResponseDto {
  @ApiProperty({ example: "80000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "70000000-0000-4000-8000-000000000001" })
  productId!: string;

  @ApiProperty({ example: "Aarav S." })
  authorDisplayName!: string;

  @ApiProperty({ example: 5 })
  rating!: number;

  @ApiPropertyOptional({ example: "Great kibble quality" })
  title?: string;

  @ApiProperty({ example: "Delivered in 4 hours to Vaishali Nagar, fresh sealed bag." })
  comment!: string;

  @ApiProperty({ example: true })
  isVerifiedPurchase!: boolean;

  @ApiProperty({ example: "2026-12-26T10:00:00.000Z" })
  createdAt!: string;
}
