import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth";
import { apiClient } from "@/lib/api-client";
import { mockCustomerUser } from "@/mocks/fixtures";
import { resetMockOrders } from "@/mocks/order-fixtures";
import { server } from "@/mocks/server";
import OrderConfirmationPage from "../../orders/[id]/confirmation/page";
import OrderTrackingPage from "./[id]/page";
import OrdersPage from "./page";

let mockOrderId = "ord-jaipur-1001";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => `/account/orders/${mockOrderId}`,
  useParams: () => ({ id: mockOrderId }),
}));

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{ui}</AuthProvider>
    </QueryClientProvider>,
  );
}

describe("Orders & Per-Seller Sub-Order Tracking", () => {
  beforeEach(() => {
    apiClient.setAccessToken("mock-token");
    resetMockOrders();
    mockOrderId = "ord-jaipur-1001";
    server.use(
      http.get("http://localhost:3001/api/v1/auth/me", () =>
        HttpResponse.json({ success: true, data: mockCustomerUser }),
      ),
    );
  });

  it("renders Order Confirmation with per-seller breakdown and Track Order CTA", async () => {
    renderWithProviders(<OrderConfirmationPage />);

    expect(await screen.findByText(/order confirmed!/i)).toBeInTheDocument();
    expect(screen.getByText("Pink City Pets")).toBeInTheDocument();
    expect(screen.getByText("Vaishali Pet Care")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /track order/i })).toHaveAttribute(
      "href",
      "/account/orders/ord-jaipur-1001",
    );
  });

  it("renders /account/orders history with sub-order badges and EmptyState when empty", async () => {
    const { unmount } = renderWithProviders(<OrdersPage />);

    expect(await screen.findByText("PS-2026-1001")).toBeInTheDocument();
    expect(screen.getByText("SHIPPED")).toBeInTheDocument();
    expect(screen.getByText("DELIVERED")).toBeInTheDocument();
    unmount();

    server.use(
      http.get("*/api/v1/orders", () =>
        HttpResponse.json({
          success: true,
          data: [],
          meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
        }),
      ),
    );
    renderWithProviders(<OrdersPage />);
    expect(await screen.findByText("No orders yet")).toBeInTheDocument();
  });

  it("renders timeline, courier/AWB, cancels sub-order, and shows Write Review on DELIVERED", async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(<OrderTrackingPage />);

    expect(await screen.findByText(/JPR-EXP-88412/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /cancel sub-order/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /confirm cancel/i }));

    await waitFor(() => {
      expect(screen.getAllByText("CANCELLED").length).toBeGreaterThanOrEqual(1);
    });
    unmount();

    mockOrderId = "ord-jaipur-1002";
    renderWithProviders(<OrderTrackingPage />);
    expect(await screen.findByRole("button", { name: /write review/i })).toBeInTheDocument();
  });
});
