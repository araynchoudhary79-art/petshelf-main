"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ProductForm } from "../product-form";

export default function NewSellerProductPage() {
  const router = useRouter();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Add New Product</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Create a pet product listing with SKU variants, GST %, and WebP images.
          </p>
        </div>
        <Link
          href="/seller/products"
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
        >
          Back to Catalog
        </Link>
      </div>

      <div className="rounded-lg border border-neutral-200 bg-white p-6">
        <ProductForm
          editing={null}
          onCancel={() => router.push("/seller/products")}
          onSaved={() => router.push("/seller/products")}
        />
      </div>
    </div>
  );
}
