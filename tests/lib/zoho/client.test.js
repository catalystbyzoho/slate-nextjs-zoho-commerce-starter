import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invalidateAccessToken } from "@/lib/zoho/oauth";

describe("Zoho client utilities and fetchers", () => {
  const savedEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.resetModules();
    invalidateAccessToken();
    process.env.ZOHO_ORG_ID = "org-example-1";
    process.env.ZOHO_STORE_DOMAIN = "shop.example.test";
    process.env.ZOHO_CLIENT_ID = "cid";
    process.env.ZOHO_CLIENT_SECRET = "csec";
    process.env.ZOHO_REFRESH_TOKEN = "rtok";
    process.env.ZOHO_ACCOUNTS_BASE_URL = "https://accounts.zoho.in";
    process.env.ZOHO_COMMERCE_BASE_URL = "https://commerce.zoho.in";
  });

  afterEach(() => {
    process.env = { ...savedEnv };
    global.fetch = originalFetch;
  });

  it("redacts IDs and extracts cookie names safely", async () => {
    const { redactId, getCookieNames, isInvalidCartError } = await import(
      "@/lib/zoho/client"
    );

    expect(redactId(null)).toBe("none");
    expect(redactId("")).toBe("none");
    expect(redactId("short123")).toBe("shor... (len=8)");
    expect(redactId("1234567890abcdef123456")).toBe(
      "1234567890...123456 (len=22)"
    );

    expect(getCookieNames(null)).toEqual([]);
    expect(getCookieNames("zcid=abc=123; csrfc=xyz; ; foo=bar")).toEqual([
      "zcid",
      "csrfc",
      "foo",
    ]);

    expect(isInvalidCartError({ code: "253916" })).toBe(true);
    expect(isInvalidCartError({ code: "107401" })).toBe(true);
    expect(isInvalidCartError({ code: 2 })).toBe(true);
    expect(isInvalidCartError({ code: "CART_NOT_FOUND" })).toBe(true);
    expect(isInvalidCartError({ message: "Cart does not exist." })).toBe(true);
    expect(
      isInvalidCartError({ message: "Invalid value passed for checkout_id" })
    ).toBe(true);
    expect(
      isInvalidCartError({ message: "Invalid value passed for cart_id" })
    ).toBe(true);
    expect(isInvalidCartError({ code: "500", message: "Server down" })).toBe(
      false
    );
  });

  it("resolves store domain from env or admin sites API with caching", async () => {
    const { resolveStoreDomain, ZohoApiError } = await import(
      "@/lib/zoho/client"
    );
    expect(await resolveStoreDomain()).toBe("shop.example.test");

    delete process.env.ZOHO_STORE_DOMAIN;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ access_token: "tok", expires_in: 3600 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            code: 0,
            my_sites: [{ primary_domain: "https://derived.example.test/" }],
          }),
      });
    global.fetch = fetchMock;

    expect(await resolveStoreDomain()).toBe("derived.example.test");
    // Second call hits module cache
    expect(await resolveStoreDomain()).toBe("derived.example.test");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Missing both domain and admin credentials throws config error
    vi.resetModules();
    delete process.env.ZOHO_REFRESH_TOKEN;
    const freshClient = await import("@/lib/zoho/client");
    await expect(freshClient.resolveStoreDomain()).rejects.toBeInstanceOf(
      freshClient.ZohoApiError
    );
    await expect(freshClient.resolveStoreDomain()).rejects.toMatchObject({
      status: 503,
      code: "ZOHO_DOMAIN_MISSING",
      isConfigError: true,
    });
    expect(ZohoApiError).toBeDefined();
  });

  it("resolves CDN asset base from env, storefront HTML, or fallback", async () => {
    process.env.ZOHO_CDN_ASSET_BASE = "https://cdn.example.test/org-example-1/";
    let client = await import("@/lib/zoho/client");
    expect(await client.resolveCdnAssetBase()).toBe(
      "https://cdn.example.test/org-example-1"
    );

    vi.resetModules();
    delete process.env.ZOHO_CDN_ASSET_BASE;
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      text: async () =>
        '<img src="https://lyra.zohoecommerce.com/org-example-1/product-images/1-a.jpg">',
    });
    client = await import("@/lib/zoho/client");
    expect(await client.resolveCdnAssetBase()).toBe(
      "https://lyra.zohoecommerce.com/org-example-1"
    );

    vi.resetModules();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T10:00:00Z"));
    global.fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error("blocked"))
      .mockResolvedValueOnce({
        ok: true,
        text: async () =>
          '<img src="https://recovered.zohoecommerce.com/org-example-1/product-images/1-a.jpg">',
      });
    client = await import("@/lib/zoho/client");
    expect(await client.resolveCdnAssetBase()).toBe(
      "https://lyra.zohoecommerce.com/org-example-1"
    );
    // After 60s fallback TTL expires, retries and caches confirmed CDN host
    vi.advanceTimersByTime(61_000);
    expect(await client.resolveCdnAssetBase()).toBe(
      "https://recovered.zohoecommerce.com/org-example-1"
    );
    vi.useRealTimers();

    vi.resetModules();
    delete process.env.ZOHO_ORG_ID;
    client = await import("@/lib/zoho/client");
    expect(await client.resolveCdnAssetBase()).toBe("");
  });

  it("maps TimeoutError to 504 ZOHO_TIMEOUT in fetchers", async () => {
    const { zohoStorefrontFetch } = await import("@/lib/zoho/client");
    global.fetch = vi.fn().mockRejectedValueOnce(
      Object.assign(new Error("timeout"), { name: "TimeoutError" })
    );
    await expect(
      zohoStorefrontFetch("/storefront/api/v1/cart")
    ).rejects.toMatchObject({
      status: 504,
      code: "ZOHO_TIMEOUT",
    });
  });

  it("retries zohoAdminFetch once on 401 and raises ZohoApiError on API errors", async () => {
    const { zohoAdminFetch } = await import("@/lib/zoho/client");
    const fetchMock = vi
      .fn()
      // Initial token
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ access_token: "stale-tok", expires_in: 3600 }),
      })
      // Admin call 401
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => JSON.stringify({ code: 57, message: "Invalid token" }),
      })
      // Refreshed token
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ access_token: "fresh-tok", expires_in: 3600 }),
      })
      // Retry succeeds
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ code: 0, products: [{ id: 1 }] }),
      });
    global.fetch = fetchMock;

    const data = await zohoAdminFetch("/store/api/v1/products");
    expect(data).toEqual({ code: 0, products: [{ id: 1 }] });
    expect(fetchMock).toHaveBeenCalledTimes(4);

    // Numeric non-zero Zoho code throws 400 ZohoApiError
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({ code: 1002, message: "Invalid item" }),
    });
    await expect(zohoAdminFetch("/store/api/v1/products")).rejects.toMatchObject({
      status: 400,
      code: "1002",
      message: "Invalid item",
    });

    // 5xx HTTP maps to 502
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      text: async () => "Upstream maintenance",
    });
    await expect(zohoAdminFetch("/store/api/v1/products")).rejects.toMatchObject({
      status: 502,
      code: "503",
    });
  });

  it("forwards cookies, CSRF headers, merges Set-Cookie, and detects status_code errors in zohoStorefrontFetch", async () => {
    const { zohoStorefrontFetch } = await import("@/lib/zoho/client");
    const headersWithSetCookie = new Headers({ "Content-Type": "application/json" });
    headersWithSetCookie.getSetCookie = () => [
      "zcid=new_cart_cookie; Path=/; HttpOnly",
      "csrfc=new_csrf_token; Path=/",
    ];

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: headersWithSetCookie,
      text: async () => JSON.stringify({ status_code: "0", payload: { ok: true } }),
    });
    global.fetch = fetchMock;

    const res = await zohoStorefrontFetch("/storefront/api/v2/checkout/editpage", {
      method: "GET",
      useStoreDomainBase: true,
      cookieHeader: "zcid=old; extra=1",
      csrfToken: "fallback_csrf",
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://shop.example.test/storefront/api/v2/checkout/editpage"
    );
    expect(init.headers.get("domain-name")).toBe("shop.example.test");
    expect(init.headers.get("X-ZCSRF-TOKEN")).toBe("csrfp=fallback_csrf");
    expect(init.headers.get("Cookie")).toContain("zcid=old");

    expect(res.cookieHeader).toContain("zcid=new_cart_cookie");
    expect(res.cookieHeader).toContain("extra=1");
    expect(res.csrfToken).toBe("new_csrf_token");

    // Storefront status_code error
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers(),
      text: async () =>
        JSON.stringify({
          status_code: "253916",
          developer_message: "Cart does not exist",
        }),
    });
    await expect(
      zohoStorefrontFetch("/storefront/api/v1/cart")
    ).rejects.toMatchObject({
      status: 400,
      code: "253916",
      message: "Cart does not exist",
    });
  });
});
