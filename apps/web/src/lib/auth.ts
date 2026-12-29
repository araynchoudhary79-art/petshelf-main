import {
  LoginSchema,
  PasswordResetConfirmSchema,
  PasswordResetRequestSchema,
  RegisterSchema,
  type AuthUserDto,
  type LoginInput,
  type PasswordResetConfirmInput,
  type PasswordResetRequestInput,
  type RegisterInput,
} from "@petshelf/shared-types";
import { z } from "zod";
import { apiClient } from "./api-client";

export { LoginSchema, PasswordResetConfirmSchema, PasswordResetRequestSchema, RegisterSchema };

export const RegisterFormSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(120),
    email: z.string().trim().email("Enter a valid email address"),
    phone: z
      .string()
      .trim()
      .regex(/^[6-9][0-9]{9}$/, "Enter a valid 10-digit Indian mobile number")
      .optional(),
    password: z.string().min(8, "Password must be at least 8 characters").max(128),
    confirmPassword: z.string().min(1, "Please confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export interface AuthSessionResponse {
  accessToken: string;
  expiresIn: number;
  user: AuthUserDto;
}

export function isSafeRedirectPath(nextPath: string | null | undefined): string {
  if (!nextPath || !nextPath.startsWith("/") || nextPath.startsWith("//")) {
    return "/";
  }
  return nextPath;
}

export function extractFieldErrors(error: {
  issues: Array<{ path: Array<string | number>; message: string }>;
}): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

export async function loginRequest(input: LoginInput): Promise<AuthSessionResponse> {
  const data = await apiClient.post<AuthSessionResponse>("/api/v1/auth/login", input, {
    skipAuthRefresh: true,
  });
  apiClient.setAccessToken(data.accessToken);
  return data;
}

export async function registerRequest(input: RegisterInput): Promise<AuthSessionResponse> {
  const data = await apiClient.post<AuthSessionResponse>("/api/v1/auth/register", input, {
    skipAuthRefresh: true,
  });
  apiClient.setAccessToken(data.accessToken);
  return data;
}

export async function logoutRequest(): Promise<void> {
  try {
    await apiClient.post<{ loggedOut: true }>("/api/v1/auth/logout", undefined, {
      skipAuthRefresh: true,
      csrf: true,
    });
  } finally {
    apiClient.setAccessToken(null);
  }
}

export function getMeRequest(): Promise<AuthUserDto> {
  return apiClient.get<AuthUserDto>("/api/v1/auth/me");
}

export function requestPasswordReset(
  input: PasswordResetRequestInput,
): Promise<{ message: string }> {
  return apiClient.post<{ message: string }>("/api/v1/auth/password-reset/request", input, {
    skipAuthRefresh: true,
  });
}

export function confirmPasswordReset(
  input: PasswordResetConfirmInput,
): Promise<{ message: string }> {
  return apiClient.post<{ message: string }>("/api/v1/auth/password-reset/confirm", input, {
    skipAuthRefresh: true,
  });
}
