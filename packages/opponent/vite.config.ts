import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // The strength tests play whole games between levels.
    testTimeout: 120_000,
  },
});
