import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getServerEnv } from "@/lib/env";

const COOKIE_NAME = "zc_store_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 days
const globalForSession = globalThis;

function resolveSessionSecret() {
  const { sessionSecret } = getServerEnv();
  if (sessionSecret && sessionSecret.length >= 32) {
    return sessionSecret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "SESSION_SECRET must be configured with at least 32 characters in production."
    );
  }
  if (!globalForSession.__zcStoreFallbackSecret) {
    globalForSession.__zcStoreFallbackSecret = crypto
      .randomBytes(32)
      .toString("hex");
  }
  return globalForSession.__zcStoreFallbackSecret;
}

function deriveKey(secret) {
  return crypto.createHash("sha256").update(secret, "utf8").digest();
}

function encryptPayload(payload, secret) {
  const key = deriveKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const json = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(json, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

function decryptPayload(token, secret) {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const key = deriveKey(secret);
    const iv = Buffer.from(ivB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    const data = Buffer.from(dataB64, "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return JSON.parse(decrypted.toString("utf8"));
  } catch {
    return null;
  }
}

/**
 * Reads and decrypts the current server-side storefront session from httpOnly cookies.
 */
export async function getStoreSession() {
  const secret = resolveSessionSecret();
  const cookieStore = await cookies();
  const raw = cookieStore.get(COOKIE_NAME)?.value;
  return (raw ? decryptPayload(raw, secret) : null) || {};
}

/**
 * Encrypts and persists updated session fields onto a NextResponse (or cookies()).
 */
export function applyStoreSessionCookie(response, sessionData) {
  const secret = resolveSessionSecret();

  const sanitized = {
    cartId: sessionData.cartId || null,
    checkoutId: sessionData.checkoutId || null,
    paymentCheckoutId: sessionData.paymentCheckoutId || null,
    checkoutOrderId: sessionData.checkoutOrderId || null,
    zohoCookieHeader: sessionData.zohoCookieHeader || null,
    zohoCsrfToken: sessionData.zohoCsrfToken || null,
    updatedAt: Date.now(),
  };

  const token = encryptPayload(sanitized, secret);
  response.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}
