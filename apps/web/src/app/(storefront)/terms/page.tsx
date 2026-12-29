import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service | PetShelf",
  description:
    "Terms governing use of the PetShelf multi-vendor pet commerce marketplace in Jaipur.",
};

export default function TermsPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-6 py-4">
      <header className="space-y-2 border-b border-slate-200 pb-4">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Terms of Service</h1>
        <p className="text-sm text-slate-600">Effective Date: December 2026 · Jaipur, India</p>
      </header>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">1. Marketplace Overview</h2>
        <p className="text-sm leading-relaxed text-slate-700">
          PetShelf operates as a multi-vendor online marketplace connecting pet parents in Jaipur
          with verified third-party pet supply sellers.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">2. Accounts &amp; Orders</h2>
        <p className="text-sm leading-relaxed text-slate-700">
          Customers must provide accurate contact and delivery details within serviceable Jaipur PIN
          codes. Prices are displayed in Indian Rupees (INR) inclusive of applicable taxes as shown
          at checkout.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">3. Governing Law</h2>
        <p className="text-sm leading-relaxed text-slate-700">
          These terms are governed by the laws of India and the Consumer Protection (E-Commerce)
          Rules, 2020, subject to the jurisdiction of courts in Jaipur, Rajasthan.
        </p>
      </section>
    </article>
  );
}
