import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AdminOrderDetailApiError,
  fetchAdminOrderDetail,
  fetchOrderLedgerEntries,
  initiateSubOrderRefund,
} from "./order-detail-api";
import {
  computeLedgerBalance,
  isSubOrderRefundable,
  parseRupeesToPaiseExact,
  validateRefundInput,
} from "./order-detail-validation";

describe("order-detail-validation", () => {
  it("parses rupees to integer BigInt paise without float drift", () => {
    expect(parseRupeesToPaiseExact("199.99")).toBe(19999n);
    expect(parseRupeesToPaiseExact("0")).toBe(0n);
    expect(parseRupeesToPaiseExact("500.5")).toBe(50050n);
    expect(parseRupeesToPaiseExact("")).toBeNull();
    expect(parseRupeesToPaiseExact("-10.00")).toBeNull();
    expect(parseRupeesToPaiseExact("19.999")).toBeNull();
    expect(parseRupeesToPaiseExact("abc")).toBeNull();
  });

  it("validates full vs partial refund bounds and reason length", () => {
    expect(isSubOrderRefundable("CONFIRMED", 50000n)).toBe(true);
    expect(isSubOrderRefundable("REFUNDED", 50000n)).toBe(false);
    expect(isSubOrderRefundable("CANCELLED", 50000n)).toBe(false);
    expect(isSubOrderRefundable("DELIVERED", 0n)).toBe(false);

    const fullOk = validateRefundInput({
      mode: "FULL",
      partialAmountRupees: "",
      remainingRefundablePaise: 239900n,
      reason: "  Damaged in transit  ",
    });
    expect(fullOk.valid).toBe(true);
    expect(fullOk.amountPaise).toBe(239900n);
    expect(fullOk.trimmedReason).toBe("Damaged in transit");

    const tooShortReason = validateRefundInput({
      mode: "FULL",
      partialAmountRupees: "",
      remainingRefundablePaise: 239900n,
      reason: "bad",
    });
    expect(tooShortReason.valid).toBe(false);
    expect(tooShortReason.errors.reason).toBeDefined();

    const partialOver = validateRefundInput({
      mode: "PARTIAL",
      partialAmountRupees: "2400.00",
      remainingRefundablePaise: 239900n,
      reason: "Return approved",
    });
    expect(partialOver.valid).toBe(false);
    expect(partialOver.errors.amount).toBeDefined();

    const partialOk = validateRefundInput({
      mode: "PARTIAL",
      partialAmountRupees: "199.99",
      remainingRefundablePaise: 239900n,
      reason: "Item out of stock",
    });
    expect(partialOk.valid).toBe(true);
    expect(partialOk.amountPaise).toBe(19999n);
  });

  it("computes BigInt double-entry ledger balance (balanced vs imbalanced)", () => {
    const balanced = computeLedgerBalance([
      { direction: "DEBIT", amountPaise: "479800" },
      { direction: "CREDIT", amountPaise: "47980" },
      { direction: "CREDIT", amountPaise: "431820" },
    ]);
    expect(balanced.balanced).toBe(true);
    expect(balanced.totalDebitsPaise).toBe(479800n);
    expect(balanced.totalCreditsPaise).toBe(479800n);
    expect(balanced.differencePaise).toBe(0n);

    const imbalanced = computeLedgerBalance([
      { direction: "DEBIT", amountPaise: "500000" },
      { direction: "CREDIT", amountPaise: "499900" },
    ]);
    expect(imbalanced.balanced).toBe(false);
    expect(imbalanced.differencePaise).toBe(100n);
  });
});

describe("order-detail-api", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("hydrates order detail from paginated list on 404 fallback across multiple pages", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: [{ id: "ord-other", orderNumber: "PS-1", cityName: "Jaipur", subOrders: [] }],
          meta: { page: 1, limit: 50, total: 60, totalPages: 2 },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: [
            {
              id: "ord-target",
              orderNumber: "PS-JPR-2",
              userId: "u-1",
              cityId: "c-1",
              cityName: "Jaipur",
              status: "CONFIRMED",
              subtotalPaise: "100000",
              deliveryFeePaise: "0",
              discountPaise: "0",
              totalPaise: "100000",
              createdAt: "2026-12-27T10:00:00.000Z",
              subOrders: [],
            },
          ],
          meta: { page: 2, limit: 50, total: 60, totalPages: 2 },
        }),
      });

    const detail = await fetchAdminOrderDetail(
      "ord-target",
      fetchMock as unknown as typeof fetch,
      "http://localhost:4000/api/v1",
    );
    expect(detail.orderNumber).toBe("PS-JPR-2");
    expect(detail.hydratedFromList).toBe(true);
  });

  it("returns endpointUnavailable when GET /admin/orders/:id/ledger returns 404", async () => {
    const fetch404 = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    const res = await fetchOrderLedgerEntries(
      "ord-1",
      fetch404 as unknown as typeof fetch,
      "http://localhost:4000/api/v1",
    );
    expect(res).toEqual({ entries: [], endpointUnavailable: true });
  });

  it("posts refund with stable Idempotency-Key across retries and handles 400/401/403/409/502", async () => {
    const key = "idem-stable-refund-001";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError("Unexpected token '<'");
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          success: true,
          data: {
            subOrderId: "sub-1",
            refundAmountPaise: "19999",
            gatewayRefundId: "rfnd_test_123",
            status: "REFUNDED",
            paymentStatus: "PARTIALLY_REFUNDED",
            stockRestored: true,
          },
        }),
      });

    await expect(
      initiateSubOrderRefund(
        "sub-1",
        { reason: "Damaged in transit", amountPaise: 19999, restoreStock: true },
        key,
        fetchMock as unknown as typeof fetch,
        "http://localhost:4000/api/v1",
      ),
    ).rejects.toMatchObject({ status: 502 });

    const okRes = await initiateSubOrderRefund(
      "sub-1",
      { reason: "Damaged in transit", amountPaise: 19999, restoreStock: true },
      key,
      fetchMock as unknown as typeof fetch,
      "http://localhost:4000/api/v1",
    );
    expect(okRes.gatewayRefundId).toBe("rfnd_test_123");
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "http://localhost:4000/api/v1/admin/sub-orders/sub-1/refund",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        headers: expect.objectContaining({ "Idempotency-Key": key }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "http://localhost:4000/api/v1/admin/sub-orders/sub-1/refund",
      expect.objectContaining({
        headers: expect.objectContaining({ "Idempotency-Key": key }),
      }),
    );

    for (const status of [400, 401, 403, 409]) {
      const errFetch = vi.fn().mockResolvedValue({
        ok: false,
        status,
        json: async () => ({ error: { message: `Status ${status}` } }),
      });
      await expect(
        initiateSubOrderRefund(
          "sub-1",
          { reason: "Return approved" },
          "idem-err",
          errFetch as unknown as typeof fetch,
          "http://localhost:4000/api/v1",
        ),
      ).rejects.toBeInstanceOf(AdminOrderDetailApiError);
    }
  });
});
