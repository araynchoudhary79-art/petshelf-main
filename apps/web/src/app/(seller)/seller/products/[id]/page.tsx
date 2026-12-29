"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ProductForm } from "../product-form";
import { fetchSellerProductById, type SellerProductItem } from "../products-api";

export default function EditSellerProductPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const productId = params.id;

  const [product, setProduct] = useState<SellerProductItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadProduct = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchSellerProductById(productId);
      setProduct(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load product.");
      setProduct(null);
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    void loadProduct();
  }, [loadProduct]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Edit Product</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Update product details, variants, and R2 media assets.
          </p>
        </div>
        <Link
          href="/seller/products"
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
        >
          Back to Catalog
        </Link>
      </div>

      {loading ? (
        <p className="text-sm text-neutral-500">Loading product...</p>
      ) : loadError ? (
        <div
          role="alert"
          className="flex items-center justify-between rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadProduct()}
            className="rounded border border-red-300 bg-white px-3 py-1 text-xs font-medium"
          >
            Retry
          </button>
        </div>
      ) : product ? (
        <div className="space-y-4">
          {product.status === "REJECTED" ? (
            <div
              role="alert"
              className="space-y-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
            >
              <div>
                <strong>Listing Rejected by Moderation:</strong>{" "}
                {product.rejectionReason ?? "Please review product details and resubmit."}
              </div>
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-red-800">
                <li>Verify title, brand, category, and pet species match the listing.</li>
                <li>
                  For consumable food/treats, include clear shelf-life, expiry, and ingredient
                  notes.
                </li>
                <li>Confirm selling price does not exceed MRP and all product images are clear.</li>
              </ul>
              <p className="text-xs font-medium text-red-900">
                Once fixed, click <strong>Save &amp; Submit for Review</strong> below to return this
                product to the Admin Moderation Queue.
              </p>
            </div>
          ) : null}

          <div className="rounded-lg border border-neutral-200 bg-white p-6">
            <ProductForm
              editing={product}
              onCancel={() => router.push("/seller/products")}
              onSaved={() => router.push("/seller/products")}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
