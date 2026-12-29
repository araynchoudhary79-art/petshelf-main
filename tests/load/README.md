# PetShelf k6 Load Tests

Exercises the Week 11–12 performance gates:

- **`jaipur_browsers` (up to 200 VUs):** `GET /api/v1/serviceability/check?pincode=302017`, `GET /api/v1/products?q=dog&city=jaipur`, `GET /api/v1/products/:slug` (`p(95) < 300ms`).
- **`hot_sku_checkout` (20 VUs):** `POST /api/v1/orders/checkout` with unique `Idempotency-Key` headers (expects `201` or `409 INSUFFICIENT_STOCK`, zero `5xx`, `p(95) < 600ms`).

> **Note:** Use a dedicated disposable load-test customer, Jaipur address, and low-stock test SKU — never run `hot_sku_checkout` against live production customer inventory.

## Environment Variables

| Variable       | Default                               | Description                                                                     |
| -------------- | ------------------------------------- | ------------------------------------------------------------------------------- |
| `BASE_URL`     | `http://localhost:4000`               | Target API origin                                                               |
| `AUTH_TOKEN`   | _(empty)_                             | Bearer JWT for a dedicated load-test customer (required for `hot_sku_checkout`) |
| `PRODUCT_SLUG` | `royal-canin-maxi-adult-dry-dog-food` | Approved product slug for PDP checks                                            |
| `ADDRESS_ID`   | _(empty)_                             | Serviceable Jaipur address UUID owned by `AUTH_TOKEN` user                      |
| `VARIANT_ID`   | _(empty)_                             | Optional hot-SKU variant UUID added to cart before each checkout attempt        |

## Run Locally

```bash
k6 run \
  -e BASE_URL=http://localhost:4000 \
  -e PRODUCT_SLUG=royal-canin-maxi-adult-dry-dog-food \
  -e AUTH_TOKEN="<customer-jwt>" \
  -e ADDRESS_ID="<jaipur-address-uuid>" \
  -e VARIANT_ID="<hot-sku-variant-uuid>" \
  tests/load/catalog-and-checkout.js
```

## Run Against Staging

```bash
k6 run \
  -e BASE_URL=https://staging.petshelf.in \
  -e PRODUCT_SLUG=royal-canin-maxi-adult-dry-dog-food \
  -e AUTH_TOKEN="<staging-customer-jwt>" \
  -e ADDRESS_ID="<staging-jaipur-address-uuid>" \
  -e VARIANT_ID="<staging-hot-sku-variant-uuid>" \
  tests/load/catalog-and-checkout.js
```
