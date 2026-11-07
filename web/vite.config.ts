import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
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
