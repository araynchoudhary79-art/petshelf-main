# PetShelf Jaipur Launch — Live Launch Runbook

## 1. Production Smoke Checks (`https://petshelf.in`)

- [ ] `GET /` returns `200` with TLS 1.3 and `Strict-Transport-Security` header.
- [ ] `GET /robots.txt` returns `200` and references `https://petshelf.in/sitemap.xml`.
- [ ] `GET /sitemap.xml` returns `200` with core storefront, species, and compliance URLs.
- [ ] `GET /manifest.webmanifest` and `GET /icon.svg` return `200`.
- [ ] Security headers present: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`.
- [ ] Compliance routes return `200`: `/terms`, `/privacy`, `/refund-policy`, `/grievance-officer`.

## 2. Live ₹10 Razorpay Payment & Full Refund Test (Coordinate with Shahab)

- [ ] Ensure a ₹10 internal test SKU is published and serviceable for Jaipur PIN `302001`.
- [ ] Sign in as a test customer on `https://petshelf.in`, add the ₹10 SKU to cart, and proceed to `/checkout`.
- [ ] Complete payment via live UPI/Card in Razorpay Checkout.
- [ ] Record the **Order ID**, **Sub-Order ID**, and **Razorpay Payment ID**.
- [ ] Verify with Shahab:
  - [ ] Razorpay webhook received and order transitioned to `CONFIRMED`.
  - [ ] `Order → SubOrder` split created accurately.
  - [ ] Double-entry ledger posted the expected ₹10 credit/debit entries.
- [ ] Trigger a **full ₹10 refund** via Admin / Razorpay Dashboard.
- [ ] Verify refund confirmation in Razorpay and corresponding ledger reversal entry.
- [ ] Archive/unpublish the ₹10 internal test SKU after sign-off.
