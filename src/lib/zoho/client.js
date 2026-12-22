import { getConfigStatus, getServerEnv } from "@/lib/env";
import { getAccessToken, invalidateAccessToken } from "@/lib/zoho/oauth";

const ZOHO_FETCH_TIMEOUT_MS = 15_000;
const CDN_SNIFF_TIMEOUT_MS = 5_000;
const CDN_FALLBACK_TTL_MS = 60_000;

let resolvedStoreDomainCache = null;
let resolvedCdnBaseCache = null;

async function fetchWithTimeout(url, init = {}, timeoutMs = ZOHO_FETCH_TIMEOUT_MS) {
  try {
    return await fetch(url, {
      ...init,
      signal: init.signal || AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      throw new ZohoApiError("Zoho Commerce request timed out.", {
        status: 504,
        code: "ZOHO_TIMEOUT",
      });
    }
    throw err;
  }
}

export class ZohoApiError extends Error {
  constructor(
    message,
    {
      status = 500,
      code = "ZOHO_API_ERROR",
      isConfigError = false,
      clearedSession = null,
    } = {}
  ) {
    super(message);
    this.name = "ZohoApiError";
    this.status = status;
    this.code = code;
    this.isConfigError = isConfigError;
    this.clearedSession = clearedSession;
  }
}

export function redactId(id) {
  if (!id || typeof id !== "string") return "none";
  if (id.length <= 16) return `${id.slice(0, 4)}... (len=${id.length})`;
  return `${id.slice(0, 10)}...${id.slice(-6)} (len=${id.length})`;
}

export function getCookieNames(cookieStr) {
  if (!cookieStr || typeof cookieStr !== "string") return [];
  return cookieStr
    .split(";")
    .map((pair) => pair.split("=")[0]?.trim())
    .filter(Boolean);
}

export function isInvalidCartError(error) {
  const code = String(error?.code || "").trim();
  if (code === "253916" || code === "107401" || code === "2" || code === "CART_NOT_FOUND") {
    return true;
  }
  const msg = String(error?.message || "");
  return (
    /cart does not exist/i.test(msg) ||
    /invalid value passed for (cart_id|checkout_id)/i.test(msg)
  );
}

export function logZohoCartDebug(level, event, details = {}) {
  const payload = { event, ...details };
  if (level === "error") {
    console.error("[ZohoCart]", JSON.stringify(payload));
  } else if (level === "warn") {
    console.warn("[ZohoCart]", JSON.stringify(payload));
  } else if (process.env.NODE_ENV !== "production") {
    console.info("[ZohoCart]", JSON.stringify(payload));
  }
}

function parseSetCookieHeaders(headers) {
  const rawList =
    typeof headers.getSetCookie === "function" ? headers.getSetCookie() : [];
  const cookieMap = {};
  for (const raw of rawList) {
    const firstSegment = raw.split(";")[0];
    const eqIndex = firstSegment.indexOf("=");
    if (eqIndex > 0) {
      const name = firstSegment.slice(0, eqIndex).trim();
      const value = firstSegment.slice(eqIndex + 1).trim();
      if (name) cookieMap[name] = value;
    }
  }
  return cookieMap;
}

function parseCookieString(cookieStr) {
  const map = {};
  if (!cookieStr) return map;
  for (const pair of cookieStr.split(";")) {
    const idx = pair.indexOf("=");
    if (idx > 0) {
      const name = pair.slice(0, idx).trim();
      const value = pair.slice(idx + 1).trim();
      if (name) map[name] = value;
    }
  }
  return map;
}

function serializeCookies(cookieMap) {
  return Object.entries(cookieMap)
    .filter(([, val]) => val !== undefined && val !== null && val !== "")
    .map(([name, val]) => `${name}=${val}`)
    .join("; ");
}

async function parseJsonSafe(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { rawText: text };
  }
}

function checkZohoResponseErrors(response, data) {
  if (!response.ok) {
    const msg =
      data?.message ||
      data?.status_message ||
      data?.error ||
      `Zoho Commerce request failed with HTTP ${response.status}`;
    throw new ZohoApiError(msg, {
      status: response.status >= 400 && response.status < 500 ? response.status : 502,
      code: String(data?.code || data?.status_code || response.status),
    });
  }

  // Zoho Admin API & Checkout v2 use numeric `code: 0`; Storefront v1 uses `status_code: "0"`.
  if (data && typeof data === "object") {
    if (typeof data.code === "number" && data.code !== 0) {
      throw new ZohoApiError(
        data.error?.message || data.message || "Zoho Commerce API returned an error.",
        {
          status: 400,
          code: String(data.error?.code || data.code),
        }
      );
    }
    if (
      data.status_code !== undefined &&
      String(data.status_code) !== "0" &&
      data.status_code !== ""
    ) {
      throw new ZohoApiError(
        data.error?.message ||
          data.message ||
          data.developer_message ||
          data.status_message ||
          "Zoho Storefront API returned an error.",
        {
          status: 400,
          code: String(data.error?.code || data.status_code),
        }
      );
    }
  }
}

/**
 * Resolves the store's published domain (`domain-name` header) from ZOHO_STORE_DOMAIN
 * or by querying Zoho's Get All Stores endpoint when Admin OAuth is configured.
 */
