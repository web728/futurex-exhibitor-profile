
import type { NextConfig } from "next";

import {
  initOpenNextCloudflareForDev,
} from "@opennextjs/cloudflare";

const isProd =
  process.env.NODE_ENV === "production";

// ==============================================
// STORAGE ORIGIN
// ==============================================

function s3Origin(): string {
  if (
    process.env.STORAGE_PROVIDER !== "s3"
  ) {
    return "";
  }

  const endpoint =
    process.env.S3_ENDPOINT;

  if (endpoint) {
    try {
      return new URL(endpoint).origin;
    } catch {
      return "";
    }
  }

  const bucket =
    process.env.S3_BUCKET;

  const region =
    process.env.S3_REGION;

  return bucket && region
    ? `https://${bucket}.s3.${region}.amazonaws.com`
    : "";
}

const storageOrigin = s3Origin();

// ==============================================
// CONTENT SECURITY POLICY
// ==============================================

const csp = [
  "default-src 'self'",

  // Required by Next.js App Router bootstrap.
  `script-src 'self' 'unsafe-inline'${
    isProd ? "" : " 'unsafe-eval'"
  }`,

  "style-src 'self' 'unsafe-inline'",

  `img-src 'self' data: blob: ${storageOrigin}`.trim(),

  "font-src 'self' data:",

  `connect-src 'self'${
    isProd ? "" : " ws: wss:"
  }`,

  `media-src 'self' ${storageOrigin}`.trim(),

  "frame-src 'none'",

  "frame-ancestors 'none'",

  "object-src 'none'",

  "base-uri 'self'",

  "form-action 'self'",
].join("; ");

// ==============================================
// NEXT.JS CONFIGURATION
// ==============================================

const nextConfig: NextConfig = {
  poweredByHeader: false,

  reactStrictMode: true,

  // Preserve Node-dependent server packages.
  serverExternalPackages: [
    "pdfkit",
    "exceljs",
    "mongoose",
    "jszip",
    "qrcode",
    "nodemailer",
  ],

  async redirects() {
    return [{ source: "/event-tools/visitor.html", destination: "/visitor", permanent: false }];
  },
  async headers() {
    const securityHeaders = [
      {
        key: "X-Content-Type-Options",
        value: "nosniff",
      },

      {
        key: "X-Frame-Options",
        value: "DENY",
      },

      {
        key: "Referrer-Policy",
        value:
          "strict-origin-when-cross-origin",
      },

      {
        key: "Permissions-Policy",
        value:
          "camera=(), microphone=(), geolocation=(), payment=()",
      },

      {
        key: "Cross-Origin-Opener-Policy",
        value: "same-origin",
      },
    ];

    if (isProd) {
      securityHeaders.push({
        key: "Strict-Transport-Security",
        value:
          "max-age=31536000; includeSubDomains",
      });
    }

    const sensitiveHeaders = [
      {
        key: "Referrer-Policy",
        value: "no-referrer",
      },

      {
        key: "Cache-Control",
        value:
          "private, no-store, max-age=0",
      },
    ];

    return [
      // Global security headers.
      {
        source: "/:path*",
        headers: securityHeaders,
      },

      // Application page CSP.
      {
        source: "/((?!api/).*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: csp,
          },
        ],
      },

      // Embed only our scanner, from our own origin. Other pages keep DENY and frame-src none.
      { source: "/event-tools/scanner.html", headers: [
        { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Content-Security-Policy", value: csp.replace("frame-ancestors 'none'", "frame-ancestors 'self'") },
      ] },
      ...["/portal/visitor-leads/scan", "/admin/visitor-engagement/scan"].map((source) => ({ source, headers: [
        { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
        { key: "Content-Security-Policy", value: csp.replace("frame-src 'none'", "frame-src 'self'") },
      ] })),
      { source: "/visitor/:path*", headers: sensitiveHeaders },
      ...["/", "/login", "/forgot-password", "/api/account-access", "/api/auth/:path*"].map((source) => ({ source, headers: sensitiveHeaders })),
      { source: "/event-tools/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "Cache-Control", value: "no-cache" }] },

      // Sensitive authentication routes.
      {
        source: "/invite/:token",
        headers: sensitiveHeaders,
      },

      {
        source: "/reset-password/:token",
        headers: sensitiveHeaders,
      },

      {
        source: "/account/:path*",
        headers: sensitiveHeaders,
      },

      {
        source: "/admin/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store",
          },
        ],
      },

      {
        source: "/portal/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store",
          },
        ],
      },
    ];
  },
};

export default nextConfig;

// Enable Cloudflare bindings during local development.
if (process.env.NODE_ENV === "development") {
  initOpenNextCloudflareForDev();
}
