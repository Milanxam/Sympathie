import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// During local dev we proxy /upload and /uploads to the Go server on :8080 so
// the frontend can use same-origin relative URLs. The websocket connects to
// ws://localhost:8080/ws directly (see src/net.js).
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: [
        "home-mark.webp",
        "paper-texture.webp",
        "favicon-32.png",
        "apple-touch-icon.png",
        "fonts/MelloidaDEMO-ExtraBold.ttf",
      ],
      manifest: {
        name: "Piko",
        short_name: "Piko",
        description: "A party game to guess others' rankings",
        theme_color: "#ece3d0",
        background_color: "#ece3d0",
        display: "standalone",
        orientation: "any",
        start_url: "/",
        scope: "/",
        lang: "en",
        categories: ["games", "entertainment"],
        icons: [
          {
            src: "pwa-192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "pwa-512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "pwa-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        // SPA shell: offline navigations fall back to index.html.
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/ws/, /^\/uploads\//, /^\/auth\//, /^\/library\//, /^\/billing\//, /^\/rating/, /^\/owner\/(login|data|logout)/],
        // Never put API / uploads / websockets in the precache.
        globPatterns: ["**/*.{js,css,html,ico,png,svg,webp,woff2,ttf}"],
        // Link-preview art and the unused paper sheet are not part of play.
        globIgnores: ["**/og-banner.png", "**/paper-background.png", "**/paper-texture.jpg"],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith("/uploads/") ||
              url.pathname.startsWith("/pinterest/") ||
              url.pathname.startsWith("/images/"),
            handler: "NetworkOnly",
          },
          {
            urlPattern: ({ request }) => request.destination === "image",
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "sympathie-images",
              expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 7 },
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      "/upload": "http://localhost:8080",
      "/uploads": "http://localhost:8080",
      "/pinterest": "http://localhost:8080",
      "/images": "http://localhost:8080",
      "/auth": "http://localhost:8080",
      "/library": "http://localhost:8080",
      "/billing": "http://localhost:8080",
      "/features": "http://localhost:8080",
      "/rating": "http://localhost:8080",
      "/owner/login": "http://localhost:8080",
      "/owner/data": "http://localhost:8080",
      "/owner/logout": "http://localhost:8080",
    },
  },
});
