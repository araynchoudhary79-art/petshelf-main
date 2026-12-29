import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Grievance Officer | PetShelf",
  description:
    "Grievance redressal officer details and escalation SLA under India Consumer Protection E-Commerce Rules.",
};

export default function GrievanceOfficerPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-6 py-4">
      <header className="space-y-2 border-b border-slate-200 pb-4">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Grievance Officer</h1>
        <p className="text-sm text-slate-600">
          Designated under the IT Rules &amp; Consumer Protection (E-Commerce) Rules, 2020
        </p>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
        <dl className="space-y-3">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Designation
            </dt>
            <dd className="font-medium text-slate-900">Grievance Redressal Desk — PetShelf</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Email</dt>
            <dd className="font-medium text-brand-800">grievance@petshelf.in</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Jurisdiction
            </dt>
            <dd className="text-slate-900">Jaipur, Rajasthan, India</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Support Hours
            </dt>
            <dd className="text-slate-900">Monday – Saturday, 10:00 AM to 6:00 PM IST</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Resolution SLA
            </dt>
            <dd className="text-slate-900">
              Acknowledgement within 48 hours; resolution target within 30 days of receipt.
            </dd>
          </div>
        </dl>
      </section>
    </article>
  );
}
