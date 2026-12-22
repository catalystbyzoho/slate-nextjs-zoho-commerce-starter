/**
 * Server-only Zoho Commerce & application configuration helpers.
 * Never import this file from Client Components.
 */

export function getServerEnv() {
  const accountsBaseUrl = (
    process.env.ZOHO_ACCOUNTS_BASE_URL || "https://accounts.zoho.in"
  ).replace(/\/+$/, "");

  const commerceBaseUrl = (
    process.env.ZOHO_COMMERCE_BASE_URL || "https://commerce.zoho.in"
  ).replace(/\/+$/, "");

  return {
    orgId: (process.env.ZOHO_ORG_ID || "").trim(),
    storeDomain: (process.env.ZOHO_STORE_DOMAIN || "")
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/\/+$/, ""),
    currency: (process.env.ZOHO_CURRENCY || "INR").trim().toUpperCase(),
    accountsBaseUrl,
    commerceBaseUrl,
    cdnAssetBase: (process.env.ZOHO_CDN_ASSET_BASE || "")
      .trim()
      .replace(/\/+$/, ""),
    clientId: (process.env.ZOHO_CLIENT_ID || "").trim(),
    clientSecret: (process.env.ZOHO_CLIENT_SECRET || "").trim(),
    refreshToken: (process.env.ZOHO_REFRESH_TOKEN || "").trim(),
    sessionSecret: (process.env.SESSION_SECRET || "").trim(),
  };
}

export function getConfigStatus() {
  const env = getServerEnv();
  const missingAdmin = [];
  if (!env.orgId) missingAdmin.push("ZOHO_ORG_ID");
  if (!env.clientId) missingAdmin.push("ZOHO_CLIENT_ID");
  if (!env.clientSecret) missingAdmin.push("ZOHO_CLIENT_SECRET");
  if (!env.refreshToken) missingAdmin.push("ZOHO_REFRESH_TOKEN");

  const missingStorefront = [];
  if (!env.storeDomain) missingStorefront.push("ZOHO_STORE_DOMAIN");

  const hasConfiguredSessionSecret = Boolean(
    env.sessionSecret && env.sessionSecret.length >= 32
  );

  return {
    hasAdminOAuth: missingAdmin.length === 0,
    hasStorefrontDomain: missingStorefront.length === 0,
    hasSessionSecret: hasConfiguredSessionSecret,
    hasConfiguredSessionSecret,
    missingAdmin,
    missingStorefront,
    missingSession: hasConfiguredSessionSecret ? [] : ["SESSION_SECRET"],
    orgId: env.orgId || null,
    currency: env.currency,
  };
}
