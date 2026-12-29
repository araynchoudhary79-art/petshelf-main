import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth";
import { server } from "@/mocks/server";
import { LocationProvider, PinCheckerModal, StorefrontHeader } from "./index";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

const STORAGE_KEY = "petshelf.storefront.location";

function renderShell() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <LocationProvider>
          <StorefrontHeader />
          <PinCheckerModal />
        </LocationProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe("PinCheckerModal", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("validates invalid PIN format inline without calling the API", async () => {
    const user = userEvent.setup();
    renderShell();

    await user.click(screen.getByRole("button", { name: /change delivery location/i }));
    await user.type(screen.getByLabelText(/delivery pin code/i), "123");
    await user.click(screen.getByRole("button", { name: /check availability/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Enter a valid 6-digit Indian PIN code.",
    );
    expect(screen.getByRole("button", { name: /deliver to jaipur/i })).toBeInTheDocument();
  });

  it("updates location and localStorage for a serviceable Jaipur PIN", async () => {
    const user = userEvent.setup();
    renderShell();

    await user.click(screen.getByRole("button", { name: /change delivery location/i }));
    await user.type(screen.getByLabelText(/delivery pin code/i), "302017");
    await user.click(screen.getByRole("button", { name: /check availability/i }));

    expect(await screen.findByText(/malviya nagar \/ jagatpura/i)).toBeInTheDocument();
    expect(screen.getByText(/cod available/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /jaipur — 302017/i })).toBeInTheDocument();
    });
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}")).toEqual({
      city: "Jaipur",
      pinCode: "302017",
    });
  });

  it("shows unserviceable message and preserves a previously saved PIN", async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ city: "Jaipur", pinCode: "302001" }));
    const user = userEvent.setup();
    renderShell();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /jaipur — 302001/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /jaipur — 302001/i }));
    const input = screen.getByLabelText(/delivery pin code/i);
    await user.clear(input);
    await user.type(input, "110001");
    await user.click(screen.getByRole("button", { name: /check availability/i }));

    expect(await screen.findByText(/not available yet/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /jaipur — 302001/i })).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}")).toEqual({
      city: "Jaipur",
      pinCode: "302001",
    });
  });

  it("clears the saved PIN via Clear PIN action", async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ city: "Jaipur", pinCode: "302020" }));
    const user = userEvent.setup();
    renderShell();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /jaipur — 302020/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /jaipur — 302020/i }));
    await user.click(screen.getByRole("button", { name: /clear pin/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /deliver to jaipur/i })).toBeInTheDocument();
    });
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}")).toEqual({
      city: "Jaipur",
      pinCode: null,
    });
  });

  it("shows a retry action when the serviceability request fails", async () => {
    server.use(
      http.get("http://localhost:4000/api/v1/serviceability/check", () =>
        HttpResponse.json(
          {
            success: false,
            error: {
              code: "INTERNAL_ERROR",
              message: "Service temporarily unavailable",
              requestId: "req-fail",
            },
          },
          { status: 500 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderShell();

    await user.click(screen.getByRole("button", { name: /change delivery location/i }));
    await user.click(screen.getByRole("button", { name: "302017" }));

    expect(await screen.findByText(/service temporarily unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });
});
