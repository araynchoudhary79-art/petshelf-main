import { ApiProperty } from "@nestjs/swagger";
import { z } from "zod";

export const ServiceabilityQuerySchema = z.object({
  pincode: z.string().regex(/^\d{6}$/, "PIN code must be a 6-digit Indian postal code"),
});

export type ServiceabilityQuery = z.infer<typeof ServiceabilityQuerySchema>;

export class CityDto {
  @ApiProperty({ example: "10000000-0000-4000-8000-000000000001" })
  id!: string;

  @ApiProperty({ example: "Jaipur" })
  name!: string;

  @ApiProperty({ example: "Rajasthan" })
  state!: string;

  @ApiProperty({ example: "jaipur" })
  slug!: string;

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class ServiceabilityResponseDto {
  @ApiProperty({ example: "302021" })
  pincode!: string;

  @ApiProperty({ example: true })
  serviceable!: boolean;

  @ApiProperty({ type: String, nullable: true, example: "10000000-0000-4000-8000-000000000001" })
  cityId!: string | null;

  @ApiProperty({ type: String, nullable: true, example: "Jaipur" })
  cityName!: string | null;

  @ApiProperty({ type: String, nullable: true, example: "Rajasthan" })
  state!: string | null;

  @ApiProperty({ type: String, nullable: true, example: "Vaishali Nagar / Chitrakoot" })
  areaName!: string | null;

  @ApiProperty({ example: true })
  codEnabled!: boolean;
}
