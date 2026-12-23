import { Suspense } from "react"
import { createBrowserRouter, RouterProvider, ScrollRestoration, Routes, Route, Navigate, useLocation } from "react-router-dom"
import { MotionConfig, motion } from "motion/react"
import { Navbar } from "./components/layout/Navbar"
import { NavigationPrefetcher } from "./components/layout/NavigationPrefetcher"
import { NavigationTracker } from "./components/layout/NavigationTracker"
import { RootErrorBoundary } from "./components/layout/RootErrorBoundary"
import { SettingsProvider } from "./context/SettingsProvider"
import { NotificationProvider } from "./context/NotificationProvider"
import { NotificationPopupViewport } from "./components/notifications/NotificationPopupViewport"
import { AuthGate } from "./components/auth/AuthGate"
import { LiveEvents } from "./components/layout/LiveEvents"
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

// A new page opens at the top; Back and Forward return to where that page was
// left, once it has rendered. A change to only the query string (tabs,
// filters, ?edit=) must pass preventScrollReset, or it jumps to the top too.
// The pages are matched by AnimatedRoutes' own <Routes> under one catch-all
// route, so the router is only here for its scroll handling.
function AppShell() {
  return (
    <>
      <ScrollRestoration />
      <NavigationTracker />
      <NavigationPrefetcher />
      <Navbar />
      <AnimatedRoutes />
      <NotificationPopupViewport />
    </>
  )
}

const router = createBrowserRouter([{ path: "*", element: <AppShell /> }])

// The sign-in gate sits inside the theme and motion settings, so the sign-in
// screen looks like the app, and outside everything that talks to the server
// (notifications, the router's pages and prefetching), so none of it runs
// while signed out.
function App() {
  return (
    <RootErrorBoundary>
      <SettingsProvider>
        <div className="app-layout min-h-screen bg-well text-fg transition-colors">
          {/* Honour the system's reduced-motion setting for every animation */}
          <MotionConfig reducedMotion="user">
            <AuthGate>
              <LiveEvents />
              <NotificationProvider>
                <RouterProvider router={router} />
              </NotificationProvider>
            </AuthGate>
          </MotionConfig>
        </div>
      </SettingsProvider>
    </RootErrorBoundary>
  )
}

export default App
