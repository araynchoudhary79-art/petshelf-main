# Week 9 Integration Milestone — Commerce & Razorpay Webhook Checklist

## 1. End-to-End Staging Demo Flow

1. **Seller Order Inbox (`/seller/orders`):** Sign in as an approved Jaipur `SELLER`, filter by `CONFIRMED`, open SubOrder details, and verify integer-paise totals formatted via `formatPaise`.
2. **Pack & Ship Modal:** Advance a `CONFIRMED` SubOrder to `PACKED` and then `SHIPPED` with courier (`Delhivery` / `Jaipur Local Runner`) and AWB tracking number. Confirm double-submit protection disables the submit button while in flight.
3. **Admin Global Orders (`/admin/orders`):** Sign in as `ADMIN`, search by parent Order # or SubOrder #, filter by Prisma `OrderStatus` (`CONFIRMED`, `PARTIALLY_FULFILLED`, `COMPLETED`, `CANCELLED`, `EXPIRED`) and Jaipur city badge.
4. **Admin Order Detail, Ledger & Refund (`/admin/orders/[id]`):** Click into an order, verify the **Orders** sidebar item stays highlighted, inspect Vendor SubOrders and Double-Entry Ledger Balance badge (`totalDebitsPaise === totalCreditsPaise`), and initiate a Test Mode partial/full refund with stable `Idempotency-Key`.
5. **Seller Earnings & Payout CSV (`/seller/earnings`):** Apply an ISO-8601 date range (`from <= to`), verify KPI cards (`Gross Sales`, `Platform Commission`, `Pending Settlement`, `Net Settled Payouts`), and download the authoritative RFC 4180 CSV from `GET /api/v1/seller/payouts/export`.
6. **Razorpay HMAC Webhook Replay Test:** Run `./docker/VERIFY_WEEK9_COMMERCE.sh` with `RAZORPAY_WEBHOOK_SECRET` set; confirm missing/tampered signatures return `401`, and valid HMAC + replay return `200`.

## 2. Contract Audit Sign-Off

- [x] Fixed `earnings-api.ts` and `payout-csv.ts` to serialize `YYYY-MM-DD` date inputs to ISO-8601 `.datetime()` strings (`T00:00:00.000Z` / `T23:59:59.999Z`) matching `SellerEarningsQuerySchema` & `SellerExportQuerySchema`.
- [x] Verified `POST /api/v1/admin/sub-orders/:id/refund` sends numeric `amountPaise` (no raw `BigInt` JSON error), `reason` (min 5 chars), `restoreStock`, and `Idempotency-Key`.
- [x] Verified `seller-shell.tsx` and `admin-shell.tsx` active-state matching (including `/admin/orders` remaining active on `/admin/orders/[id]`).
- [x] `docker/VERIFY_WEEK9_COMMERCE.sh` validated with `bash -n` and executable (`chmod +x`).
