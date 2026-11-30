
import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

function s3Origin(): string {
  const endpoint = process.env.S3_ENDPOINT;

  if (process.env.STORAGE_PROVIDER !== "s3") return "";

  if (endpoint) {
    try {
      return new URL(endpoint).origin;
    } catch {
      return "";
    }
  }

  const bucket = process.env.S3_BUCKET;
  const region = process.env.S3_REGION;

  return bucket && region
    ? `https://${bucket}.s3.${region}.amazonaws.com`
    : "";
}

const csp = [
  "default-src 'self'",
  // Next.js App Router injects inline bootstrap scripts.
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${s3Origin()}`.trim(),
  "font-src 'self' data:",
  `connect-src 'self'${isProd ? "" : " ws: wss:"}`,
  `media-src 'self' ${s3Origin()}`.trim(),
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,

  // Keep packages that require Node.js APIs or filesystem access external.
  // @node-rs/argon2 removed: password hashing now uses hash-wasm.
  serverExternalPackages: [
    "pdfkit",
    "exceljs",
    "mongoose",
    "jszip",
    "qrcode",
    "nodemailer",
  ],

  async headers() {
    const headers = [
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
        value: "strict-origin-when-cross-origin",
      },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=(), payment=()",
      },
      {
        key: "Cross-Origin-Opener-Policy",
        value: "same-origin",
      },
    ];

    if (isProd) {
      headers.push({
        key: "Strict-Transport-Security",
        value: "max-age=31536000; includeSubDomains",
      });
    }

    return [
      {
        source: "/:path*",
        headers,
      },
      {
        source: "/((?!api/).*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: csp,
          },
        ],
      },
    ];
  },
};

export default nextConfig;
