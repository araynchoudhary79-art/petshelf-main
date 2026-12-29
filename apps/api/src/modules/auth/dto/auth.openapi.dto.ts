import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class UserSummaryDto {
  @ApiProperty({ example: "11111111-1111-4111-8111-111111111101" })
  id!: string;

  @ApiProperty({ example: "aarav.sharma@example.in" })
  email!: string;

  @ApiProperty({ example: "Aarav Sharma" })
  fullName!: string;

  @ApiPropertyOptional({ example: "+919829012345" })
  phone?: string;

  @ApiProperty({ enum: ["CUSTOMER", "SELLER", "ADMIN"], example: "CUSTOMER" })
  role!: "CUSTOMER" | "SELLER" | "ADMIN";

  @ApiProperty({ example: "2026-12-26T10:00:00.000Z" })
  createdAt!: string;
}

export class RegisterRequestDto {
  @ApiProperty({ example: "Aarav Sharma" })
  fullName!: string;

  @ApiProperty({ example: "aarav.sharma@example.in" })
  email!: string;

  @ApiProperty({ example: "+919829012345" })
  phone!: string;

  @ApiProperty({ example: "Pawsome@2026", minLength: 8 })
  password!: string;
}

export class LoginRequestDto {
  @ApiProperty({ example: "aarav.sharma@example.in" })
  email!: string;

  @ApiProperty({ example: "Pawsome@2026" })
  password!: string;
}

export class ForgotPasswordRequestDto {
  @ApiProperty({ example: "aarav.sharma@example.in" })
  email!: string;
}

export class ResetPasswordRequestDto {
  @ApiProperty({ example: "rst_8f4d9c2b1e0a4f6d9b3c" })
  token!: string;

  @ApiProperty({ example: "NewPawsome@2026", minLength: 8 })
  newPassword!: string;
}

export class AuthTokensResponseDto {
  @ApiProperty({ example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." })
  accessToken!: string;

  @ApiProperty({ example: 900 })
  expiresIn!: number;

  @ApiProperty({ type: UserSummaryDto })
  user!: UserSummaryDto;
}

export class MessageResponseDto {
  @ApiProperty({ example: "If the email is registered, a password reset link has been sent." })
  message!: string;
}

export class LogoutResponseDto {
  @ApiProperty({ example: true, enum: [true] })
  loggedOut!: true;
}
