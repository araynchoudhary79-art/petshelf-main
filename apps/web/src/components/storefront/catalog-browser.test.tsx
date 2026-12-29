import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildCatalogSearchParams, parseCatalogSearchParams } from "@/lib/catalog";
import { CatalogBrowser } from "./catalog-browser";

const replaceMock = vi.fn();
let currentSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
  usePathname: () => "/species/dog",
  useSearchParams: () => currentSearchParams,
}));

function renderBrowser(locked?: { species?: string; category?: string }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <CatalogBrowser title="Dog Essentials" {...(locked ? { locked } : {})} />
    </QueryClientProvider>,
  );
}

describe("catalog URL query param helpers", () => {
  it("parses and builds filter params accurately (INR <-> paise)", () => {
    const parsed = parseCatalogSearchParams(
      new URLSearchParams(
        "brand=Drools&minPrice=500&maxPrice=2000&inStock=true&sort=rating&page=2",
      ),
      { species: "dog" },
    );

    expect(parsed).toMatchObject({
      species: "dog",
      brand: "Drools",
      minPricePaise: 50000,
      maxPricePaise: 200000,
      inStock: true,
      sort: "rating",
      page: 2,
    });

    const built = buildCatalogSearchParams(parsed, { species: "dog" });
    expect(built.get("species")).toBeNull();
    expect(built.get("brand")).toBe("Drools");
    expect(built.get("minPrice")).toBe("500");
    expect(built.get("maxPrice")).toBe("2000");
    expect(built.get("inStock")).toBe("true");
    expect(built.get("sort")).toBe("rating");
    expect(built.get("page")).toBe("2");
  });
});

describe("CatalogBrowser", () => {
  beforeEach(() => {
    replaceMock.mockClear();
    currentSearchParams = new URLSearchParams();
  });

  it("renders product grid and pagination controls from MSW", async () => {
    renderBrowser();

    expect(await screen.findByText(/royal canin maxi adult/i)).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: /pagination/i })).toBeInTheDocument();
    expect(screen.getByText(/page 1 of 2/i)).toBeInTheDocument();
  });

  it("renders active filter chips and clears all filters", async () => {
    currentSearchParams = new URLSearchParams("brand=Drools&inStock=true");
    const user = userEvent.setup();
    renderBrowser({ species: "dog" });

    expect(await screen.findByText("Brand: Drools")).toBeInTheDocument();
    expect(screen.getAllByText("In stock only").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("button", { name: /filters.*2/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /clear all/i }));
    expect(replaceMock).toHaveBeenCalledWith("/species/dog", { scroll: false });
  });

  it("shows EmptyState when filters return zero results", async () => {
    currentSearchParams = new URLSearchParams("brand=AquaLife");
    renderBrowser({ species: "dog" });

    expect(await screen.findByText(/no matching products/i)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /reset filters/i }).length).toBeGreaterThanOrEqual(
      1,
    );
  });

  it("opens the mobile filter drawer when clicking Filters", async () => {
    const user = userEvent.setup();
    renderBrowser({ species: "dog" });

    await screen.findByText(/royal canin maxi adult/i);
    await user.click(screen.getByRole("button", { name: /^filters$/i }));

    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: /filter products/i })).toBeInTheDocument();
    });
  });
});
