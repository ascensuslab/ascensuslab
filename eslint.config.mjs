import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Not app code: the designer's handoffs (prototype runtimes) and the agents' change logs.
    "design/**",
    "opus5-changes/**",
    // Frozen history (old docs, reference code, design handoffs).
    "archive/**",
    // Trigger.dev CLI output (`trigger.dev dev` / `deploy` write bundled builds here; gitignored).
    ".trigger/**",
    // Vendored byte for byte (the agency CRM's photo editor + its emoji module, LE1): never edited, never linted.
    "public/vendor/**",
  ]),
]);

export default eslintConfig;
