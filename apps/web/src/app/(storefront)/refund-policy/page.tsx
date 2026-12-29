import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Refund & Cancellation Policy | PetShelf",
  description:
    "Per-category return windows, sub-order cancellations, and refund timelines for PetShelf Jaipur.",
};

export default function RefundPolicyPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-6 py-4">
      <header className="space-y-2 border-b border-slate-200 pb-4">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">
          Refund &amp; Cancellation Policy
        </h1>
        <p className="text-sm text-slate-600">Applicable to all PetShelf Jaipur orders</p>
      </header>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">1. Per-Seller Cancellations</h2>
        <p className="text-sm leading-relaxed text-slate-700">
          You may cancel an individual seller&apos;s sub-order directly from Order Tracking before
          it is shipped. Other sellers&apos; sub-orders in the same order remain unaffected.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">2. Category Return Windows</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>
            <strong>Food &amp; Treats:</strong> 7-day return for unopened, sealed packs only.
          </li>
          <li>
            <strong>Grooming:</strong> 7-day return for unused items with intact seals.
          </li>
          <li>
            <strong>Toys, Litter &amp; Accessories:</strong> 10-day return in original packaging.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">3. Refund Processing</h2>
        <p className="text-sm leading-relaxed text-slate-700">
          Approved refunds are initiated to your original Razorpay payment method within 5–7
          business days after quality verification.
        </p>
      </section>
    </article>
  );
}
