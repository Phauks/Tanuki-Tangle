import { svelte } from "@sveltejs/vite-plugin-svelte";
import { minimal2023Preset } from "@vite-pwa/assets-generator/config";
import { VitePWA } from "vite-plugin-pwa";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite-plus";

/** The page background in src/app.css, used for the app window and icon padding. */
const paperColor = "#efe5d0";

// The name comes from packages/config/app.json, the one place it lives. This file
// reads the JSON directly because Node loads Vite's config, and Node can't load
// @game/config's TypeScript JSON import without an import attribute.
const appConfig = JSON.parse(
  readFileSync(new URL("../../packages/config/app.json", import.meta.url), "utf8"),
) as { displayName: string; shortDescription: string };

/**
 * Which build this is, baked into the client as __BUILD_INFO__ (see
 * src/build-info.ts). The commit comes from Cloudflare's Git builds
 * (WORKERS_CI_COMMIT_SHA), then GitHub Actions (GITHUB_SHA), then local git.
 */
function readBuildInfo() {
  const env = process.env;
  const git = (args: string) => {
    try {
      return execSync(`git ${args}`, { stdio: ["ignore", "pipe", "ignore"] })
        .toString()
        .trim();
    } catch {
      return "";
    }
  };
  const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as {
    version: string;
  };
  return {
    version: pkg.version,
    commit: env.WORKERS_CI_COMMIT_SHA || env.GITHUB_SHA || git("rev-parse HEAD") || null,
    branch:
      env.WORKERS_CI_BRANCH ||
      env.GITHUB_HEAD_REF ||
      env.GITHUB_REF_NAME ||
      git("rev-parse --abbrev-ref HEAD") ||
      null,
    builtAt: new Date().toISOString(),
  };
}

export default defineConfig({
  define: {
    __BUILD_INFO__: JSON.stringify(readBuildInfo()),
  },
  plugins: [
    svelte(),
    // Makes the game installable as an app and playable offline. The plugin
    // writes manifest.webmanifest and a Workbox service worker (sw.js) into dist,
    // and builds every icon from public/icon.svg.
    VitePWA({
      // A new version waits until the player chooses to reload (src/pwa/UpdatePrompt.svelte),
      // so an update never interrupts a game in progress.
      registerType: "prompt",
      injectRegister: false,
      manifest: {
        id: "/",
        name: appConfig.displayName,
        short_name: appConfig.displayName,
        description: appConfig.shortDescription,
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: paperColor,
        theme_color: paperColor,
        lang: "en",
        categories: ["games"],
      },
      pwaAssets: {
        image: "public/icon.svg",
        preset: {
          ...minimal2023Preset,
          maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: paperColor } },
          apple: { ...minimal2023Preset.apple, resizeOptions: { background: paperColor } },
        },
        overrideManifestIcons: true,
        injectThemeColor: true,
      },
      workbox: {
        // Everything the game needs to start offline. Sound and later art files
        // are cached the first time they play instead (see runtimeCaching).
        globPatterns: ["**/*.{js,css,html,svg,png,ico,webp,woff2}"],
        navigateFallback: "/index.html",
        // The match server's API and sockets always go to the network.
        navigateFallbackDenylist: [/^\/api(\/|$)/],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/audio/"),
            handler: "CacheFirst",
            options: {
              cacheName: "audio",
              rangeRequests: true,
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 200 },
            },
          },
        ],
      },
    }),
  ],
  build: { outDir: "dist", emptyOutDir: true },
  server: {
    // The match server runs locally with `npm run dev -w apps/server` (wrangler dev).
    proxy: { "/api": { target: "http://localhost:8787", ws: true } },
  },
});
