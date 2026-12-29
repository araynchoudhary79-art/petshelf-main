# PetShelf Responsive Layout Specification

**Scope:** Week 1 frontend foundation in `apps/web`. Documents the actual current implementation first, followed by proposed responsive behavior for future feature weeks.

---

## 1. Design Tokens & Tailwind Breakpoints (Implemented)

Source: `apps/web/tailwind.config.ts` and `apps/web/src/app/globals.css`.

### Breakpoints (Tailwind v3 Defaults)

| Token   | Min Width | Primary Target                                           |
| ------- | --------- | -------------------------------------------------------- |
| Default | `0px`     | Small mobile (`320px–639px`)                             |
| `sm`    | `640px`   | Large mobile / small tablet                              |
| `md`    | `768px`   | Tablet                                                   |
| `lg`    | `1024px`  | Desktop / laptop (sidebar switches from top bar to rail) |
| `xl`    | `1280px`  | Wide desktop                                             |
| `2xl`   | `1536px`  | Ultra-wide desktop                                       |

### Color & Surface Tokens (WCAG AA Checked)

- **Canvas:** `--bg-canvas: #f8fafc` (`slate-50`)
- **Surface:** `--bg-surface: #ffffff` (`white`)
- **Primary text:** `--text-primary: #0f172a` (`slate-900`)
- **Secondary text:** `--text-secondary: #475569` (`slate-600`)
- **Subtle border:** `--border-subtle: #e2e8f0` (`slate-200`)
- **Brand primary:** `brand-700` (`#0f766e`) with white text (`hover: brand-800` / `#115e59`, `active: brand-900` / `#134e4a`)
- **Accent:** `accent-700` (`#b45309`) / `accent-800` (`#92400e`)
- **Semantic states:** `green-50`/`green-900` (success), `amber-50`/`amber-900` (warning), `red-50`/`red-900` or `red-700` (danger/error), `sky-50`/`sky-900` (info)
- **Shadows:** `shadow-card`, `shadow-modal`
- **Motion:** `animate-fade-in` (150ms ease-out), `animate-slide-up` (180ms ease-out)

---

## 2. Actual Existing Implementation

### Root Layout (`apps/web/src/app/layout.tsx`)

- Uses `<a href="#main-content" className="skip-link">Skip to main content</a>` (`sr-only`, revealed on keyboard focus).
- Wraps children in `<Providers>` (`QueryClientProvider` + `ToastProvider` + opt-in MSW browser worker).
- Uses system sans font stack (no external Google Font fetch required).

### Storefront Shell (`apps/web/src/app/(storefront)/layout.tsx` & `page.tsx`)

- **Header:** Sticky (`sticky top-0 z-30`), height `h-16`, centered container `max-w-7xl px-4 sm:px-6 lg:px-8`. Brand mark on left; nav links (`Storefront`, `Seller Portal`, `Admin`) + cart icon placeholder on right.
- **Nav responsiveness:** `Seller Portal` and `Admin` text labels hide below `sm` (`hidden sm:inline`), showing icons only on narrow screens.
- **Main content:** `max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8` with `id="main-content"`.
- **Page grid:** Hero section (`p-6 sm:p-8 lg:p-10`), UI primitives preview grid (`grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5`).
- **Footer:** Stacked column on mobile, horizontal row at `sm+` (`flex-col sm:flex-row sm:items-center`).

### Seller Shell (`apps/web/src/app/(seller)/layout.tsx` & `seller/page.tsx`)

- **Layout:** Vertical stack on mobile/tablet (`flex-col`), horizontal split at `lg+` (`lg:flex-row`).
- **Navigation:** Top horizontal scrollable bar on `< lg` (`flex gap-1 overflow-x-auto p-3`), fixed `lg:w-64` left sidebar at `lg+` (`lg:flex-col`, `lg:border-r`).
- **Main content:** `p-4 sm:p-6 lg:p-8`, inner container `max-w-6xl`, overview cards `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4`.

### Admin Shell (`apps/web/src/app/(admin)/layout.tsx` & `admin/page.tsx`)

