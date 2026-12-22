# Zoho Commerce Storefront

This Next.js storefront connects to a Zoho Commerce development store for catalog browsing, cart, checkout, and order confirmation. Choose the Accounts and Commerce endpoints for your store’s data center. Copy `.env.example` and supply store and OAuth settings server-side.

## Quick Start

Use the latest **Node.js 22** release and a Zoho Commerce development store.

```bash
git clone https://github.com/catalystbyzoho/slate-nextjs-zoho-commerce-starter.git
cd slate-nextjs-zoho-commerce-starter
npm ci
cp .env.example .env.local
npm run dev
```

Configure `.env.local` (server-only, never prefix with `NEXT_PUBLIC_`):
- **Required:** `ZOHO_ORG_ID`, `ZOHO_STORE_DOMAIN`, `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN`. The refresh token needs `ZohoCommerce.items.READ` for [products](https://www.zoho.com/commerce/api/list-all-products.html) and [categories](https://www.zoho.com/commerce/api/list-all-categories.html), and `ZohoCommerce.salesorders.READ` for [order confirmation](https://www.zoho.com/commerce/api/retrieve-sales-order.html).
- **Data center:** `ZOHO_ACCOUNTS_BASE_URL` and `ZOHO_COMMERCE_BASE_URL` default to `https://accounts.zoho.in` and `https://commerce.zoho.in` (India). For a store in another data center, set both endpoints to match the store and issue your OAuth credentials in that data center.
- **Store overrides:** `ZOHO_CURRENCY` defaults to `INR`. Set `ZOHO_CDN_ASSET_BASE` only if you need to override the auto-detected CDN base.
- **Customer Session (`SESSION_SECRET`):** 32+ char high-entropy secret (e.g. `openssl rand -hex 32`). Required in hosted production; local dev uses an ephemeral fallback if omitted. Encrypts `zc_store_session` (`httpOnly`, `AES-256-GCM`) to bind cart, checkout, and order confirmation ownership.

## Verification & Test Orders

- **Config Check (`GET /api/health`):** Returns HTTP `200` with `ok: false` when provider credentials or `SESSION_SECRET` are missing. This verifies configuration shape only, not live Zoho connectivity.
- **Live Store & Test Orders:** After configuring development store credentials and `SESSION_SECRET`, verify real catalog browsing (`/products`), cart (`/cart`), checkout (`/checkout` via SecurePay or COD), and session-bound order confirmation (`/checkout/success` and `/api/checkout/verify-order`) using test data.
- **Checks:** `npm run lint`, `npm test`, `npm run build`. The production build fetches Google Fonts.

## Deployment (Catalyst Slate)

Connect your repository in Catalyst Console → **Slate**. Use Node.js 22, `npm ci`, `npm run build`, and `npm run start`. Configure the provider credentials and the same `SESSION_SECRET` on every instance, enable HTTPS, and confirm `/api/health` returns `ok: true`. That result only checks configuration; it does not confirm OAuth scopes or provider connectivity.

## Before Going Live

- With a development store, confirm that the documented OAuth scopes support catalog and order reads. Test both COD and SecurePay. A receipt shows order details only when Zoho returns the matching order or checkout identifier; if SecurePay cannot supply that association, the page shows a generic checkout return. Verify that a separate browser session cannot see the details.
- Store OAuth credentials and `SESSION_SECRET` only in server-side settings. Never commit `.env.local`, `.catalystrc`, or `catalyst.json`; the tracked `.catalyst/slate-config.toml` contains shared build settings. See the [security policy](SECURITY.md).

## License

This template is licensed under the Apache License 2.0. See [LICENSE](LICENSE).
