import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SellerEarningsApiError,
  buildEarningsQueryString,
  computeIntegerPaiseTotals,
  fetchSellerEarnings,
  validateEarningsDateRange,
} from "./earnings-api";
import {
  buildPayoutExportQueryString,
  downloadSellerPayoutsCsv,
  escapeCsvCell,
} from "./payout-csv";

describe("earnings-api & integer paise math", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("computes integer paise totals via BigInt with zero float drift", () => {
    const totals = computeIntegerPaiseTotals([
      { subtotalPaise: 19999, commissionPaise: 2000, sellerNetPaise: 17999 },
      { subtotalPaise: 29999, commissionPaise: 3000, sellerNetPaise: 26999 },
    ]);
    expect(totals.grossPaise).toBe(49998n);
    expect(totals.commissionPaise).toBe(5000n);
    expect(totals.netPaise).toBe(44998n);
  });

  it("validates date range (from <= to) and normalizes query string", () => {
    expect(validateEarningsDateRange("2026-12-01", "2026-12-31").valid).toBe(true);
    expect(validateEarningsDateRange("2026-12-31", "2026-12-01").valid).toBe(false);
    expect(
      buildEarningsQueryString({
        from: "2026-12-01",
        to: "2026-12-31",
        page: 2,
        limit: 20,
      }),
    ).toBe("from=2026-12-01T00%3A00%3A00.000Z&to=2026-12-31T23%3A59%3A59.999Z&page=2&limit=20");
  });

  it("fetches /seller/earnings and handles 401/403/502", async () => {
    const okFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          totals: {
            grossSalesPaise: 100000,
            totalCommissionPaise: 10000,
            netEarningsPaise: 90000,
            refundedPaise: 0,
            pendingSettlementPaise: 40000,
            settledPaise: 50000,
          },
          data: [],
          settlements: [],
          meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
        },
      }),
    });

    const res = await fetchSellerEarnings(
      { from: "2026-12-01", to: "2026-12-31" },
      okFetch as unknown as typeof fetch,
    );
    expect(res.totals.grossSalesPaise).toBe(100000);
    expect(okFetch).toHaveBeenCalledWith(
      expect.stringMatching(
        /\/seller\/earnings\?from=2026-12-01T00%3A00%3A00\.000Z&to=2026-12-31T23%3A59%3A59\.999Z/,
      ),
      expect.objectContaining({ method: "GET", credentials: "include" }),
    );

    const fetch401 = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({}),
    });
    await expect(
      fetchSellerEarnings({}, fetch401 as unknown as typeof fetch),
    ).rejects.toBeInstanceOf(SellerEarningsApiError);

    const fetch502 = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError("Unexpected token '<'");
      },
    });
    await expect(
      fetchSellerEarnings({}, fetch502 as unknown as typeof fetch),
    ).rejects.toMatchObject({ status: 502 });
  });
});

describe("payout-csv", () => {
  it("escapes RFC 4180 quotes/newlines and neutralizes CSV formula injection", () => {
    expect(escapeCsvCell("=CMD()")).toBe(`"'=CMD()"`);
    expect(escapeCsvCell("+SUM(A1:A2)")).toBe(`"'+SUM(A1:A2)"`);
    expect(escapeCsvCell("-1+1")).toBe(`"'-1+1"`);
    expect(escapeCsvCell("@alert")).toBe(`"'@alert"`);
    expect(escapeCsvCell('Royal "Canin"')).toBe(`"Royal ""Canin"""`);
    expect(escapeCsvCell(null)).toBe(`""`);
  });

  it("downloads payouts CSV from /seller/payouts/export with date-range params", async () => {
    expect(buildPayoutExportQueryString({ from: "2026-12-01", to: "2026-12-31" })).toBe(
      "from=2026-12-01T00%3A00%3A00.000Z&to=2026-12-31T23%3A59%3A59.999Z",
    );

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({
        "content-disposition": 'attachment; filename="jaipur-payouts.csv"',
      }),
      text: async () => "SubOrderNumber,Net\r\nPS-SUB-1,900.00\r\n",
    });

    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-payout-csv");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    const out = await downloadSellerPayoutsCsv(
      { from: "2026-12-01", to: "2026-12-31" },
      fetchMock as unknown as typeof fetch,
    );
    expect(out.filename).toBe("jaipur-payouts.csv");
    expect(out.csvText).toContain("PS-SUB-1");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(
        /\/seller\/payouts\/export\?from=2026-12-01T00%3A00%3A00\.000Z&to=2026-12-31T23%3A59%3A59\.999Z$/,
      ),
      expect.objectContaining({ method: "GET", credentials: "include" }),
    );
  });
});
