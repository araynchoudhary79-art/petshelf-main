import type { ReactNode } from "react";
import { SellerShell } from "./_components/seller-shell";

export default function SellerLayout({ children }: { children: ReactNode }) {
  return <SellerShell>{children}</SellerShell>;
}
