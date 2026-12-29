export const DEFAULT_KYC_PREVIEW_TTL_SECONDS = 60;

export function parseExpiresAtMs(
  expiresAtIso: string,
  expiresInSeconds?: number | undefined,
): number {
  const parsed = Date.parse(expiresAtIso);
  if (Number.isFinite(parsed)) {
    return parsed;
  }
  const ttl = expiresInSeconds ?? DEFAULT_KYC_PREVIEW_TTL_SECONDS;
  return Date.now() + ttl * 1000;
}

export function computeRemainingSeconds(expiresAtMs: number, nowMs: number = Date.now()): number {
  if (!Number.isFinite(expiresAtMs)) {
    return 0;
  }
  return Math.max(0, Math.ceil((expiresAtMs - nowMs) / 1000));
}

export function isPreviewExpired(expiresAtMs: number, nowMs: number = Date.now()): boolean {
  return computeRemainingSeconds(expiresAtMs, nowMs) === 0;
}
