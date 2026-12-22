import { getServerEnv, getConfigStatus } from "@/lib/env";

const OAUTH_TIMEOUT_MS = 15_000;

let cachedToken = null;
let cachedExpiresAt = 0;
let inFlightRefresh = null;

/**
 * Invalidates the cached Zoho OAuth access token (e.g. after a 401 response).
 */
export function invalidateAccessToken() {
  cachedToken = null;
  cachedExpiresAt = 0;
}

/**
 * Retrieves a valid Zoho OAuth access token for India DC (accounts.zoho.in),
 * refreshing via refresh_token when missing or near expiry.
 */
export async function getAccessToken({ forceRefresh = false } = {}) {
  const status = getConfigStatus();
  if (!status.hasAdminOAuth) {
    const error = new Error(
      `Missing Zoho OAuth configuration: ${status.missingAdmin.join(", ")}`
    );
    error.code = "ZOHO_CONFIG_MISSING";
    error.status = 503;
    error.isConfigError = true;
    throw error;
  }

  const now = Date.now();
  if (!forceRefresh && cachedToken && now < cachedExpiresAt - 120_000) {
    return cachedToken;
  }

  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    const env = getServerEnv();
    const tokenUrl = `${env.accountsBaseUrl}/oauth/v2/token`;

    const body = new URLSearchParams({
      grant_type: "refresh_token",
      client_id: env.clientId,
      client_secret: env.clientSecret,
      refresh_token: env.refreshToken,
    });

    let response;
    try {
      response = await fetch(tokenUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
        cache: "no-store",
        signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
      });
    } catch (err) {
      invalidateAccessToken();
      if (err?.name === "TimeoutError" || err?.name === "AbortError") {
        const timeoutErr = new Error("Zoho OAuth token request timed out.");
        timeoutErr.code = "ZOHO_TIMEOUT";
        timeoutErr.status = 504;
        throw timeoutErr;
      }
      throw err;
    }

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok || !data?.access_token) {
      invalidateAccessToken();
      const message =
        data?.error ||
        `Failed to refresh Zoho OAuth access token (HTTP ${response.status})`;
      const error = new Error(message);
      error.code = "ZOHO_OAUTH_REFRESH_FAILED";
      error.status = response.status === 401 ? 401 : 502;
      throw error;
    }

    const expiresInSeconds = Number(data.expires_in) || 3600;
    cachedToken = data.access_token;
    cachedExpiresAt = Date.now() + expiresInSeconds * 1000;
    return cachedToken;
  })();

  try {
    return await inFlightRefresh;
  } finally {
    inFlightRefresh = null;
  }
}
