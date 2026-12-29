import { describe, expect, it, vi } from "vitest";
import { fetchCurrentSession, logoutSession } from "./auth-session";

describe("auth-session", () => {
  it("unwraps { success: true, data } session envelope on 200", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: { userId: "s-1", role: "SELLER", email: "seller@petshelf.in" },
      }),
    })) as unknown as typeof fetch;

    const session = await fetchCurrentSession(fetchMock, "http://localhost:4000/api/v1");
    expect(session).toEqual({
      userId: "s-1",
      role: "SELLER",
      email: "seller@petshelf.in",
    });
  });

  it("returns null on 401 unauthenticated", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 401,
    })) as unknown as typeof fetch;

    const session = await fetchCurrentSession(fetchMock, "http://localhost:4000/api/v1");
    expect(session).toBeNull();
  });

  it("throws on network or 5xx errors", async () => {
    const serverErr = vi.fn(async () => ({
      ok: false,
      status: 503,
    })) as unknown as typeof fetch;

    await expect(fetchCurrentSession(serverErr, "http://localhost:4000/api/v1")).rejects.toThrow(
      "503",
    );

    const networkErr = vi.fn(async () => {
      throw new Error("Offline");
    }) as unknown as typeof fetch;

    await expect(fetchCurrentSession(networkErr, "http://localhost:4000/api/v1")).rejects.toThrow(
      "Offline",
    );
  });

  it("posts to /auth/logout with CSRF X-Requested-With header on sign out", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200 })) as unknown as typeof fetch;
    await logoutSession(fetchMock, "http://localhost:4000/api/v1");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:4000/api/v1/auth/logout",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        headers: expect.objectContaining({
          "X-Requested-With": "XMLHttpRequest",
        }),
      }),
    );
  });
});
