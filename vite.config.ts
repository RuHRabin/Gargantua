import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * The flight engine and its world are only discovered once the interface has run, which costs a phone two extra
 * round trips. Naming them in the HTML lets the browser fetch everything the first frame needs at once.
 */
function preloadFlight(): Plugin {
  return {
    name: "preload-flight",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(_html, { bundle }) {
        const find = (pattern: RegExp) => Object.keys(bundle ?? {}).filter((file) => pattern.test(file));
        const link = (attrs: Record<string, string | boolean>) => ({ tag: "link", attrs, injectTo: "head" as const });
        return [
          ...find(/(montserrat-latin|space-mono-latin-400).*\.woff2$/).map((file) => link({ rel: "preload", as: "font", type: "font/woff2", href: `./${file}`, crossorigin: true })),
          ...find(/(Engine|assets)-[\w-]+\.js$/).map((file) => link({ rel: "modulepreload", href: `./${file}`, crossorigin: true, fetchpriority: "low" })),
          ...find(/(milkyway|hull|models)-[\w-]+\.(webp|bin)$/).map((file) => link({ rel: "preload", as: "fetch", href: `./${file}`, crossorigin: true, fetchpriority: "low" })),
        ];
      },
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  // assets are emitted as separate, cacheable files (relative paths, because the site is served from ruhrbin.site/Gargantua/).
  // The HTML stays small, so crawlers see the page text quickly instead of 1.3 MB of inlined JavaScript.
  base: "./",
  plugins: [react(), tailwindcss(), preloadFlight()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
