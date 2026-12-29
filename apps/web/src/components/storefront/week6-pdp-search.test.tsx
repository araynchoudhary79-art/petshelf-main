import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth";
import { mockCustomerUser } from "@/mocks/fixtures";
import { server } from "@/mocks/server";
import { LocationProvider } from "./location-context";
import { ProductDetailView } from "./product-detail-view";
import { StorefrontSearchBar } from "./storefront-search-bar";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
  usePathname: () => "/products/royal-canin-maxi-adult-4kg",
}));

function renderPdp() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <LocationProvider>
          <ProductDetailView slug="royal-canin-maxi-adult-4kg" />
        </LocationProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe("PDP Verified Reviews, Return Policy & Wishlist", () => {
  beforeEach(() => {
    pushMock.mockClear();
  });

  it("renders verified reviews and category return policy accordion", async () => {
    server.use(
      http.get("http://localhost:4000/api/v1/products/:id/reviews", ({ params }) =>
        HttpResponse.json({
          success: true,
          data: [
            {
              id: `rev-${String(params.id)}-1`,
              authorName: "Riya Mehta",
              rating: 5,
              comment: "Delivered same day in Malviya Nagar. Sealed pack and fresh stock!",
              verifiedPurchase: true,
              createdAt: "2026-12-12T10:00:00Z",
            },
          ],
          meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
        }),
      ),
    );
    renderPdp();

    expect(await screen.findByText("Riya Mehta")).toBeInTheDocument();
    expect(screen.getAllByText("Verified Purchase").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/7-day return \(unopened & sealed\)/i)).toBeInTheDocument();
  });

  it("redirects unauthenticated user to login when clicking wishlist heart", async () => {
    server.use(
      http.get("http://localhost:4000/api/v1/auth/me", () =>
        HttpResponse.json(
          {
            success: false,
            error: { code: "UNAUTHORIZED", message: "Auth required", requestId: "w-401" },
          },
          { status: 401 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderPdp();

    await screen.findByRole("heading", { name: /royal canin maxi adult/i });
    await user.click(screen.getByRole("button", { name: /add to wishlist/i }));

    expect(pushMock).toHaveBeenCalledWith("/login?next=%2Fproducts%2Froyal-canin-maxi-adult-4kg");
  });

  it("toggles wishlist heart when authenticated", async () => {
    server.use(
      http.get("http://localhost:4000/api/v1/auth/me", () =>
        HttpResponse.json({ success: true, data: mockCustomerUser }),
      ),
      http.post("http://localhost:4000/api/v1/wishlist", () =>
        HttpResponse.json({ success: true, data: { productId: "cat-1" } }, { status: 201 }),
      ),
    );
    const user = userEvent.setup();
    renderPdp();

    await screen.findByRole("heading", { name: /royal canin maxi adult/i });
    const btn = screen.getByRole("button", { name: /add to wishlist/i });
    await user.click(btn);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /remove from wishlist/i })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });
  });
});

describe("StorefrontSearchBar", () => {
  beforeEach(() => {
    pushMock.mockClear();
    window.localStorage.clear();
  });

  it("shows recent searches and navigates on submit", async () => {
    window.localStorage.setItem("petshelf.recent_searches", JSON.stringify(["dog food"]));
    const user = userEvent.setup();
    render(<StorefrontSearchBar />);

    const input = screen.getByRole("searchbox", { name: /search pet products/i });
    await user.click(input);
    expect(screen.getByText("dog food")).toBeInTheDocument();

    await user.type(input, "royal canin{Enter}");
    expect(pushMock).toHaveBeenCalledWith("/search?q=royal%20canin");
    expect(JSON.parse(window.localStorage.getItem("petshelf.recent_searches") ?? "[]")).toContain(
      "royal canin",
    );
  });
});
