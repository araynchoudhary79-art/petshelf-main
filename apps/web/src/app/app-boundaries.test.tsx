import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ErrorPage from "./error";
import manifest from "./manifest";
import NotFound from "./not-found";

describe("App Router boundaries & PWA manifest", () => {
  it("renders custom NotFound page with Home and Search links", () => {
    render(<NotFound />);

    expect(screen.getByText("Page not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to home/i })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: /search petshelf/i })).toHaveAttribute(
      "href",
      "/search",
    );
  });

  it("renders ErrorPage without leaking stack traces and invokes reset() on Try Again", async () => {
    const user = userEvent.setup();
    const reset = vi.fn();
    const err = Object.assign(new Error("SECRET_DB_STACK_TRACE"), { digest: "dig-12345" });

    render(<ErrorPage error={err} reset={reset} />);

    expect(screen.getByText(/something went wrong/i)).toBeInTheDocument();
    expect(screen.getByText(/dig-12345/)).toBeInTheDocument();
    expect(screen.queryByText(/SECRET_DB_STACK_TRACE/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("returns valid PetShelf PWA manifest metadata", () => {
    const result = manifest();

    expect(result.name).toBe("PetShelf — Jaipur Pet Commerce");
    expect(result.short_name).toBe("PetShelf");
    expect(result.start_url).toBe("/");
    expect(result.display).toBe("standalone");
    expect(result.theme_color).toBe("#0f766e");
    expect(result.icons?.[0]?.src).toBe("/icon.svg");
  });
});
