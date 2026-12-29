import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { apiClient } from "./api-client";
import { serviceabilityKeys } from "./query-keys";

export const PIN_CODE_PATTERN = /^[1-9][0-9]{5}$/;

export const ServiceabilityResponseSchema = z.object({
  pincode: z.string(),
  serviceable: z.boolean(),
  cityId: z.string().nullable(),
  cityName: z.string().nullable(),
  state: z.string().nullable(),
  areaName: z.string().nullable(),
  codEnabled: z.boolean(),
});

export type ServiceabilityResponse = z.infer<typeof ServiceabilityResponseSchema>;

export function checkServiceability(
  pincode: string,
  signal?: AbortSignal,
): Promise<ServiceabilityResponse> {
  return apiClient.get<ServiceabilityResponse>("/api/v1/serviceability/check", {
    params: { pincode },
    schema: ServiceabilityResponseSchema,
    skipAuthRefresh: true,
    ...(signal ? { signal } : {}),
  });
}

export function useServiceabilityQuery(pincode: string | null) {
  const normalized = pincode?.trim() ?? "";
  const isValid = PIN_CODE_PATTERN.test(normalized);

  return useQuery({
    queryKey: serviceabilityKeys.check(normalized),
    queryFn: ({ signal }) => checkServiceability(normalized, signal),
    enabled: isValid,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
}
