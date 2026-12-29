import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth";
import { LocationProvider, useLocation } from "@/components/storefront";
import { mockCustomerUser } from "@/mocks/fixtures";
import { server } from "@/mocks/server";
import AccountLayout from "./layout";
import OrdersPage from "./orders/page";
import WishlistPage from "./wishlist/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/account/addresses",
}));

function LocationSyncProbe() {
  const { city, pinCode, setLocation, clearPin } = useLocation();
  return (
    <div>
      <span>{pinCode ? `${city}-${pinCode}` : city}</span>
      <button type="button" onClick={() => setLocation("Jaipur", "302017")}>
        Save PIN
      </button>
      <button type="button" onClick={clearPin}>
        Clear PIN
      </button>
    </div>
  );
}

describe("LocationProvider cookie + localStorage sync", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.cookie = "petshelf_location=; Path=/; Max-Age=0";
  });

  it("syncs setLocation() and clearPin() to both localStorage and cookie", async () => {
    const user = userEvent.setup();
    render(
      <LocationProvider>
        <LocationSyncProbe />
      </LocationProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Save PIN" }));
    expect(screen.getByText("Jaipur-302017")).toBeInTheDocument();
    expect(window.localStorage.getItem("petshelf.storefront.location")).toContain("302017");
    expect(document.cookie).toContain("petshelf_location=");

    await user.click(screen.getByRole("button", { name: "Clear PIN" }));
    expect(screen.getByText("Jaipur")).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem("petshelf.storefront.location") ?? "{}")).toEqual(
      { city: "Jaipur", pinCode: null },
    );
    expect(document.cookie).not.toContain("petshelf_location=");
  });
});

describe("AccountLayout and placeholder pages", () => {
  it("highlights active account navigation link with aria-current=page", async () => {
    server.use(
      http.get("http://localhost:4000/api/v1/auth/me", () =>
        HttpResponse.json({ success: true, data: mockCustomerUser }),
      ),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <AccountLayout>
            <div>Account content</div>
          </AccountLayout>
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Addresses" })).toHaveAttribute(
        "aria-current",
        "page",
      );
    });
    expect(screen.getByRole("link", { name: "Profile" })).not.toHaveAttribute("aria-current");
  });

  it("renders EmptyState on Orders and Wishlist placeholder pages", async () => {
    server.use(
      http.get("*/api/v1/orders", () =>
        HttpResponse.json({
          success: true,
          data: [],
          meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
        }),
      ),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <OrdersPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("No orders yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue shopping" })).toHaveAttribute("href", "/");
    unmount();

    render(
      <QueryClientProvider client={queryClient}>
        <WishlistPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Your wishlist is empty")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse storefront" })).toHaveAttribute("href", "/");
  });
});
