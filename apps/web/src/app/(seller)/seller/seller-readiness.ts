import { type SellerKycStatus } from "@petshelf/shared-types";
import { type SellerSettingsData } from "./settings/settings-api";

export type OverviewKycState = SellerKycStatus | "NOT_STARTED";

export interface ReadinessCheckItem {
  id: "kyc" | "profile" | "pins" | "cutoff";
  label: string;
  completed: boolean;
  href: string;
  ctaLabel: string;
}

export interface SellerReadinessSummary {
  kycState: OverviewKycState;
  rejectionReason?: string | undefined;
  items: ReadinessCheckItem[];
  completedCount: number;
  totalCount: number;
  isStoreReady: boolean;
}

export function computeSellerReadiness(
  settings: SellerSettingsData | null,
  rejectionReason?: string | undefined,
): SellerReadinessSummary {
  if (!settings) {
    const items: ReadinessCheckItem[] = [
      {
        id: "kyc",
        label: "KYC verified by Admin",
        completed: false,
        href: "/seller/onboarding",
        ctaLabel: "Complete KYC",
      },
      {
        id: "profile",
        label: "Store profile & Jaipur pickup address",
        completed: false,
        href: "/seller/settings",
        ctaLabel: "Edit Profile",
      },
      {
        id: "pins",
        label: "At least 1 active Jaipur (302xxx) PIN",
        completed: false,
        href: "/seller/settings",
        ctaLabel: "Configure PINs",
      },
      {
        id: "cutoff",
        label: "Same-day delivery cutoff time set",
        completed: false,
        href: "/seller/settings",
        ctaLabel: "Set Cutoff",
      },
    ];
    return {
      kycState: "NOT_STARTED",
      rejectionReason,
      items,
      completedCount: 0,
      totalCount: items.length,
      isStoreReady: false,
    };
  }

  const { profile, servicePins } = settings;
  const kycCompleted = profile.kycStatus === "APPROVED";
  const profileCompleted =
    profile.displayName.trim().length >= 2 &&
    profile.phone.trim().length === 10 &&
    profile.pickupAddress.trim().length >= 5;
  const pinsCompleted = servicePins.some((p) => p.isActive && /^302\d{3}$/.test(p.pinCode));
  const cutoffCompleted = /^([01]\d|2[0-3]):[0-5]\d$/.test(profile.sameDayCutoff.trim());

  const items: ReadinessCheckItem[] = [
    {
      id: "kyc",
      label: "KYC verified by Admin",
      completed: kycCompleted,
      href: "/seller/onboarding",
      ctaLabel: kycCompleted ? "View KYC" : "Complete KYC",
    },
    {
      id: "profile",
      label: "Store profile & Jaipur pickup address",
      completed: profileCompleted,
      href: "/seller/settings",
      ctaLabel: "Edit Profile",
    },
    {
      id: "pins",
      label: "At least 1 active Jaipur (302xxx) PIN",
      completed: pinsCompleted,
      href: "/seller/settings",
      ctaLabel: "Manage PINs",
    },
    {
      id: "cutoff",
      label: "Same-day delivery cutoff time set",
      completed: cutoffCompleted,
      href: "/seller/settings",
      ctaLabel: "Set Cutoff",
    },
  ];

  const completedCount = items.filter((i) => i.completed).length;
  return {
    kycState: profile.kycStatus,
    rejectionReason,
    items,
    completedCount,
    totalCount: items.length,
    isStoreReady: completedCount === items.length,
  };
}
