import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth";
import { server } from "@/mocks/server";
import { LocationProvider } from "./location-context";
import { ProductDetailView } from "./product-detail-view";
import { ProductGallery } from "./product-gallery";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/products/royal-canin-maxi-adult-4kg",
}));

function renderPdp(slug: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <LocationProvider>
          <ProductDetailView slug={slug} />
        </LocationProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe("ProductGallery", () => {
  it("switches active image when clicking thumbnail buttons", async () => {
    const user = userEvent.setup();
    render(
      <ProductGallery
        title="Dog Food"
        images={["https://example.com/img1.jpg", "https://example.com/img2.jpg"]}
      />,
    );

    const thumb1 = screen.getByRole("button", { name: /view image 1 of 2/i });
    const thumb2 = screen.getByRole("button", { name: /view image 2 of 2/i });
    expect(thumb1).toHaveAttribute("aria-pressed", "true");
    expect(thumb2).toHaveAttribute("aria-pressed", "false");

    await user.click(thumb2);
    expect(thumb2).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("img", { name: "Dog Food" }).getAttribute("src")).toContain(
      encodeURIComponent("https://example.com/img2.jpg"),
    );
  });
});

describe("ProductDetailView", () => {
  it("updates price, SKU, and disables Add to Cart when switching to an out-of-stock variant", async () => {
    const user = userEvent.setup();
    renderPdp("royal-canin-maxi-adult-4kg");

    expect(
      await screen.findByRole("heading", { name: /royal canin maxi adult/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("₹2,499")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add to cart/i })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: /value pack \(2x\)/i }));
    expect(screen.getByText("₹4,623")).toBeInTheDocument();
    expect(screen.getByText(/sku: cat-1-val/i)).toBeInTheDocument();

    const oosPill = screen.getByRole("button", { name: /jumbo pack/i });
    expect(oosPill).toHaveAttribute("aria-disabled", "true");
    await user.click(oosPill);
    expect(screen.getByRole("button", { name: /^out of stock$/i })).toBeDisabled();
  });

  it("renders not-found EmptyState for a 404 product", async () => {
    server.use(
      http.get("http://localhost:4000/api/v1/catalog/products/missing-item", () =>
        HttpResponse.json(
          {
            success: false,
            error: { code: "NOT_FOUND", message: "Product not found", requestId: "pdp-404" },
          },
          { status: 404 },
        ),
      ),
    );

    renderPdp("missing-item");
    expect(await screen.findByText(/product not found/i)).toBeInTheDocument();
  });
});
