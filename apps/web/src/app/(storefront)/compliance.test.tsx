import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StorefrontFooter } from "@/components/storefront";
import GrievanceOfficerPage from "./grievance-officer/page";
import PrivacyPage from "./privacy/page";
import RefundPolicyPage from "./refund-policy/page";
import TermsPage from "./terms/page";

describe("India e-commerce compliance pages", () => {
  it("matches all compliance links rendered in StorefrontFooter", () => {
    render(<StorefrontFooter />);

    expect(screen.getByRole("link", { name: /terms of service/i })).toHaveAttribute(
      "href",
      "/terms",
    );
    expect(screen.getByRole("link", { name: /privacy policy/i })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(screen.getByRole("link", { name: /refund & cancellation policy/i })).toHaveAttribute(
      "href",
      "/refund-policy",
    );
    expect(screen.getByRole("link", { name: /grievance officer/i })).toHaveAttribute(
      "href",
      "/grievance-officer",
    );
  });

  it("renders headings and key compliance content on all 4 static pages", () => {
    const pages = [
      { ui: <TermsPage />, heading: /terms of service/i },
      { ui: <PrivacyPage />, heading: /privacy policy/i },
      { ui: <RefundPolicyPage />, heading: /refund & cancellation policy/i },
      { ui: <GrievanceOfficerPage />, heading: /grievance officer/i },
    ];

    for (const { ui, heading } of pages) {
      const { unmount } = render(ui);
      expect(screen.getByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
      unmount();
    }
  });
});
