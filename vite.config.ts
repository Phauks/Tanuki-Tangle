// Shared settings for Vite+ (`vp check`, `vp lint`, `vp fmt`) across every
// package. Each package keeps its own vite.config.ts for dev, build and test.
import { defineConfig } from "vite-plus";

export default defineConfig({
  lint: {
    plugins: ["typescript"],
    ignorePatterns: ["**/dist/**", "**/.wrangler/**", "**/worker-configuration.d.ts"],
  },
  fmt: {
    printWidth: 110,
    ignorePatterns: [
      "**/dist/**",
      "**/.wrangler/**",
      "**/worker-configuration.d.ts",
      "apps/server/wrangler.jsonc",
    ],
  },
});
