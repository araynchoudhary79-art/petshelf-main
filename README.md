# PetShelf

PetShelf is a modular monorepo for the PetShelf marketplace platform, built with **pnpm workspaces** and **Turborepo**.

## Repository Structure

```text
petshelf/
├── apps/
│   ├── api/                 # NestJS modular monolith shell (Node 22 LTS + TypeScript)
│   └── web/                 # Next.js 15 App Router shell (TypeScript + Tailwind CSS)
├── packages/
│   └── shared-types/        # Shared Zod schemas, DTOs, enums, and utilities
├── tests/e2e/               # Playwright E2E placeholder
├── docker/                  # Dockerfiles / container configs placeholder
└── .github/workflows/       # CI/CD workflows placeholder
```

## Team Tracks

- **Backend / API (`apps/api`)**: NestJS modular monolith (`auth`, `cart`, `orders`, `payments`, `ledger`, `cities`, `catalog`, `search`, `sellers`, `reviews`, `admin`, `notifications`, `media`). Prisma migrations are owned by Shahab.
- **Frontend / Web (`apps/web`)**: Next.js 15 App Router with `(storefront)`, `(seller)`, and `(admin)` route groups.
- **Shared Contracts (`packages/shared-types`)**: Shared types, enums, and utilities.

## Local Setup

1. Install dependencies:
   ```bash
   pnpm install
   ```
2. Copy environment template:
   ```bash
   cp .env.example .env
   ```
3. Run workspace checks:
   ```bash
   pnpm lint
   pnpm typecheck
   pnpm build
   ```
4. Start development servers:
   ```bash
   pnpm dev
   ```
