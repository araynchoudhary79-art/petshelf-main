# PetShelf Jaipur Launch — Closed Beta QA & Mobile Audit Checklist

## 1. Live Production Catalog, PIN & Pricing Audit

- [ ] Verify `/`, `/search`, `/species/[species]`, `/category/[slug]`, `/products/[slug]`, `/cart`, and `/checkout` format all prices, MRP, discounts, shipping, and GST via `formatPaise` (no raw paise integers visible).
- [ ] Confirm Jaipur launch PINs (`302001`, `302015`, `302017`, `302020`, `302021`) resolve as serviceable and persist across reload via `localStorage` + `petshelf_location` cookie.
- [ ] Confirm non-Jaipur PINs (e.g., `110001`, `400001`) display the friendly launch-phase warning without overwriting a saved Jaipur PIN.
- [ ] Confirm out-of-stock variant pills display `aria-disabled="true"` and disable `Add to Cart`.
- [ ] Confirm mobile sticky bottom CTA bars on `/cart` and `/checkout` sit cleanly above `MobileBottomNav` (`bottom-16`) with zero overlap at `375px`.

## 2. Mobile Core Web Vitals Targets (4G Real Device)

- [ ] **LCP:** `< 2.5s` on `/` and `/products/[slug]` (`next/image` with `priority` on primary PDP image).
- [ ] **CLS:** `< 0.1` across catalog grid, PDP gallery, and checkout summary.
- [ ] **INP:** `< 200ms` for variant switches, quantity steppers, PIN modal, and filter drawer.

## 3. Beta Buyer UX Feedback Capture

- [ ] **PDP:** Image gallery thumbnail switching, variant pill clarity, Jaipur delivery badge, Add to Cart feedback, return policy accordion, and verified reviews.
- [ ] **Checkout:** Address selection clarity, `JAIPUR10` coupon apply/remove, Razorpay Checkout modal, `modal.ondismiss` retry recovery, and `409` stock conflict handling.

## 4. Rapid Hotfix Verification Loop (Before Week 14 Public Launch)

- [ ] Reproduce & isolate reported issue with a focused Vitest or Playwright case.
- [ ] Apply minimal fix without breaking shared `components/ui/` primitives.
- [ ] Re-run `pnpm --filter @petshelf/web lint`, `typecheck`, `test:unit`, and `build` before deploy.
