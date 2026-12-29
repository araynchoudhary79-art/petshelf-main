import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth";
import { AddressFormSchema } from "@/lib/addresses";
import { apiClient } from "@/lib/api-client";
import { mockAddresses, mockCustomerUser } from "@/mocks/fixtures";
import { server } from "@/mocks/server";
import AddressesPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/account/addresses",
}));

function renderAddresses() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AddressesPage />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe("AddressFormSchema", () => {
  it("rejects invalid Indian mobile number and PIN code", () => {
    const result = AddressFormSchema.safeParse({
      label: "Home",
      recipientName: "Aarav",
      recipientPhone: "12345",
      line1: "14 Malviya Nagar",
      pincode: "123",
    });
    expect(result.success).toBe(false);
  });
});

describe("AddressesPage", () => {
  beforeEach(() => {
    apiClient.setAccessToken("mock-token");
    server.use(
      http.get("http://localhost:4000/api/v1/auth/me", () =>
        HttpResponse.json({ success: true, data: mockCustomerUser }),
      ),
    );
  });

  it("renders saved addresses with Default badge", async () => {
    renderAddresses();

    expect(await screen.findByText("14 Malviya Nagar")).toBeInTheDocument();
    expect(screen.getByText("Default")).toBeInTheDocument();
  });

  it("adds a new address after checking Jaipur PIN serviceability", async () => {
    const user = userEvent.setup();
    renderAddresses();

    await screen.findByText("14 Malviya Nagar");
    await user.click(screen.getByRole("button", { name: /add address/i }));

    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/recipient name/i), "Aarav Sharma");
    await user.type(within(dialog).getByLabelText(/mobile number/i), "9876543210");
    await user.type(within(dialog).getByLabelText(/address line 1/i), "22 Vaishali Nagar");
    await user.type(within(dialog).getByLabelText(/pin code/i), "302021");
    await user.click(within(dialog).getByRole("button", { name: /check pin/i }));

    expect(
      await within(dialog).findByText(/vaishali nagar \/ chitrakoot is serviceable/i),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /save address/i }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("deletes an address via confirmation modal", async () => {
    let deleted = false;
    server.use(
      http.get("http://localhost:4000/api/v1/addresses", () =>
        HttpResponse.json({ success: true, data: deleted ? [] : mockAddresses }),
      ),
      http.delete("http://localhost:4000/api/v1/addresses/:id", ({ params }) => {
        deleted = true;
        return HttpResponse.json({
          success: true,
          data: { deleted: true, id: String(params.id) },
        });
      }),
    );

    const user = userEvent.setup();
    renderAddresses();

    await screen.findByText("14 Malviya Nagar");
    await user.click(screen.getByRole("button", { name: /^delete$/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /^delete$/i }));

    expect(await screen.findByText(/no saved addresses yet/i)).toBeInTheDocument();
  });
});
