import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { apiClient } from "./api-client";
import { addressKeys } from "./query-keys";
import { PIN_CODE_PATTERN } from "./serviceability";

export const AddressSchema = z.object({
  id: z.string(),
  label: z.string(),
  recipientName: z.string(),
  recipientPhone: z.string(),
  line1: z.string(),
  line2: z.string().nullable(),
  landmark: z.string().nullable(),
  pincode: z.string(),
  isDefault: z.boolean(),
});

export type AddressDto = z.infer<typeof AddressSchema>;

export const AddressFormSchema = z.object({
  label: z.string().trim().min(2, "Label must be at least 2 characters").max(40),
  recipientName: z.string().trim().min(2, "Recipient name is required").max(120),
  recipientPhone: z
    .string()
    .trim()
    .regex(/^[6-9][0-9]{9}$/, "Enter a valid 10-digit Indian mobile number"),
  line1: z.string().trim().min(4, "Address line 1 is required").max(200),
  line2: z.string().trim().max(200).optional(),
  landmark: z.string().trim().max(120).optional(),
  pincode: z.string().trim().regex(PIN_CODE_PATTERN, "Enter a valid 6-digit Indian PIN code"),
  isDefault: z.boolean().optional(),
});

export type AddressFormInput = z.infer<typeof AddressFormSchema>;

export function listAddresses(signal?: AbortSignal): Promise<AddressDto[]> {
  return apiClient.get<AddressDto[]>("/api/v1/addresses", {
    schema: z.array(AddressSchema),
    ...(signal ? { signal } : {}),
  });
}

export function createAddress(input: AddressFormInput): Promise<AddressDto> {
  return apiClient.post<AddressDto>("/api/v1/addresses", input, {
    schema: AddressSchema,
  });
}

export function updateAddress(id: string, input: Partial<AddressFormInput>): Promise<AddressDto> {
  return apiClient.patch<AddressDto>(`/api/v1/addresses/${encodeURIComponent(id)}`, input, {
    schema: AddressSchema,
  });
}

export function deleteAddress(id: string): Promise<{ deleted: boolean; id: string }> {
  return apiClient.delete<{ deleted: boolean; id: string }>(
    `/api/v1/addresses/${encodeURIComponent(id)}`,
  );
}

export function setDefaultAddress(id: string): Promise<AddressDto> {
  return updateAddress(id, { isDefault: true });
}

export function useAddressesQuery() {
  return useQuery({
    queryKey: addressKeys.list(),
    queryFn: ({ signal }) => listAddresses(signal),
  });
}
