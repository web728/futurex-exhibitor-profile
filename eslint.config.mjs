
import {
  defineConfig,
  globalIgnores,
} from "eslint/config";

import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,

  // ============================================
  // PROJECT TYPESCRIPT RULES
  // ============================================

  {
    files: ["**/*.{ts,tsx}"],

    rules: {
      "no-unused-vars": "off",

      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          args: "all",

          argsIgnorePattern: "^_",

          varsIgnorePattern: "^_",

          caughtErrors: "all",

          caughtErrorsIgnorePattern: "^_",

          destructuredArrayIgnorePattern: "^_",

          ignoreRestSiblings: true,
        },
      ],
    },
  },

  // ============================================
  // GENERATED FILES AND DIRECTORIES
  // ============================================

  globalIgnores([
    // Next.js
    ".next/**",
    "out/**",
    "build/**",
    "dist/**",
    "next-env.d.ts",

    // Cloudflare / OpenNext
    ".open-next/**",
    ".wrangler/**",
    "cloudflare-env.d.ts",

    // Dependencies
    "node_modules/**",
    "public/event-tools/vendor/**", // generated third-party QR decoder

    // Test output
    "coverage/**",
    "playwright-report/**",
    "test-results/**",

    // Private application data
    ".data/**",
    "backups/**",

    // TypeScript generated metadata
    "**/*.tsbuildinfo",
  ]),
]);

export default eslintConfig;