- **Layout:** Matches seller shell structure with dark slate sidebar (`bg-slate-900 text-slate-100`).
- **Navigation:** Horizontal scrollable strip on `< lg`, fixed `lg:w-64` left rail at `lg+`.
- **Main content:** `p-4 sm:p-6 lg:p-8`, inner container `max-w-6xl`, overview cards `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4`.

### Reusable UI Primitives (`apps/web/src/components/ui/`)

- **`Button`:** Variants (`primary`, `secondary`, `outline`, `ghost`, `danger`), sizes (`sm: h-8`, `md: h-10`, `lg: h-12`, `icon: h-10 w-10`), `isLoading` spinner, `disabled`/`aria-disabled`/`aria-busy`.
- **`Input` & `Select`:** Full-width `h-10` controls, visible labels, `aria-invalid`, `aria-describedby` linking helper text or `role="alert"` error text, `disabled` styles.
- **`Badge`:** Variants (`neutral`, `brand`, `success`, `warning`, `danger`, `info`), sizes (`sm`, `md`).
- **`Card`:** Variants (`default`, `bordered`, `interactive`) with composable header/title/description/content/footer slots.
- **`Modal`:** Centered overlay (`p-4`), sizes (`sm: max-w-sm`, `md: max-w-lg`, `lg: max-w-2xl`), Escape key dismissal, backdrop click dismissal, Tab/Shift+Tab focus trap, body scroll lock, and previous-focus restoration on close.
- **`Toast`:** Bottom-right stack (`fixed bottom-4 right-4 z-50 max-w-sm px-4 sm:px-0`), `role="status"` / `aria-live="polite"` for info/success, `role="alert"` / `aria-live="assertive"` for error, manual dismiss button with descriptive `aria-label`.
- **`Skeleton`:** `animate-pulse bg-slate-200`, `aria-hidden="true"`, variants (`text`, `circular`, `rectangular`).

---

## 3. Proposed Responsive Behavior (Future Implementation)

The sections below are **not yet built** and are blocked on Week 2 scope and/or backend API contracts documented in `docs/api-contract-alignment.md`.

### Storefront

| Area                 | Status                                       | Mobile (`< 640px`)                                                                    | Tablet (`md: 768px`)                                                | Desktop (`lg: 1024px+`)                                                  |
| -------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Header & primary nav | **Partially implemented**                    | Compact brand + icon actions + drawer trigger                                         | Full brand + inline nav links                                       | Full brand, city selector, inline search, nav, cart badge                |
| Mobile navigation    | **Requires future implementation**           | Slide-over accessible drawer with focus trap and Escape close                         | Inline header links                                                 | Inline header links                                                      |
| Product grids        | **Proposed**                                 | 2-column grid (`grid-cols-2 gap-3`) or 1-column horizontal cards on `< 360px`         | 3-column grid (`md:grid-cols-3 gap-4`)                              | 4-column grid (`lg:grid-cols-4 gap-5`) with left filter sidebar (`w-64`) |
| Search interface     | **Proposed** (blocked on `/api/v1/search`)   | Full-width sticky bar under header; filter drawer button                              | Inline search bar with collapsible filter panel                     | Centered header search bar with instant suggestions dropdown             |
| Cart & checkout      | **Proposed**                                 | Single-column stack; sticky bottom summary CTA bar                                    | Two-column layout where space allows or stacked with sticky summary | 12-column split (`col-span-8` items/steps, `col-span-4` sticky summary)  |
| Footer               | **Partially implemented**                    | Single-column stacked sections with accordion links                                   | 2-column grid                                                       | 4-column link grid + legal bar                                           |
| Modal & Toast        | **Implemented** (sheet variant **proposed**) | Full-width bottom sheet option for action modals on `< 640px`; full-width toast stack | Centered dialog (`max-w-lg`); bottom-right toast stack              | Centered dialog (`max-w-lg`/`max-w-2xl`); bottom-right toast stack       |

### Seller Dashboard

