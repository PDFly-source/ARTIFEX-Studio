import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next";

export default defineConfig([
  globalIgnores([
    ".next/**",
    "out/**",
    "serve/**",
    "node_modules/**",
    "next-env.d.ts",
  ]),
  {
    extends: [...next],
    rules: {
      // The workspace intentionally uses <img> for local SVG/PNG icons inside
      // the static export, where next/image's optimizer is unavailable.
      "@next/next/no-img-element": "off",
    },
  },
]);
