import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { UserRole } from "@petshelf/shared-types";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { LocationProvider, StorefrontHeader } from "@/components/storefront";
import { isSafeRedirectPath, RegisterFormSchema } from "@/lib/auth";
import { mockCustomerUser } from "@/mocks/fixtures";
import { server } from "@/mocks/server";
import { AuthProvider, useAuth } from "./auth-context";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

function AuthProbe() {
  const { isAuthenticated, isLoading, user } = useAuth();
  if (isLoading) return <span>loading</span>;
  return <span>{isAuthenticated ? `user:${user?.fullName}` : "guest"}</span>;
}

describe("auth helpers", () => {
  it("validates matching confirmPassword in RegisterFormSchema", () => {
    const result = RegisterFormSchema.safeParse({
      fullName: "Aarav Sharma",
      email: "aarav@example.com",
      password: "Password123!",
      confirmPassword: "DifferentPassword!",
    });
    expect(result.success).toBe(false);
  });

  it("allows only safe internal relative redirect paths", () => {
    expect(isSafeRedirectPath("/account/orders")).toBe("/account/orders");
    expect(isSafeRedirectPath("https://evil.example")).toBe("/");
    expect(isSafeRedirectPath("//evil.example")).toBe("/");
    expect(isSafeRedirectPath(null)).toBe("/");
  });
});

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

describe("AuthProvider", () => {
  it("stays cleanly logged out when /auth/me returns 401 on bootstrap", async () => {
    server.use(
      http.get("http://localhost:4000/api/v1/auth/me", () =>
        HttpResponse.json(
          {
            success: false,
            error: { code: "UNAUTHORIZED", message: "Auth required", requestId: "req-1" },
          },
          { status: 401 },
        ),
      ),
    );

    renderWithProviders(<AuthProbe />);

    expect(await screen.findByText("guest")).toBeInTheDocument();
  });
});

describe("StorefrontHeader role-aware account menu", () => {
  it("shows Sign In link when logged out", async () => {
    renderWithProviders(
      <LocationProvider>
        <StorefrontHeader />
      </LocationProvider>,
    );

    expect(await screen.findByRole("link", { name: /sign in/i })).toHaveAttribute("href", "/login");
  });

  it("shows Seller Portal and Sign Out when logged in as SELLER", async () => {
    server.use(
      http.get("http://localhost:4000/api/v1/auth/me", () =>
        HttpResponse.json({
          success: true,
          data: { ...mockCustomerUser, fullName: "Priya Verma", role: UserRole.SELLER },
        }),
      ),
    );

    const user = userEvent.setup();
    renderWithProviders(
      <LocationProvider>
        <StorefrontHeader />
      </LocationProvider>,
    );

    const menuButton = await screen.findByRole("button", { name: /priya verma/i });
    await user.click(menuButton);

    await waitFor(() => {
      expect(screen.getByRole("menuitem", { name: /seller portal/i })).toHaveAttribute(
        "href",
        "/seller",
      );
      expect(screen.getByRole("menuitem", { name: /sign out/i })).toBeInTheDocument();
    });
  });
});
