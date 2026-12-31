import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      workbox: {
        importScripts: ["/push.js"],
        globPatterns: ["**/*.{js,css,html,svg,png,webmanifest}"],
        navigateFallbackDenylist: [/^\/api\//],
      },
      manifest: {
        name: "个人管理工作台",
        short_name: "工作台",
        lang: "zh-CN",
        theme_color: "#fdf0f4",
        background_color: "#fdf0f4",
        display: "standalone",
        icons: [192, 512].map((size) => ({
          src: "/icon-" + size + ".png",
          sizes: size + "x" + size,
          type: "image/png",
          purpose: "any maskable",
        })),
      },
    }),
  ],
  server: {
    proxy: { "/api": process.env.API_TARGET || "http://127.0.0.1:8011" },
  },
});
