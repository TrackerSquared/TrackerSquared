import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { THEMES } from './src/themes/themes.ts'

/**
 * Starts downloading the Dashboard's code from the HTML when the app opens on
 * "/" (the landing page), instead of waiting for the entry script to run and
 * ask for it. Other pages don't fetch it early. It covers the Dashboard chunk
 * and everything it imports that the entry doesn't already preload, such as
 * vendor-charts.
 */
function preloadLandingPage(): Plugin {
  return {
    name: 'preload-landing-page',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle, chunk: entry }) {
        if (!bundle || !entry) return

        const chunks = Object.values(bundle).filter((c) => c.type === 'chunk')
        const byFile = new Map(chunks.map((c) => [c.fileName, c]))
        const page = chunks.find((c) => c.facadeModuleId?.endsWith('/src/pages/Dashboard.tsx'))
        if (!page) throw new Error('preload-landing-page: no chunk for src/pages/Dashboard.tsx')

        // A chunk plus everything it statically imports.
        const withImports = (fileName: string, seen = new Set<string>()) => {
          if (seen.has(fileName)) return seen
          seen.add(fileName)
          for (const dep of byFile.get(fileName)?.imports ?? []) withImports(dep, seen)
          return seen
        }
        const alreadyLoaded = withImports(entry.fileName)
        const scripts = [...withImports(page.fileName)].filter((f) => !alreadyLoaded.has(f))
        const styles = scripts.flatMap((f) => [...(byFile.get(f)?.viteMetadata?.importedCss ?? [])])

        // crossorigin matches the entry's own preloads, so the browser reuses
        // these downloads when the page's dynamic import asks for them.
        const files = JSON.stringify({ scripts, styles })
        return [
          {
            tag: 'script',
            injectTo: 'head',
            children: `(function () {
  if (location.pathname !== "/") return;
  var f = ${files};
  function add(rel, href, as) {
    var l = document.createElement("link");
    l.rel = rel; l.href = "/" + href; l.crossOrigin = "";
    if (as) l.as = as;
    document.head.appendChild(l);
  }
  f.scripts.forEach(function (s) { add("modulepreload", s); });
  f.styles.forEach(function (s) { add("preload", s, "style"); });
})();`,
          },
        ]
      },
    },
  }
}

/**
 * Fills in the theme list the pre-paint script in index.html needs (each
 * theme id and whether it's dark only), so it comes from src/themes/themes.ts
 * rather than a second copy.
 */
function themeList(): Plugin {
  return {
    name: 'theme-list',
    transformIndexHtml(html) {
      const themes = Object.fromEntries(THEMES.map((t) => [t.id, Boolean(t.darkOnly)]))
      if (html.split('__THEMES__').length !== 2) throw new Error('theme-list: index.html needs exactly one __THEMES__')
      return html.replace('__THEMES__', JSON.stringify(themes))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), themeList(), preloadLandingPage()],
  define: {
    // Tells a saved query cache which build wrote it (see src/lib/persistence.ts).
    __BUILD_ID__: JSON.stringify(new Date().toISOString()),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        // Each group also takes in the dependencies of the modules it captures,
        // and a module shared by two groups goes to the one with the higher
        // priority. Keep React above charts: recharts depends on React, and at
        // equal priority (which the old manualChunks function gave every group)
        // React ended up in vendor-charts, so every page loaded recharts.
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/,
              priority: 30,
            },
            { name: 'vendor-network', test: /node_modules[\\/]axios[\\/]/, priority: 20 },
            {
              name: 'vendor-motion',
              test: /node_modules[\\/](motion|framer-motion|motion-dom|motion-utils)[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor-charts',
              test: /node_modules[\\/](recharts|victory-vendor|d3-[a-z-]+)[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  server: {
    // Listen on every interface so the dev server is reachable over Tailscale.
    host: true,
    // Full MagicDNS names (machine.tailnet.ts.net). For the short machine name,
    // set __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS in your shell (Vite reads it).
    allowedHosts: ['.ts.net'],
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/userscripts': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
})
