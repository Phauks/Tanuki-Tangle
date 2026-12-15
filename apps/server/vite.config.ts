import { fileURLToPath } from "node:url";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [cloudflareTest({ wrangler: { configPath: "../../wrangler.jsonc" } })],
  resolve: {
    alias: {
      // The server's tests run on a tiny stand-in game so they test the
      // server, not the rules. The rules have their own tests.
      "@game/rules": fileURLToPath(new URL("./test/stand-in-rules.ts", import.meta.url)),
    },
  },
  test: {
    include: ["test/**/*.test.ts"],
  },
});
