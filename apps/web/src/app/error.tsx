"use client";

import Link from "next/link";
import { ErrorState } from "@/components/storefront/state-feedback";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const description = error.digest
    ? `An unexpected error occurred while loading this page. Reference ID: ${error.digest}`
    : "An unexpected error occurred while loading this page. Please try again.";

  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-4 py-12"
    >
      <ErrorState
        title="Something went wrong"
        description={description}
        actionLabel="Try Again"
        onAction={reset}
        className="w-full"
      />
      <Link
        href="/"
        className="mt-4 inline-flex min-h-10 items-center justify-center rounded-lg text-sm font-medium text-brand-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
      >
        Return to PetShelf Home
      </Link>
    </main>
  );
}
