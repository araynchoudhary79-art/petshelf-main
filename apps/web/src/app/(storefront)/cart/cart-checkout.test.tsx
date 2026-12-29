import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth";
import { apiClient } from "@/lib/api-client";
import { resetMockCart } from "@/mocks/cart-fixtures";
import { mockAddresses, mockCustomerUser } from "@/mocks/fixtures";
import { server } from "@/mocks/server";
import CheckoutPage from "../checkout/page";
import CartPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/checkout",
}));

const INITIAL_ITEMS = [
  {
    id: "item-1",
    productId: "cat-1",
    variantId: "cat-1-v1",
    slug: "royal-canin-maxi-adult-4kg",
    title: "Royal Canin Maxi Adult Dry Dog Food — 4 kg",
    variantLabel: "Standard Pack",
    sellerId: "seller-pink-city",
    sellerName: "Pink City Pets",
    unitPricePaise: 100000,
    quantity: 1,
    stockQuantity: 2,
    lineTotalPaise: 100000,
  },
  {
    id: "item-2",
    productId: "cat-5",
    variantId: "cat-5-v1",
    slug: "whiskas-ocean-fish-adult-cat-food",
    title: "Whiskas Ocean Fish Dry Cat Food — 1.2 kg",
    variantLabel: "Standard Pack",
    sellerId: "seller-vaishali",
    sellerName: "Vaishali Pet Care",
    unitPricePaise: 50000,
    quantity: 1,
    stockQuantity: 5,
    lineTotalPaise: 50000,
  },
];

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{ui}</AuthProvider>
    </QueryClientProvider>,
  );
}

describe("CartPage & CheckoutPage", () => {
  beforeEach(() => {
    apiClient.setAccessToken("mock-token");
    resetMockCart(INITIAL_ITEMS);
    server.use(
      http.get("http://localhost:3001/api/v1/auth/me", () =>
        HttpResponse.json({ success: true, data: mockCustomerUser }),
      ),
    );
  });

  it("renders cart grouped by seller, low-stock warning, and updates quantity", async () => {
    const user = userEvent.setup();
    renderWithQuery(<CartPage />);

    expect(await screen.findByText("Pink City Pets")).toBeInTheDocument();
    expect(screen.getByText("Vaishali Pet Care")).toBeInTheDocument();
    expect(screen.getByText("Only 2 left in stock")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: /increase quantity for royal canin maxi adult/i,
      }),
    );

    await waitFor(() => {
      expect(screen.getAllByText("₹2,000").length).toBeGreaterThanOrEqual(1);
    });
  });

  it("applies and removes coupon code JAIPUR10", async () => {
    const user = userEvent.setup();
    renderWithQuery(<CartPage />);

    await screen.findByText("Pink City Pets");
    await user.type(screen.getByLabelText(/coupon code/i), "JAIPUR10");
    await user.click(screen.getByRole("button", { name: /^apply$/i }));

    expect(await screen.findByText("JAIPUR10 applied")).toBeInTheDocument();
    expect(screen.getByText("-₹150")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /remove coupon/i }));
    await waitFor(() => {
      expect(screen.queryByText("JAIPUR10 applied")).not.toBeInTheDocument();
    });
  });

  it("renders EmptyState when cart is empty", async () => {
    resetMockCart([]);
    renderWithQuery(<CartPage />);

    expect(await screen.findByText(/your cart is empty/i)).toBeInTheDocument();
  });

  it("renders checkout with saved Jaipur address and per-seller breakdown", async () => {
    server.use(
      http.get("http://localhost:3001/api/v1/addresses", () =>
        HttpResponse.json({ success: true, data: mockAddresses }),
      ),
    );
    renderWithQuery(<CheckoutPage />);

    expect(await screen.findByText(/14 malviya nagar/i)).toBeInTheDocument();
    expect(screen.getByText("Pink City Pets")).toBeInTheDocument();
    expect(screen.getByText("Vaishali Pet Care")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /place order/i })[0]).toBeEnabled();
  });

  it("disables Place Order when no saved delivery address exists", async () => {
    server.use(
      http.get("*/api/v1/addresses", () => HttpResponse.json({ success: true, data: [] })),
    );
    renderWithQuery(<CheckoutPage />);
    expect(await screen.findByText(/no saved delivery address/i)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /place order/i })[0]).toBeDisabled();
  });
});
