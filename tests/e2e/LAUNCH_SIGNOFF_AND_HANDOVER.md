# PetShelf Storefront v1.0.0 — Launch Sign-Off & Handover

**Target Launch:** Jaipur, Rajasthan, India  
**Baseline Verified:** `lint` (0 warnings), `typecheck` (0 errors), `test:unit` (**39/39 files, 171/171 tests**), `next build` (**37 static + dynamic routes**)

---

## 1. Production Readiness Sign-Off Table

| Area                            | Status                            | Notes / Verification                                                                                                                                               |
| ------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Mobile Core Web Vitals**      | Ready for live check              | Targets: `LCP < 2.5s`, `CLS < 0.1`, `INP < 200ms`; `next/image` with `priority` on primary PDP image; `viewportFit: "cover"`                                       |
| **SEO & Metadata**              | Verified                          | `robots.ts` (`/robots.txt`), `sitemap.ts` (`/sitemap.xml`), OpenGraph `generateMetadata` on PDP, species, category, and search routes                              |
| **PWA & App Boundaries**        | Verified                          | `manifest.ts` (`/manifest.webmanifest`), `icon.svg`, custom `not-found.tsx`, `error.tsx` (digest only, no stack leaks), `global-error.tsx`                         |
| **Security Headers**            | Verified                          | `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`                  |
| **Checkout & Razorpay**         | Verified (mocked) / Runbook ready | `Idempotency-Key` header, double-click guard, `409` stock banner, `modal.ondismiss` retry recovery, `LIVE_LAUNCH_RUNBOOK.md` for live ₹10 test & refund            |
| **India E-Commerce Compliance** | Verified                          | `/terms`, `/privacy`, `/refund-policy`, `/grievance-officer` linked verbatim from `StorefrontFooter`                                                               |
| **Accessibility (WCAG AA)**     | Verified                          | Skip-to-content link (`#main-content`), semantic landmarks, keyboard/focus-trap `Modal`, `aria-live="polite"`, `aria-current="page"`, `aria-disabled` OOS variants |
| **Cross-Browser E2E Suites**    | Ready to run                      | `phase1`–`phase4` specs covering all 6 critical journeys across `chromium` + `mobile-webkit` (`playwright.config.ts`)                                              |

---

## 2. Launch-Day Monitoring Metrics

- **Conversion Funnel:** Home (`/`) → Search / Species / PDP → Add to Cart → `/cart` → `/checkout` → `/orders/[id]/confirmation`
- **Error Boundaries & API Failures:** Monitor `error.tsx` digest IDs, `409 INSUFFICIENT_STOCK` rate, and `401` refresh failures
- **Payments:** Track Razorpay modal open → dismiss → retry → verified success rate
- **Mobile Checkout Completion:** Compare `375px` mobile WebKit / Android Chrome completion vs. desktop

---

## 3. Phase 2 Frontend Backlog

1. **Pet Profiles ("Shop for My Pet"):** Save pet species, breed size, age/life stage, and auto-filter catalog shelves.
2. **Guest Cart Merge:** Persist anonymous cart in `localStorage` and merge into `/api/v1/cart` upon login/register.
3. **Install `@playwright/test` in CI:** Add `chromium` + `webkit` browser execution to `.github/workflows/ci.yml`.
4. **Live Catalog ISR / Revalidation:** Connect `sitemap.ts` and Home shelves to live backend endpoints with tagged cache revalidation.
5. **Subscription / Auto-Reorder:** Recurring delivery reminders for consumable pet food and cat litter in Jaipur.