| Area                        | Status                                      | Mobile / Tablet (`< lg`)                                                         | Desktop (`lg: 1024px+`)                                                    |
| --------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Sidebar & navigation        | **Implemented** (drawer **proposed**)       | Horizontal scrollable nav bar (future: collapsible drawer button)                | Fixed `lg:w-64` left sidebar rail                                          |
| Overview KPI cards          | **Partially implemented**                   | `grid-cols-1 sm:grid-cols-2 gap-4`                                               | `lg:grid-cols-3` or `lg:grid-cols-4 gap-5`                                 |
| Orders & payout tables      | **Proposed**                                | Card-list layout per row OR horizontal scroll container with sticky first column | Full data table inside `overflow-x-auto` wrapper with sortable headers     |
| Forms (product create/edit) | **Proposed**                                | Single-column stacked fields; sticky bottom save bar                             | Two-column form layout (`max-w-4xl`) with side-by-side media/pricing panel |
| Product management          | **Proposed** (blocked on `/api/v1/sellers`) | Search/filter trigger opening modal/drawer; compact card rows                    | Inline filter toolbar + table with bulk actions                            |

### Admin Dashboard

| Area                             | Status                                             | Mobile / Tablet (`< lg`)                                      | Desktop (`lg: 1024px+`)                                |
| -------------------------------- | -------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------ |
| Sidebar & navigation             | **Implemented** (drawer **proposed**)              | Dark horizontal scrollable strip (future: collapsible drawer) | Fixed dark `lg:w-64` sidebar rail                      |
| Overview cards                   | **Partially implemented**                          | `grid-cols-1 sm:grid-cols-2 gap-4`                            | `lg:grid-cols-3` or `lg:grid-cols-4 gap-5`             |
| Data tables (KYC, users, orders) | **Proposed** (blocked on `/api/v1/admin/overview`) | Horizontal scroll wrapper or summary cards with detail drawer | Full-width dense table with pagination & sticky header |
| Filters & batch actions          | **Proposed**                                       | Collapsed filter sheet/modal; contextual action bar           | Inline filter bar above table; bulk-select action bar  |

---

## 4. Accessibility Requirements

| Requirement                | Status                             | Implementation / Next Step                                                                                                                                                                                                                                     |
| -------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keyboard navigation        | **Implemented**                    | All nav links, buttons, inputs, selects, modal close, and toast dismiss are native interactive elements reachable via `Tab`/`Shift+Tab`.                                                                                                                       |
| Visible focus indicators   | **Implemented**                    | Global `*:focus-visible` outline (`outline-2 outline-offset-2 outline-brand-700`) and component-level `focus-visible:ring-2` styles.                                                                                                                           |
| WCAG AA color contrast     | **Implemented**                    | Primary text `slate-900` on `white`/`slate-50`, secondary text `slate-600`, brand buttons `brand-700` with white text, dark admin sidebar `slate-200`/`white` on `slate-900`, semantic badges `900` text on `50` tint.                                         |
| Touch target sizing        | **Partially implemented**          | Default `Button`, `Input`, and `Select` use `h-10` (40px); `lg` buttons use `h-12` (48px). Future mobile polish: ensure primary mobile actions and `sm` buttons/icon buttons meet `44x44px` minimum hit area on touch viewports.                               |
| Screen-reader support      | **Implemented**                    | Semantic `<header>`, `<nav aria-label="...">`, `<main id="main-content">`, `<footer>`, associated `<label htmlFor>`, `aria-invalid`/`aria-describedby`, `role="alert"` / `role="status"` live regions, and `aria-hidden="true"` on decorative icons/skeletons. |
| Reduced-motion preferences | **Requires future implementation** | Add `@media (prefers-reduced-motion: reduce)` / Tailwind `motion-reduce:` utilities in `globals.css` to disable `animate-pulse`, `animate-fade-in`, `animate-slide-up`, and smooth scrolling for users who prefer reduced motion.                              |
| Modal focus management     | **Implemented**                    | `Modal` locks body scroll, traps `Tab`/`Shift+Tab` inside the dialog, closes on `Escape`, and restores focus to the trigger element on close.                                                                                                                  |
| Skip-to-content navigation | **Implemented**                    | `.skip-link` in `apps/web/src/app/layout.tsx` jumps directly to `#main-content`.                                                                                                                                                                               |
