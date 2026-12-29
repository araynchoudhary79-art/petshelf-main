import { ApiProperty } from "@nestjs/swagger";

export class RazorpayWebhookAckDto {
  @ApiProperty({ example: true })
  received!: boolean;

  @ApiProperty({ example: "payment.captured" })
  event!: string;
}
