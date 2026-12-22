/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.zohoecommerce.in" },
      { protocol: "https", hostname: "**.zohoecommerce.com" },
      { protocol: "https", hostname: "**.zohostore.com" },
      { protocol: "https", hostname: "**.zohostore.in" },
      { protocol: "https", hostname: "**.zohostatic.com" },
      { protocol: "https", hostname: "**.zohostatic.in" },
      { protocol: "https", hostname: "commerce.zoho.in" },
      { protocol: "https", hostname: "commerce.zoho.com" },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
