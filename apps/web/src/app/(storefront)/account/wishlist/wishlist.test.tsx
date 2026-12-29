import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { AuthProvider, useAuth } from "@/components/auth";
import { wishlistKeys } from "@/lib/query-keys";
import { mockCustomerUser } from "@/mocks/fixtures";
import { server } from "@/mocks/server";
import { generateMetadata as generateCategoryMetadata } from "../../category/[slug]/page";
import { generateMetadata as generateProductMetadata } from "../../products/[slug]/page";
import { generateMetadata as generateSpeciesMetadata } from "../../species/[species]/page";
import WishlistPage from "./page";

const MOCK_WISHLIST = [
  {
    id: "w-1",
    productId: "cat-1",
    slug: "royal-canin-maxi-adult-4kg",
    title: "Royal Canin Maxi Adult Dry Dog Food — 4 kg",
    brandName: "Royal Canin",
    sellerName: "Pink City Pets",
    pricePaise: 249900,
    mrpPaise: 299900,
    rating: 4.7,
    reviewCount: 128,
    inStock: true,
  },
];

function LogoutProbe() {
  const { isAuthenticated, logout } = useAuth();
  if (!isAuthenticated) return <span>logged-out</span>;
  return (
    <button type="button" onClick={() => void logout()}>
      Sign out now
    </button>
  );
}

describe("WishlistPage", () => {
  it("renders saved items, removes an item, and shows EmptyState when empty", async () => {
    let items = [...MOCK_WISHLIST];
    server.use(
      http.get("http://localhost:4000/api/v1/wishlist", () =>
        HttpResponse.json({ success: true, data: items }),
      ),
      http.delete("http://localhost:4000/api/v1/wishlist/:productId", ({ params }) => {
        items = items.filter((i) => i.productId !== String(params.productId));
        return HttpResponse.json({
          success: true,
          data: { deleted: true, productId: String(params.productId) },
        });
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <WishlistPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/royal canin maxi adult/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /remove from wishlist/i }));

    expect(await screen.findByText(/your wishlist is empty/i)).toBeInTheDocument();
  });

  it("clears cached wishlist queries on logout()", async () => {
    server.use(
      http.get("http://localhost:4000/api/v1/auth/me", () =>
        HttpResponse.json({ success: true, data: mockCustomerUser }),
      ),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(wishlistKeys.list(), MOCK_WISHLIST);

    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <LogoutProbe />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await user.click(await screen.findByRole("button", { name: "Sign out now" }));
    await waitFor(() => {
      expect(queryClient.getQueryData(wishlistKeys.list())).toBeUndefined();
    });
  });
});

describe("Jaipur SEO generateMetadata", () => {
  it("returns Jaipur-focused OpenGraph metadata for product, species, and category", async () => {
    const productMeta = await generateProductMetadata({
      params: Promise.resolve({ slug: "royal-canin-maxi-adult" }),
    });
    expect(productMeta.title).toContain("Jaipur");
    expect(productMeta.openGraph?.title).toContain("Royal Canin Maxi Adult");

    const speciesMeta = await generateSpeciesMetadata({
      params: Promise.resolve({ species: "dog" }),
    });
    expect(speciesMeta.title).toBe("Dog Food & Supplies in Jaipur | PetShelf");
    expect(speciesMeta.openGraph?.title).toBe("Dog Food & Supplies in Jaipur | PetShelf");

    const categoryMeta = await generateCategoryMetadata({
      params: Promise.resolve({ slug: "grooming" }),
    });
    expect(categoryMeta.title).toBe("Pet Grooming in Jaipur | PetShelf");
    expect(categoryMeta.openGraph?.title).toBe("Pet Grooming in Jaipur | PetShelf");
  });
});
