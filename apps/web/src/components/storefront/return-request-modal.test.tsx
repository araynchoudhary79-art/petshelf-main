import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import OrderTrackingPage from "@/app/(storefront)/account/orders/[id]/page";
import { AuthProvider } from "@/components/auth";
import { apiClient } from "@/lib/api-client";
import { validateReturnPhoto } from "@/lib/returns";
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

describe("validateReturnPhoto", () => {
  it("rejects unsupported MIME types and oversized files", () => {
    const pdf = new File(["test"], "doc.pdf", { type: "application/pdf" });
    expect(validateReturnPhoto(pdf)).toMatch(/jpg, png, or webp/i);

    const big = new File([new Uint8Array(6 * 1024 * 1024)], "big.jpg", { type: "image/jpeg" });
    expect(validateReturnPhoto(big)).toMatch(/5 mb or smaller/i);

    const ok = new File(["ok"], "photo.png", { type: "image/png" });
    expect(validateReturnPhoto(ok)).toBeNull();
  });
});

describe("ReturnRequestModal on delivered order", () => {
  beforeEach(() => {
    apiClient.setAccessToken("mock-token");
    resetMockOrders();
    server.use(
      http.get("*/api/v1/auth/me", () =>
        HttpResponse.json({ success: true, data: mockCustomerUser }),
      ),
    );
  });

  it("validates short description and submits return request successfully", async () => {
    const user = userEvent.setup();
    renderDeliveredOrder();

    await user.click(await screen.findByRole("button", { name: /request return/i }));
    await user.click(screen.getByRole("button", { name: /submit return/i }));
    expect(await screen.findByText(/at least 10 characters/i)).toBeInTheDocument();

    await user.type(
      screen.getByLabelText(/describe the issue/i),
      "The bag arrived torn and leaking litter.",
    );
    await user.click(screen.getByRole("button", { name: /submit return/i }));

    expect(await screen.findByText(/your return request has been submitted/i)).toBeInTheDocument();
  });
});
