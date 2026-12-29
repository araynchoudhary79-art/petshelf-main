import { resolveApiBaseUrl } from "../../../../lib/api-client";

const CSV_FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = CSV_FORMULA_PREFIX.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replaceAll('"', '""')}"`;
}

const API_BASE = resolveApiBaseUrl();

function toIsoDateParam(value: string | undefined, edge: "start" | "end"): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return edge === "start" ? `${trimmed}T00:00:00.000Z` : `${trimmed}T23:59:59.999Z`;
  }
  return trimmed;
}

export function buildPayoutExportQueryString(params: {
  from?: string | undefined;
  to?: string | undefined;
}): string {
  const query = new URLSearchParams();
  const from = toIsoDateParam(params.from, "start");
  const to = toIsoDateParam(params.to, "end");
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  return query.toString();
}

export async function downloadSellerPayoutsCsv(
  params: {
    from?: string | undefined;
    to?: string | undefined;
  },
  fetchFn: typeof fetch = fetch,
  apiBaseUrl: string = API_BASE,
): Promise<{ filename: string; csvText: string }> {
  const qs = buildPayoutExportQueryString(params);
  const suffix = qs ? `?${qs}` : "";
  const res = await fetchFn(`${resolveApiBaseUrl(apiBaseUrl)}/seller/payouts/export${suffix}`, {
    method: "GET",
    credentials: "include",
  });

  if (res.status === 401) {
    throw new Error("Your seller session has expired. Please sign in again (HTTP 401).");
  }
  if (res.status === 403) {
    throw new Error("You do not have permission to export seller payouts (HTTP 403).");
  }
  if (!res.ok) {
    throw new Error(`Failed to export payouts CSV (HTTP ${res.status}).`);
  }

  const csvText = await res.text();
  const disposition = res.headers?.get("content-disposition") ?? "";
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = match?.[1] ?? "petshelf-payouts.csv";

  if (typeof window !== "undefined" && typeof document !== "undefined") {
    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return { filename, csvText };
}
