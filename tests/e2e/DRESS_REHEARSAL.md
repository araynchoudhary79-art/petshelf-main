# PetShelf Jaipur Launch — Staging Dress Rehearsal Checklist

Run this end-to-end checklist on `https://staging.petshelf.in` (desktop Chrome + mobile Safari / `mobile-webkit`) before production sign-off.

## 1. Storefront Discovery & Jaipur PIN Serviceability

- [ ] Load `/` — verify hero banner, species quick-browse tiles, and shelves render with zero console errors or horizontal overflow at `375px`.
- [ ] Open the header location badge → test an invalid PIN (`123`) → verify inline error.
- [ ] Check serviceable Jaipur PIN `302001` → verify header updates to `Jaipur — 302001`.
- [ ] Reload the page → verify `Jaipur — 302001` persists via `localStorage` and `petshelf_location` cookie.

## 2. Search, Faceted Filtering & PDP

- [ ] Type a keyword in the header search bar → verify debounced suggestions appear and `Enter` navigates to `/search?q=...`.
- [ ] Open `/species/dog` → apply a Brand or In-Stock filter → verify URL query params sync and persist across reload.
- [ ] On mobile (`375px`), verify the `Filters` button displays the active-filter count badge and scrolls cleanly.
- [ ] Open `/products/[slug]` → switch variant pills (`Standard Pack` → `Value Pack`) → confirm dynamic price/SKU updates.
- [ ] Select an out-of-stock variant → verify `aria-disabled="true"` and disabled `Add to Cart` button.

## 3. Auth, Cart, Coupon & Razorpay Checkout (Test Mode)

- [ ] Register / sign in via `/login` and confirm silent session bootstrap across reloads.
- [ ] Add items from 2 Jaipur sellers → open `/cart` → verify seller grouping, quantity stepper updates, and stock warnings.
- [ ] Apply coupon `JAIPUR10` → verify discount badge and updated Grand Total.
- [ ] Proceed to `/checkout` → confirm saved serviceable Jaipur address is selected (and unserviceable PINs block `Place Order`).
- [ ] Trigger `Place Order` → verify `Idempotency-Key` header is sent → test both `modal.ondismiss` retry recovery and Razorpay Test Mode success redirect to `/orders/[id]/confirmation`.

## 4. Post-Purchase, Reviews, Returns & Compliance

- [ ] Open `/account/orders` → open `/account/orders/[id]` → verify `CONFIRMED → PACKED → SHIPPED → DELIVERED` timeline and courier/AWB details.
- [ ] Cancel a cancellable sub-order via confirmation modal and confirm status updates.
- [ ] On a `DELIVERED` sub-order, submit a verified review via `WriteReviewModal` and confirm it appears on the PDP.
- [ ] Open `Request Return` → validate file MIME/size checks and submit a return request.
- [ ] Verify `/terms`, `/privacy`, `/refund-policy`, `/grievance-officer`, `/manifest.webmanifest`, and `/icon.svg` all return `200`.
