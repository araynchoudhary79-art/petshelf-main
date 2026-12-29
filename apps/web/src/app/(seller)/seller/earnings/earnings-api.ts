import { resolveApiBaseUrl, safeReadJson } from "../../../../lib/api-client";

export interface SellerEarningsTotals {
  grossSalesPaise: number;
  totalCommissionPaise: number;
  netEarningsPaise: number;
  refundedPaise: number;
  pendingSettlementPaise: number;
  settledPaise: number;
}

export interface SellerEarningsOrderRow {
  subOrderId: string;
  subOrderNumber: string;
  status: string;
  subtotalPaise: number;
  commissionPaise: number;
  sellerNetPaise: number;
  createdAt: string;
  deliveredAt: string | null;
}

export interface SellerSettlementItem {
  id: string;
  grossPaise: number;
  commissionPaise: number;
  netPayablePaise: number;
  status: string;
  periodStart: string;
  periodEnd: string;
}

export interface SellerEarningsMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface SellerEarningsResponse {
  totals: SellerEarningsTotals;
  data: SellerEarningsOrderRow[];
  settlements: SellerSettlementItem[];
  meta: SellerEarningsMeta;
}

export class SellerEarningsApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = "SELLER_EARNINGS_ERROR") {
    super(message);
    this.name = "SellerEarningsApiError";
    this.status = status;
    this.code = code;
  }
}

const API_BASE = resolveApiBaseUrl();

export function validateEarningsDateRange(
  from: string,
  to: string,
): { valid: boolean; error?: string | undefined } {
  const f = from.trim();
  const t = to.trim();
  if (f && t && f > t) {
    return {
      valid: false,
      error: "'From' date cannot be later than 'To' date.",
    };
  }
  return { valid: true };
}

export function computeIntegerPaiseTotals(
  rows: ReadonlyArray<{
    subtotalPaise: number | bigint;
    commissionPaise: number | bigint;
    sellerNetPaise: number | bigint;
  }>,
): {
  grossPaise: bigint;
  commissionPaise: bigint;
  netPaise: bigint;
} {
  let grossPaise = 0n;
  let commissionPaise = 0n;
  let netPaise = 0n;

  for (const row of rows) {
    grossPaise += BigInt(Math.trunc(Number(row.subtotalPaise)));
    commissionPaise += BigInt(Math.trunc(Number(row.commissionPaise)));
    netPaise += BigInt(Math.trunc(Number(row.sellerNetPaise)));
  }

  return { grossPaise, commissionPaise, netPaise };
}

function toIsoDateParam(value: string | undefined, edge: "start" | "end"): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return edge === "start" ? `${trimmed}T00:00:00.000Z` : `${trimmed}T23:59:59.999Z`;
  }
  return trimmed;
}

export function buildEarningsQueryString(params: {
  from?: string | undefined;
  to?: string | undefined;
  page?: number | undefined;
  limit?: number | undefined;
}): string {
  const query = new URLSearchParams();
  const from = toIsoDateParam(params.from, "start");
  const to = toIsoDateParam(params.to, "end");
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  query.set("page", String(Math.max(1, params.page ?? 1)));
  query.set("limit", String(Math.min(50, Math.max(1, params.limit ?? 20))));
  return query.toString();
}

export async function fetchSellerEarnings(
  params: {
    from?: string | undefined;
    to?: string | undefined;
    page?: number | undefined;
    limit?: number | undefined;
  },
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<SellerEarningsResponse> {
  const qs = buildEarningsQueryString(params);
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/seller/earnings?${qs}`, {
    method: "GET",
    credentials: "include",
  });

  const body = await safeReadJson(res);
  if (!res.ok) {
    const errObj =
      body && typeof body === "object"
        ? (body as { error?: { code?: string; message?: string }; message?: string })
        : null;
    if (res.status === 401) {
      throw new SellerEarningsApiError(
        "Your seller session has expired. Please sign in again.",
        401,
        errObj?.error?.code ?? "UNAUTHORIZED",
      );
    }
    if (res.status === 403) {
      throw new SellerEarningsApiError(
        "You do not have permission to view seller earnings.",
        403,
        errObj?.error?.code ?? "FORBIDDEN",
      );
    }
    const msg =
      errObj?.error?.message ??
      errObj?.message ??
      `Failed to load seller earnings (HTTP ${res.status}).`;
    throw new SellerEarningsApiError(msg, res.status, errObj?.error?.code ?? `HTTP_${res.status}`);
  }

  if (
    body &&
    typeof body === "object" &&
    "data" in body &&
    !Array.isArray((body as { data?: unknown }).data) &&
    (body as { data?: { totals?: unknown } }).data?.totals
  ) {
    return (body as { data: SellerEarningsResponse }).data;
  }

  return body as SellerEarningsResponse;
}
