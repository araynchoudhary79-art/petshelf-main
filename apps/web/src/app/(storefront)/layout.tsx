import type { ReactNode } from "react";
import {
  LocationProvider,
  MobileBottomNav,
  PinCheckerModal,
  StorefrontFooter,
  StorefrontHeader,
} from "@/components/storefront";

export default function StorefrontLayout({ children }: { children: ReactNode }) {
  return (
    <LocationProvider>
      <div className="flex min-h-screen flex-col bg-slate-50 pb-20 md:pb-0">
        <StorefrontHeader />
        <main
          id="main-content"
          className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8"
        >
          {children}
        </main>
        <StorefrontFooter />
        <MobileBottomNav />
        <PinCheckerModal />
      </div>
    </LocationProvider>
  );
}
