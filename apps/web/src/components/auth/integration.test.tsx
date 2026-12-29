import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listAddresses } from "@/lib/addresses";
import { ApiClientError } from "@/lib/api-client";
import { addressKeys } from "@/lib/query-keys";
import { mockAddresses, mockCustomerUser } from "@/mocks/fixtures";
import { server } from "@/mocks/server";
import { AuthProvider, useAuth } from "./auth-context";
import { RequireAuth } from "./require-auth";

const replaceMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
  usePathname: () => "/account/addresses",
}));

function LogoutTrigger() {
  const { isAuthenticated, logout } = useAuth();
  if (!isAuthenticated) return <span>logged-out</span>;
  return (
    <button type="button" onClick={() => void logout()}>
      Trigger Logout
    </button>
  );
}

describe("Week 3 integration checks", () => {
  beforeEach(() => {
    replaceMock.mockClear();
  });

  it("clears cached addressQueries on logout()", async () => {
    server.use(
      http.get("http://localhost:4000/api/v1/auth/me", () =>
        HttpResponse.json({ success: true, data: mockCustomerUser }),
      ),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(addressKeys.list(), mockAddresses);
    expect(queryClient.getQueryData(addressKeys.list())).toEqual(mockAddresses);

    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <LogoutTrigger />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await user.click(await screen.findByRole("button", { name: "Trigger Logout" }));

    expect(await screen.findByText("logged-out")).toBeInTheDocument();
    expect(queryClient.getQueryData(addressKeys.list())).toBeUndefined();
  });

  it("parses 401, 409, and network failures into errors in addresses.ts", async () => {
    server.use(
      http.get("http://localhost:4000/api/v1/addresses", () =>
        HttpResponse.json(
          {
            success: false,
            error: { code: "CONFLICT", message: "Duplicate address", requestId: "req-409" },
          },
          { status: 409 },
        ),
      ),
    );
    await expect(listAddresses()).rejects.toMatchObject({
      name: "ApiClientError",
      status: 409,
      code: "CONFLICT",
    } satisfies Partial<ApiClientError>);

    server.use(
      http.get("http://localhost:4000/api/v1/addresses", () =>
        HttpResponse.json(
          {
            success: false,
            error: { code: "UNAUTHORIZED", message: "Auth required", requestId: "req-401" },
          },
          { status: 401 },
        ),
      ),
    );
    await expect(listAddresses()).rejects.toMatchObject({
      name: "ApiClientError",
      status: 401,
      code: "UNAUTHORIZED",
    } satisfies Partial<ApiClientError>);

    server.use(http.get("http://localhost:4000/api/v1/addresses", () => HttpResponse.error()));
    await expect(listAddresses()).rejects.toThrow();
  });

  it("redirects unauthenticated users via RequireAuth to /login?next=/account/addresses", async () => {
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

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RequireAuth>
            <span>protected-content</span>
          </RequireAuth>
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/login?next=%2Faccount%2Faddresses");
    });
    expect(screen.queryByText("protected-content")).not.toBeInTheDocument();
  });
});
