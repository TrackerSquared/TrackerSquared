import { Suspense } from "react"
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom"
import { MotionConfig, motion } from "motion/react"
import { Navbar } from "./components/layout/Navbar"
import { NavigationPrefetcher } from "./components/layout/NavigationPrefetcher"
import { NavigationTracker } from "./components/layout/NavigationTracker"
import { RootErrorBoundary } from "./components/layout/RootErrorBoundary"
import { SettingsProvider } from "./context/SettingsProvider"
import { NotificationProvider } from "./context/NotificationProvider"
import { NotFoundPage, ROUTES } from "./routes"

// Navigation runs in a transition (React Router does this), so while the next
// page's code is still downloading the current page stays on screen instead
// of being swapped out. Only the very first load can wait on a page's code
// (main.tsx starts that download early), and then the fallback is empty: a
// generic skeleton would look like none of the pages, and the page draws its
// own shell the moment it arrives. Pages fade in, keyed on the path so
// query-string changes (tabs, ?edit=) don't animate; there's no exit
// animation, so the next page never waits for the last one to leave.
function AnimatedRoutes() {
  const location = useLocation()
  return (
    <Suspense fallback={null}>
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: [0.16, 1, 0.3, 1] } }}
      >
        <Routes location={location}>
          {ROUTES.map(({ path, Page }) => (
            <Route key={path} path={path} element={<Page />} />
          ))}
          <Route path="/logs" element={<Navigate to="/settings?tab=logs" replace />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </motion.div>
    </Suspense>
  )
}

function App() {
  return (
    <RootErrorBoundary>
      <SettingsProvider>
        <NotificationProvider>
          <div className="app-layout min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
            {/* Honour the system's reduced-motion setting for every animation */}
            <MotionConfig reducedMotion="user">
              <BrowserRouter>
                <NavigationTracker />
                <NavigationPrefetcher />
                <Navbar />
                <AnimatedRoutes />
              </BrowserRouter>
            </MotionConfig>
          </div>
        </NotificationProvider>
      </SettingsProvider>
    </RootErrorBoundary>
  )
}

export default App
