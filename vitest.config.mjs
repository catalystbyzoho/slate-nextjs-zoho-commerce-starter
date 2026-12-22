import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { transformWithOxc } from "vite";
import react from "@vitejs/plugin-react";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function jsxInAppJsPlugin() {
  return {
    name: "jsx-in-app-js",
    enforce: "pre",
    async transform(code, id) {
      if (/[/\\]src[/\\]app[/\\].*\.js$/.test(id)) {
        const result = await transformWithOxc(code, id, {
          lang: "jsx",
          jsx: { runtime: "automatic" },
        });
        return { code: result.code, map: result.map };
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [
    jsxInAppJsPlugin(),
    react({
      include: [/\.[jt]sx?$/],
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./tests/setup.js"],
    include: ["tests/**/*.test.{js,jsx}"],
    clearMocks: true,
    restoreMocks: true,
  },
});
