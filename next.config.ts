import type { NextConfig } from "next";

/**
 * Baseline hardening headers for an app that stores letters and personal data.
 *
 * Deliberately NO `X-Frame-Options` / CSP `frame-ancestors`: the product must keep
 * working inside cross-origin preview iframes (see src/lib/auth/cookies.ts), so
 * framing stays allowed and session integrity is handled by the cookie policy.
 * HSTS is only emitted in production builds; browsers ignore it over plain HTTP.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  {
    key: "Content-Security-Policy",
    value: "base-uri 'self'; object-src 'none'; form-action 'self' https://checkout.stripe.com; upgrade-insecure-requests",
  },
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
    : []),
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      {
        source: "/scanner",
        headers: [
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
          },
        ],
      },
    ];
  },
  serverExternalPackages: [
    "@napi-rs/canvas",
    "pdfjs-dist",
    "playwright-core",
    "bwip-js",
    "tesseract.js",
    "@tesseract.js-data/nld",
    "@tesseract.js-data/deu",
  ],
  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/tesseract.js/**/*",
      "./node_modules/tesseract.js-core/**/*",
      "./node_modules/wasm-feature-detect/**/*",
      "./node_modules/playwright-core/**/*",
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs", // Server-side PDF extraction and same-origin browser preview worker.
      "./node_modules/pdfjs-dist/standard_fonts/*", // Same-version PDF.js fallback fonts and licences.
      "./node_modules/@tesseract.js-data/nld/4.0.0_best_int/*.traineddata.gz",
      "./node_modules/@tesseract.js-data/deu/4.0.0_best_int/*.traineddata.gz",
    ],
  },
  // Permit the local restricted-preview harness and Arena's proxied preview host
  // for Next development HMR resources; production origins are unchanged.
  allowedDevOrigins: ["127.0.0.1", "*.e2b.app"],
  // Keep the Next.js dev launcher from covering real controls in small-screen E2E runs.
  devIndicators: false,
};

export default nextConfig;
