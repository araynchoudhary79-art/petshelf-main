import { formatPaise } from "@petshelf/shared-types";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EmptyState, ErrorState, ProductCard, RatingStars } from "./index";

describe("formatPaise", () => {
  it("formats paise as Indian Rupee currency", () => {
    expect(formatPaise(149900)).toBe("₹1,499");
    expect(formatPaise(0)).toBe("₹0");
  });
});

describe("RatingStars", () => {
  it("renders accessible label with rating and review count", () => {
    render(<RatingStars rating={4.5} reviewCount={128} />);

    expect(
      screen.getByRole("img", { name: "4.5 out of 5 stars from 128 reviews" }),
    ).toBeInTheDocument();
    expect(screen.getByText("(128)")).toBeInTheDocument();
  });
});

describe("ProductCard", () => {
  it("displays selling price, struck-through MRP, and discount percentage", () => {
    render(
      <ProductCard
        product={{
          id: "p1",
          slug: "drools-focus-puppy",
          title: "Drools Focus Puppy Food",
          brandName: "Drools",
          sellerName: "Pink City Pets",
          pricePaise: 150000,
          mrpPaise: 200000,
          rating: 4.5,
          reviewCount: 42,
          badgeLabel: "Jaipur Fast",
        }}
      />,
    );

    expect(screen.getByText("₹1,500")).toBeInTheDocument();
    expect(screen.getByText("₹2,000")).toHaveClass("line-through");
    expect(screen.getByText("25% OFF")).toBeInTheDocument();
    expect(screen.getByText("Jaipur Fast")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/products/drools-focus-puppy");
  });
});

describe("StateFeedback", () => {
  it("invokes EmptyState action callback", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();

    render(
      <EmptyState
        title="No products found"
        description="Try clearing your filters."
        actionLabel="Browse Categories"
        onAction={onAction}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Browse Categories" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("invokes ErrorState retry callback", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();

    render(
      <ErrorState
        title="Failed to load"
        description="Please try again."
        actionLabel="Retry"
        onAction={onAction}
      />,
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});
