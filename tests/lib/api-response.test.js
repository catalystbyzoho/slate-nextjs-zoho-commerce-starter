import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: () => undefined })),
}));

import { apiErrorResponse, handleSessionMutation } from "@/lib/api-response";
import { ZohoApiError } from "@/lib/zoho/client";

describe("apiErrorResponse", () => {
  it("formats ZohoApiError with status, code, and isConfigError", async () => {
    const err = new ZohoApiError("Missing credentials", {
      status: 503,
      code: "ZOHO_CONFIG_MISSING",
      isConfigError: true,
    });

    const res = apiErrorResponse(err);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: {
        message: "Configure the Zoho Commerce OAuth settings on the server.",
        code: "ZOHO_CONFIG_MISSING",
        isConfigError: true,
      },
    });
    expect(res.cookies.get("zc_store_session")).toBeUndefined();
  });

  it("defaults ZohoApiError status 0 to 500", async () => {
    const err = new ZohoApiError("Bad state", { status: 0, code: "BAD" });
    const res = apiErrorResponse(err);
    expect(res.status).toBe(500);
  });

  it("returns public messages and codes instead of raw provider or unexpected errors", async () => {
    const res = apiErrorResponse({}, "Fallback failure");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: {
        message: "Fallback failure",
        code: "INTERNAL_ERROR",
        isConfigError: false,
      },
    });

    const custom = Object.assign(new Error("Validation failed"), {
      status: 422,
      code: "UNPROCESSABLE",
    });
    const res2 = apiErrorResponse(custom);
    expect(res2.status).toBe(422);
    expect(await res2.json()).toEqual({
      error: {
        message: "An unexpected error occurred.",
        code: "INTERNAL_ERROR",
        isConfigError: false,
      },
    });
    const upstream = new ZohoApiError("Private provider response", {
      status: 422,
      code: "PROVIDER_DETAILS",
    });
    expect(await apiErrorResponse(upstream, "Could not check out.").json()).toEqual({
      error: {
        message: "Could not check out.",
        code: "ZOHO_API_ERROR",
        isConfigError: false,
      },
    });
  });

  it("persists clearedSession cookie on error response when provided", async () => {
    const err = new ZohoApiError("Cart expired", {
      status: 400,
      code: "253916",
      clearedSession: { cartId: null, checkoutId: null, zohoCookieHeader: "a=b" },
    });

    const res = apiErrorResponse(err);
    expect(res.status).toBe(400);
    const cookie = res.cookies.get("zc_store_session");
    expect(cookie).toBeDefined();
    expect(cookie.value.split(".")).toHaveLength(3);
  });
});

describe("handleSessionMutation", () => {
  it("parses body, reads session, returns JSON, and sets session cookie", async () => {
    const req = new Request("http://localhost/api/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item: "x" }),
    });

    const res = await handleSessionMutation(
      req,
      async (body, session) => ({
        payload: { received: body.item, session },
        sessionUpdates: { cartId: "c_new" },
      }),
      "Failed"
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: "x", session: {} });
    expect(res.cookies.get("zc_store_session")).toBeDefined();
  });

  it("returns 400 INVALID_JSON when request body is malformed JSON", async () => {
    const badReq = new Request("http://localhost/api/test", {
      method: "POST",
      body: "not-json",
    });

    const res = await handleSessionMutation(badReq, async () => ({}), "Bad input");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: {
        message: "Invalid JSON request body.",
        code: "INVALID_JSON",
        isConfigError: false,
      },
    });
  });
});
