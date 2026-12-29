import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import OrderTrackingPage from "@/app/(storefront)/account/orders/[id]/page";
import { AuthProvider } from "@/components/auth";
import { apiClient } from "@/lib/api-client";
import { mockCustomerUser } from "@/mocks/fixtures";
import { resetMockOrders } from "@/mocks/order-fixtures";
import { server } from "@/mocks/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/account/orders/ord-jaipur-1002",
  useParams: () => ({ id: "ord-jaipur-1002" }),
}));

function renderDeliveredOrder() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <OrderTrackingPage />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe("WriteReviewModal on delivered order", () => {
  beforeEach(() => {
    apiClient.setAccessToken("mock-token");
    resetMockOrders();
    server.use(
      http.get("*/api/v1/auth/me", () =>
        HttpResponse.json({ success: true, data: mockCustomerUser }),
      ),
    );
  });

  it("validates missing rating and short comment inline", async () => {
    const user = userEvent.setup();
    renderDeliveredOrder();

    await user.click(await screen.findByRole("button", { name: /write review/i }));
    await user.click(screen.getByRole("button", { name: /submit review/i }));

    expect(await screen.findByText(/select a rating between 1 and 5/i)).toBeInTheDocument();
    expect(screen.getByText(/please write at least 10 characters/i)).toBeInTheDocument();
  });

  it("submits a verified review and shows confirmation state", async () => {
    server.use(
      http.post("*/api/v1/products/:id/reviews", ({ params }) =>
        HttpResponse.json(
          { success: true, data: { id: "rev-new-1", productId: String(params.id) } },
          { status: 201 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderDeliveredOrder();

    await user.click(await screen.findByRole("button", { name: /write review/i }));
    await user.click(screen.getByRole("button", { name: "5 stars" }));
    await user.type(
      screen.getByLabelText(/your review/i),
      "Great cat litter and super fast Jaipur delivery!",
    );
    await user.click(screen.getByRole("button", { name: /submit review/i }));

    expect(await screen.findByText(/your verified review has been submitted/i)).toBeInTheDocument();
  });

  it("renders API error message when review submission fails", async () => {
    server.use(
      http.post("*/api/v1/products/:id/reviews", () =>
        HttpResponse.json(
          {
            success: false,
            error: {
              code: "REVIEW_ALREADY_EXISTS",
              message: "You have already reviewed this product.",
              requestId: "rev-409",
            },
          },
          { status: 409 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderDeliveredOrder();

    await user.click(await screen.findByRole("button", { name: /write review/i }));
    await user.click(screen.getByRole("button", { name: "4 stars" }));
    await user.type(
      screen.getByLabelText(/your review/i),
      "Attempting a duplicate review submission.",
    );
    await user.click(screen.getByRole("button", { name: /submit review/i }));

    expect(await screen.findByText(/you have already reviewed this product/i)).toBeInTheDocument();
  });
});
