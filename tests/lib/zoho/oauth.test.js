import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAccessToken, invalidateAccessToken } from "@/lib/zoho/oauth";

describe("Zoho OAuth token manager", () => {
  const savedEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    invalidateAccessToken();
    process.env.ZOHO_ORG_ID = "org-1";
    process.env.ZOHO_CLIENT_ID = "client-1";
    process.env.ZOHO_CLIENT_SECRET = "secret-1";
    process.env.ZOHO_REFRESH_TOKEN = "refresh-1";
    process.env.ZOHO_ACCOUNTS_BASE_URL = "https://accounts.zoho.in";
  });

  afterEach(() => {
    process.env = { ...savedEnv };
    global.fetch = originalFetch;
    vi.useRealTimers();
  });

  it("throws 503 ZOHO_CONFIG_MISSING when admin OAuth config is incomplete", async () => {
    delete process.env.ZOHO_REFRESH_TOKEN;
    await expect(getAccessToken()).rejects.toMatchObject({
      code: "ZOHO_CONFIG_MISSING",
      status: 503,
      isConfigError: true,
    });
  });

  it("fetches, caches, and reuses token until near expiry", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T10:00:00Z"));

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ access_token: "tok-1", expires_in: 3600 }),
    });
    global.fetch = fetchMock;

    const tok1 = await getAccessToken();
    expect(tok1).toBe("tok-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://accounts.zoho.in/oauth/v2/token");
    expect(init.method).toBe("POST");
    expect(init.body).toContain("grant_type=refresh_token");
    expect(init.body).toContain("client_id=client-1");

    // Within validity window (50 min later, 10 min > 120s left)
    vi.advanceTimersByTime(50 * 60 * 1000);
    const tok2 = await getAccessToken();
    expect(tok2).toBe("tok-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Within 120s expiry buffer (59 min later, 60s left) -> triggers refresh
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ access_token: "tok-2", expires_in: 3600 }),
    });
    vi.advanceTimersByTime(9 * 60 * 1000);
    const tok3 = await getAccessToken();
    expect(tok3).toBe("tok-2");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("deduplicates concurrent refresh calls via inFlightRefresh", async () => {
    let resolveFetch;
    const fetchMock = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        })
    );
    global.fetch = fetchMock;

    const p1 = getAccessToken();
    const p2 = getAccessToken();
    const p3 = getAccessToken();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolveFetch({
      ok: true,
      status: 200,
      json: async () => ({ access_token: "shared-tok", expires_in: 3600 }),
    });

    await expect(Promise.all([p1, p2, p3])).resolves.toEqual([
      "shared-tok",
      "shared-tok",
      "shared-tok",
    ]);
  });

  it("bypasses cache on forceRefresh and invalidateAccessToken", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ access_token: "tok-a", expires_in: 3600 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ access_token: "tok-b", expires_in: 3600 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ access_token: "tok-c", expires_in: 3600 }),
      });
    global.fetch = fetchMock;

    expect(await getAccessToken()).toBe("tok-a");
    expect(await getAccessToken({ forceRefresh: true })).toBe("tok-b");
    invalidateAccessToken();
    expect(await getAccessToken()).toBe("tok-c");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("throws 401 on 401 upstream response and 502 on other failures or invalid JSON", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ error: "invalid_client" }),
    });
    await expect(getAccessToken()).rejects.toMatchObject({
      message: "invalid_client",
      code: "ZOHO_OAUTH_REFRESH_FAILED",
      status: 401,
    });

    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error("not json");
      },
    });
    await expect(getAccessToken()).rejects.toMatchObject({
      code: "ZOHO_OAUTH_REFRESH_FAILED",
      status: 502,
    });

    const timeoutErr = Object.assign(new Error("The operation timed out."), {
      name: "TimeoutError",
    });
    global.fetch = vi.fn().mockRejectedValueOnce(timeoutErr);
    await expect(getAccessToken()).rejects.toMatchObject({
      code: "ZOHO_TIMEOUT",
      status: 504,
    });
  });
});
