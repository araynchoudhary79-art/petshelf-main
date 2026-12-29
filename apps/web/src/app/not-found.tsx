import Link from "next/link";
import { PawPrint } from "lucide-react";
import { EmptyState } from "@/components/storefront/state-feedback";

export default function NotFound() {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-4 py-12"
    >
      <EmptyState
        icon={<PawPrint className="h-6 w-6 text-brand-700" aria-hidden="true" />}
        title="Page not found"
        description="We could not find the page you were looking for. It may have moved or no longer exists."
        className="w-full"
      />
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand-700 px-5 text-sm font-medium text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
        >
          Back to Home
        </Link>
        <Link
          href="/search"
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
        >
          Search PetShelf
        </Link>
      </div>
    </main>
  );
}
