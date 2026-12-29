import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CreateAddressRequestDto {
  @ApiProperty({ example: "Home" })
  label!: string;

  @ApiProperty({ example: "Aarav Sharma" })
  recipientName!: string;

  @ApiProperty({ example: "+919829012345" })
  phone!: string;

  @ApiProperty({ example: "Plot 42, Gautam Marg, Vaishali Nagar" })
  line1!: string;

  @ApiPropertyOptional({ example: "Near Nursery Circle" })
  line2?: string;

  @ApiProperty({ example: "Jaipur" })
  city!: string;

  @ApiProperty({ example: "Rajasthan" })
  state!: string;

  @ApiProperty({ example: "302021" })
  pincode!: string;

  @ApiPropertyOptional({ example: true, default: false })
  isDefault?: boolean;
}

export class UpdateAddressRequestDto {
  @ApiPropertyOptional({ example: "Office" })
  label?: string;

  @ApiPropertyOptional({ example: "Plot 12, MI Road, C-Scheme" })
  line1?: string;

  @ApiPropertyOptional({ example: "302001" })
  pincode?: string;

  @ApiPropertyOptional({ example: true })
  isDefault?: boolean;
}

export class AddressResponseDto extends CreateAddressRequestDto {
  @ApiProperty({ example: "22222222-2222-4222-8222-222222222201" })
  id!: string;

  @ApiProperty({ example: "2026-12-26T10:00:00.000Z" })
  createdAt!: string;

  @ApiProperty({ example: "2026-12-26T10:00:00.000Z" })
  updatedAt!: string;
}

export class DeleteResultDto {
  @ApiProperty({ example: true, enum: [true] })
  deleted!: true;

  @ApiProperty({ example: "22222222-2222-4222-8222-222222222201" })
  id!: string;
}
