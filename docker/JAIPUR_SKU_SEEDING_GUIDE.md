# Jaipur 32-Product Multi-Variant SKU Seeding Guide

## Overview

`docker/jaipur-catalog-seed.json` provides **32 realistic Indian pet commerce products** across `DOG`, `CAT`, `BIRD`, `SMALL_PET`, and `FISH`, each with 2–3 SKU variants, valid GST slabs (`0/5/12/18`), integer paise pricing (`sellingPricePaise <= mrpPaise`), consumable notes, and deliberate low-stock (`<= 5`) and out-of-stock (`0`) SKUs for inventory alert testing.

## Running the Seeder on Staging or Local

```bash
export API_BASE_URL="https://staging.petshelf.in/api/v1" # or http://localhost:4000/api/v1
export SELLER_AUTH_HEADER="Bearer <approved-jaipur-seller-jwt>"
export JAIPUR_PINCODE="302001"

./docker/SEED_JAIPUR_CATALOG.sh
```

## Notes

- The script is **idempotent**: it checks existing seller product titles first and skips already-seeded products, and ignores `409` duplicate SKU responses.
- After seeding, open `/admin/moderation` as `ADMIN` to approve the listings so they appear in `/api/v1/products?pincode=302001` FTS search and species filters.
