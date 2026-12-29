import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy | PetShelf",
  description:
    "How PetShelf handles personal data, cookies, localStorage, and Razorpay payments under DPDP principles.",
};

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-6 py-4">
      <header className="space-y-2 border-b border-slate-200 pb-4">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Privacy Policy</h1>
        <p className="text-sm text-slate-600">Last Updated: December 2026 · DPDP-Aligned</p>
      </header>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">1. Data We Collect</h2>
        <p className="text-sm leading-relaxed text-slate-700">
          We collect your name, email address, phone number, saved Jaipur delivery addresses, and
          order history solely to fulfill orders and provide customer support.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">2. Cookies &amp; Local Storage</h2>
        <p className="text-sm leading-relaxed text-slate-700">
          PetShelf uses HttpOnly authentication cookies for secure sessions and first-party storage
          (<code>petshelf_location</code> and recent searches) to remember your preferred Jaipur PIN
          code.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">3. Payments</h2>
        <p className="text-sm leading-relaxed text-slate-700">
          Online payments are processed securely via Razorpay. PetShelf does not store card numbers,
          CVVs, or UPI PINs on its servers.
        </p>
      </section>
    </article>
  );
}
