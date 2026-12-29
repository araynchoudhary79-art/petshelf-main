"use client";

import { MapPin } from "lucide-react";
import { Button } from "@/components/ui";
import { useLocation } from "./location-context";

export function HeroPinCta() {
  const { city, pinCode, openPinModal } = useLocation();
  const label = pinCode ? `Delivering to ${city} — ${pinCode}` : "Check Jaipur PIN Delivery";

  return (
    <Button
      variant="outline"
      size="lg"
      leftIcon={<MapPin className="h-4 w-4 text-brand-700" />}
      onClick={openPinModal}
    >
      {label}
    </Button>
  );
}
