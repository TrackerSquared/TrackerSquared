import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import App from './App.tsx'
import { queryClient } from './lib/queryClient.ts'
import { startCachePersistence } from './lib/persistence.ts'
import { migrateStorage } from './utils/storageMigrations.ts'
import { matchRoute, prefetchLink } from './routes.ts'
import { loadUserSettings } from './types/settings.ts'
import { reloadOnStaleBuild } from './utils/staleBuild.ts'

reloadOnStaleBuild()
migrateStorage()

// Dev only: the dynamic import keeps the devtools out of production builds.
const ReactQueryDevtools = import.meta.env.DEV
  ? lazy(() =>
      import('@tanstack/react-query-devtools').then((m) => ({ default: m.ReactQueryDevtools })),
    )
  : null

function render() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
        {ReactQueryDevtools && (
          <Suspense fallback={null}>
            <ReactQueryDevtools initialIsOpen={false} />
          </Suspense>
        )}
      </QueryClientProvider>
    </StrictMode>,
  )
}

// Start downloading the opening page's code now, rather than after the first
// render reaches its lazy boundary. The download then overlaps the cache
// restore and the render instead of following them.
matchRoute(window.location.pathname)?.route.Page.preload().catch(() => {})

// Start the opening page's requests too, so they run alongside its code
// download rather than after it. This waits for the saved cache, so data
// that's still fresh there isn't fetched again. The settings are read the
// way SettingsProvider reads them, as the page picks its default range from them.
function prefetchOpeningPage() {
  prefetchLink(new URL(window.location.href), { queryClient, settings: loadUserSettings() })
}

// Rendering waits for the saved cache, so the first paint shows the last known
// data rather than skeletons. Reading localStorage takes a few milliseconds,
// and a failed restore is discarded, so this never holds the page up.
startCachePersistence(queryClient)
  .then(prefetchOpeningPage, prefetchOpeningPage)
  .then(render, render)
