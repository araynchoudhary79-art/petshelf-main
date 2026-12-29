import Link from "next/link";
import { PawPrint } from "lucide-react";

const MARKETPLACE_LINKS = [
  { href: "/", label: "Storefront Home" },
  { href: "/categories", label: "Browse Categories" },
  { href: "/seller", label: "Seller Portal" },
  { href: "/admin", label: "Admin Console" },
] as const;

const SUPPORT_LINKS = [
  { href: "/support", label: "Help Center" },
  { href: "/account/orders", label: "Track Order" },
  { href: "/shipping-policy", label: "Shipping & Delivery" },
  { href: "/contact", label: "Contact Support" },
] as const;

const COMPLIANCE_LINKS = [
  { href: "/terms", label: "Terms of Service" },
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/refund-policy", label: "Refund & Cancellation Policy" },
  { href: "/grievance-officer", label: "Grievance Officer" },
] as const;

const linkClassName =
  "inline-block rounded text-sm text-slate-700 transition-colors hover:text-brand-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700";

export function StorefrontFooter() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-lg text-base font-bold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-brand-700 text-white">
                <PawPrint className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>PetShelf</span>
            </Link>
            <p className="text-sm leading-relaxed text-slate-600">
              Multi-vendor pet commerce connecting pet parents with verified local sellers in
              Jaipur.
            </p>
          </div>

          <nav aria-label="PetShelf links" className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">PetShelf</h2>
            <ul className="space-y-2">
              {MARKETPLACE_LINKS.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className={linkClassName}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Customer support" className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Customer Support</h2>
            <ul className="space-y-2">
              {SUPPORT_LINKS.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className={linkClassName}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Legal and compliance" className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Legal &amp; Compliance</h2>
            <ul className="space-y-2">
              {COMPLIANCE_LINKS.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className={linkClassName}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
            <p className="pt-1 text-xs leading-relaxed text-slate-600">
              Grievance Desk: grievance@petshelf.in · Response within 48 hours (IT &amp; Consumer
              Protection E-Commerce Rules).
            </p>
          </nav>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-2 border-t border-slate-200 pt-6 text-xs text-slate-600 sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} PetShelf Marketplace. All rights reserved.</p>
          <p>Jaipur, Rajasthan, India</p>
        </div>
      </div>
    </footer>
  );
}