export async function resolveStoreDomain() {
  const env = getServerEnv();
  if (env.storeDomain) {
    return env.storeDomain;
  }

  if (resolvedStoreDomainCache) {
    return resolvedStoreDomainCache;
  }

  const configStatus = getConfigStatus();
  if (configStatus.hasAdminOAuth) {
    try {
      const sitesData = await zohoAdminFetch("/zs-site/api/v1/index/sites");
      const sites = sitesData?.my_sites || sitesData?.sites || [];
      const matched = sites[0];
      const domain = (matched?.primary_domain || matched?.domain_name || "")
        .replace(/^https?:\/\//i, "")
        .replace(/\/+$/, "");
      if (domain) {
        resolvedStoreDomainCache = domain;
        return domain;
      }
    } catch {
      // Fall through to explicit configuration error below.
    }
  }

  throw new ZohoApiError(
    "ZOHO_STORE_DOMAIN is not configured. Add your published Zoho Commerce domain to .env.local.",
    { status: 503, code: "ZOHO_DOMAIN_MISSING", isConfigError: true }
  );
}

/**
 * Resolves and caches the Zoho Commerce CDN asset base URL (e.g. `https://lyra.zohoecommerce.com/<org_id>`)
 * from explicit config, the published storefront HTML, or Zoho's default CDN host so product/variant
 * document images still load even when the hosted Zoho storefront returns 503/blocked.
 */
export async function resolveCdnAssetBase() {
  if (
    resolvedCdnBaseCache &&
    (resolvedCdnBaseCache.expiresAt === null ||
      Date.now() < resolvedCdnBaseCache.expiresAt)
  ) {
    return resolvedCdnBaseCache.value;
  }

  const env = getServerEnv();
  if (env.cdnAssetBase) {
    resolvedCdnBaseCache = { value: env.cdnAssetBase, expiresAt: null };
    return env.cdnAssetBase;
  }

  if (!env.orgId) {
    return "";
  }

  let storeDomain = "";
  try {
    storeDomain = await resolveStoreDomain();
  } catch {
    storeDomain = "";
  }

  if (storeDomain) {
    try {
      const res = await fetchWithTimeout(
        `https://${storeDomain}/`,
        { cache: "no-store" },
        CDN_SNIFF_TIMEOUT_MS
      );
      if (res.ok) {
        const html = await res.text();
        const pattern = new RegExp(
          `https://[a-z0-9.-]+/${env.orgId}(?=/(?:product-images|variant-images|assets)/)`,
          "i"
        );
        const match = html.match(pattern);
        if (match?.[0]) {
          resolvedCdnBaseCache = { value: match[0], expiresAt: null };
          return match[0];
        }
      }
    } catch {
      // Fall back to default Zoho Commerce CDN base briefly below.
    }
  }

  const fallback = `https://lyra.zohoecommerce.com/${env.orgId}`;
  resolvedCdnBaseCache = {
    value: fallback,
    expiresAt: Date.now() + CDN_FALLBACK_TTL_MS,
  };
  return fallback;
}

/**
 * Executes an authenticated server-side request against Zoho Commerce Admin APIs
 * (`/store/api/v1/*` or `/zs-site/api/v1/*`) with automatic 401 refresh retry.
 */
export async function zohoAdminFetch(path, options = {}) {
  const env = getServerEnv();
  const status = getConfigStatus();
  if (!status.hasAdminOAuth) {
    throw new ZohoApiError(
      `Missing Zoho Admin OAuth credentials: ${status.missingAdmin.join(", ")}`,
      { status: 503, code: "ZOHO_CONFIG_MISSING", isConfigError: true }
    );
  }

  const execute = async (forceRefresh = false) => {
    const token = await getAccessToken({ forceRefresh });
    const headers = new Headers(options.headers || {});
    headers.set("Authorization", `Zoho-oauthtoken ${token}`);
    headers.set("X-com-zoho-store-organizationid", env.orgId);
    if (options.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const url = `${env.commerceBaseUrl}${path}`;
    const response = await fetchWithTimeout(
      url,
      {
        method: options.method || "GET",
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
        cache: options.cache || "no-store",
        signal: options.signal,
      },
      options.timeoutMs
    );

    return response;
  };

  let response = await execute(false);
  if (response.status === 401) {
    invalidateAccessToken();
    response = await execute(true);
  }

  const data = await parseJsonSafe(response);
  checkZohoResponseErrors(response, data);
  return data;
}

/**
 * Executes a request against Zoho Commerce Storefront APIs (`/storefront/api/v1/*` or `/v2/*`),
 * forwarding session cookies and returning updated session cookies/CSRF tokens.
 */
export async function zohoStorefrontFetch(path, options = {}) {
  const env = getServerEnv();
  const storeDomain = await resolveStoreDomain();

  const headers = new Headers(options.headers || {});
  headers.set("domain-name", storeDomain);

  const mergedCookies = parseCookieString(options.cookieHeader || "");
  const effectiveCsrf =
    mergedCookies.csrfc || mergedCookies.csrfp || options.csrfToken || null;
  if (effectiveCsrf) {
    headers.set("X-ZCSRF-TOKEN", `csrfp=${effectiveCsrf}`);
  }

  const cookieStr = serializeCookies(mergedCookies);
  if (cookieStr) {
    headers.set("Cookie", cookieStr);
  }

  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const baseUrl = options.useStoreDomainBase
    ? `https://${storeDomain}`
    : env.commerceBaseUrl;
  const url = `${baseUrl}${path}`;

  const response = await fetchWithTimeout(
    url,
    {
      method: options.method || "GET",
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: options.cache || "no-store",
      signal: options.signal,
    },
    options.timeoutMs
  );

  const newCookies = parseSetCookieHeaders(response.headers);
  const updatedCookieMap = { ...mergedCookies, ...newCookies };
  const data = await parseJsonSafe(response);
  checkZohoResponseErrors(response, data);

  return {
    data,
    storeDomain,
    cookieHeader: serializeCookies(updatedCookieMap),
    csrfToken:
      updatedCookieMap.csrfc ||
      updatedCookieMap.csrfp ||
      options.csrfToken ||
      null,
  };
}
