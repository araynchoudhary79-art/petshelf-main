import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth";
import { apiClient } from "@/lib/api-client";
import type { RazorpayOptions } from "@/lib/razorpay";
import { resetMockCart } from "@/mocks/cart-fixtures";
import { mockAddresses, mockCustomerUser } from "@/mocks/fixtures";
import { server } from "@/mocks/server";
import CheckoutPage from "./page";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
  usePathname: () => "/checkout",
}));

function renderCheckout() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <CheckoutPage />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe("Razorpay Checkout Edge Cases", () => {
  beforeEach(() => {
    pushMock.mockClear();
    apiClient.setAccessToken("mock-token");
    resetMockCart([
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
        stockQuantity: 5,
        lineTotalPaise: 100000,
      },
    ]);
    server.use(
      http.get("*/api/v1/auth/me", () =>
        HttpResponse.json({ success: true, data: mockCustomerUser }),
      ),
      http.get("*/api/v1/addresses", () =>
        HttpResponse.json({ success: true, data: mockAddresses }),
      ),
    );
  });

  it("sends Idempotency-Key, verifies Razorpay payment, and redirects to confirmation", async () => {
    let seenIdempotencyKey: string | null = null;
    server.use(
      http.post("*/api/v1/orders/checkout", ({ request }) => {
        seenIdempotencyKey = request.headers.get("idempotency-key");
        return HttpResponse.json(
          {
            success: true,
            data: {
              orderId: "ord-jaipur-1001",
              orderNumber: "PS-2026-1001",
              razorpay: {
                keyId: "rzp_test_petshelf",
                razorpayOrderId: "order_rzp_mock_1001",
                amountPaise: 112000,
                currency: "INR",
              },
            },
          },
          { status: 201 },
        );
      }),
    );

    window.Razorpay = class {
      options: RazorpayOptions;
      constructor(options: RazorpayOptions) {
        this.options = options;
      }
      on() {}
      open() {
        this.options.handler({
          razorpay_order_id: this.options.order_id,
          razorpay_payment_id: "pay_mock_123",
          razorpay_signature: "sig_mock_123",
        });
      }
    };

    const user = userEvent.setup();
    renderCheckout();

    await screen.findByText(/14 malviya nagar/i);
    await user.click(screen.getAllByRole("button", { name: /place order/i })[0]!);

    await waitFor(() => {
      expect(seenIdempotencyKey).toBeTruthy();
      expect(pushMock).toHaveBeenCalledWith("/orders/ord-jaipur-1001/confirmation");
    });
  });

  it("renders 409 stock conflict banner with Review Cart CTA", async () => {
    server.use(
      http.post("*/api/v1/orders/checkout", () =>
        HttpResponse.json(
          {
            success: false,
            error: {
              code: "INSUFFICIENT_STOCK",
              message: "Stock changed for Royal Canin Maxi Adult.",
              requestId: "chk-409",
            },
          },
          { status: 409 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderCheckout();

    await screen.findByText(/14 malviya nagar/i);
    await user.click(screen.getAllByRole("button", { name: /place order/i })[0]!);

    expect(await screen.findByText(/stock changed for royal canin/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /review cart/i })).toHaveAttribute("href", "/cart");
  });

  it("shows Retry Payment banner when Razorpay modal is dismissed", async () => {
    window.Razorpay = class {
      options: RazorpayOptions;
      constructor(options: RazorpayOptions) {
        this.options = options;
      }
      on() {}
      open() {
        this.options.modal?.ondismiss?.();
      }
    };

    const user = userEvent.setup();
    renderCheckout();

    await screen.findByText(/14 malviya nagar/i);
    await user.click(screen.getAllByRole("button", { name: /place order/i })[0]!);

    expect(await screen.findByText(/payment was cancelled/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry payment/i })).toBeInTheDocument();
  });

  it("blocks Place Order when selected address PIN is unserviceable", async () => {
    server.use(
      http.get("*/api/v1/addresses", () =>
        HttpResponse.json({
          success: true,
          data: [{ ...mockAddresses[0], pincode: "110001" }],
        }),
      ),
    );

    renderCheckout();

    expect(await screen.findByText(/outside jaipur launch delivery zones/i)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /place order/i })[0]).toBeDisabled();
  });
});
