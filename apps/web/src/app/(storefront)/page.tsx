import Link from "next/link";
import { ArrowRight, Bird, Cat, Dog, Fish, Rabbit, ShieldCheck, Truck } from "lucide-react";
import { Badge } from "@/components/ui";
import { EmptyState, HeroPinCta, ProductCard } from "@/components/storefront";
import {
  BEST_SELLER_PRODUCTS,
  FEATURED_JAIPUR_PRODUCTS,
  SPECIES_TILES,
} from "@/components/storefront/mock-catalog";

const SPECIES_ICONS = {
  dog: Dog,
  cat: Cat,
  bird: Bird,
  fish: Fish,
  "small-pet": Rabbit,
} as const;

export default function StorefrontHomePage() {
  return (
    <div className="space-y-10">
      {/* Hero Banner */}
      <section className="rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 via-white to-slate-50 p-6 sm:p-8 lg:p-10">
        <div className="max-w-2xl space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="brand">Jaipur Launch</Badge>
            <Badge variant="success">COD Available</Badge>
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Trusted pet essentials delivered from verified Jaipur stores
          </h1>
          <p className="text-base leading-relaxed text-slate-700">
            Shop food, treats, litter, toys, and grooming supplies from local pet sellers across
            Malviya Nagar, Vaishali Nagar, Mansarovar, and MI Road.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/categories"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-brand-700 px-6 text-base font-medium text-white shadow-sm transition-colors hover:bg-brand-800 active:bg-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              <span>Shop categories</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <HeroPinCta />
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Truck className="h-4 w-4 text-brand-700" aria-hidden="true" />
              Fast hyperlocal Jaipur delivery
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-brand-700" aria-hidden="true" />
              Verified local pet sellers
            </span>
          </div>
        </div>
      </section>

      {/* Species Quick-Browse Tiles */}
      <section aria-labelledby="species-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id="species-heading" className="text-xl font-semibold text-slate-900">
            Shop by pet
          </h2>
          <Link
            href="/categories"
            className="text-sm font-medium text-brand-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            View all
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {SPECIES_TILES.map((species) => {
            const Icon = SPECIES_ICONS[species.slug];
            return (
              <Link
                key={species.slug}
                href={`/species/${species.slug}`}
                className="group flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 text-center shadow-sm transition-all hover:border-brand-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-700 group-hover:text-white">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="text-sm font-semibold text-slate-900">{species.label}</span>
                <span className="text-xs text-slate-600">{species.subtitle}</span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Featured for Jaipur */}
      <section aria-labelledby="featured-jaipur-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id="featured-jaipur-heading" className="text-xl font-semibold text-slate-900">
            Featured for Jaipur
          </h2>
          <Badge variant="info" size="sm">
            Local picks
          </Badge>
        </div>

        {FEATURED_JAIPUR_PRODUCTS.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURED_JAIPUR_PRODUCTS.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <EmptyState
            title="No featured products yet"
            description="Check back soon for curated pet essentials from Jaipur sellers."
          />
        )}
      </section>

      {/* Best Sellers */}
      <section aria-labelledby="best-sellers-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id="best-sellers-heading" className="text-xl font-semibold text-slate-900">
            Best Sellers
          </h2>
          <Link
            href="/categories"
            className="text-sm font-medium text-brand-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            Browse more
          </Link>
        </div>

        {BEST_SELLER_PRODUCTS.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {BEST_SELLER_PRODUCTS.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <EmptyState
            title="No best sellers available"
            description="Popular items from local pet parents will appear here."
          />
        )}
      </section>
    </div>
  );
}
