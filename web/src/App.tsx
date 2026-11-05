import { lazy, Suspense } from "react"
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom"
import { AnimatePresence, MotionConfig, motion } from "motion/react"
import { Navbar } from "./components/layout/Navbar"
import { NavigationTracker } from "./components/layout/NavigationTracker"
import { PageSkeleton } from "./components/layout/PageSkeleton"
import { RootErrorBoundary } from "./components/layout/RootErrorBoundary"
import { SettingsProvider } from "./context/SettingsProvider"
import { NotificationProvider } from "./context/NotificationProvider"

const Dashboard = lazy(() => import("./pages/Dashboard").then((m) => ({ default: m.Dashboard })))
const Trackers = lazy(() => import("./pages/Trackers").then((m) => ({ default: m.Trackers })))
const Datapoints = lazy(() => import("./pages/Datapoints").then((m) => ({ default: m.Datapoints })))
const Analytics = lazy(() => import("./pages/Analytics").then((m) => ({ default: m.Analytics })))
const Automations = lazy(() => import("./pages/Automations").then((m) => ({ default: m.Automations })))
const AddTracker = lazy(() => import("./pages/AddTracker").then((m) => ({ default: m.AddTracker })))
const TrackerDetail = lazy(() => import("./pages/TrackerDetail").then((m) => ({ default: m.TrackerDetail })))
const Targets = lazy(() => import("./pages/Targets").then((m) => ({ default: m.Targets })))
const Pathways = lazy(() => import("./pages/Pathways").then((m) => ({ default: m.Pathways })))
const PathwayRoutes = lazy(() => import("./pages/PathwayRoutes").then((m) => ({ default: m.PathwayRoutes })))
const PathwayJoinable = lazy(() => import("./pages/PathwayJoinable").then((m) => ({ default: m.PathwayJoinable })))
const PathwayBrowse = lazy(() => import("./pages/PathwayBrowse").then((m) => ({ default: m.PathwayBrowse })))
const PathwayTracker = lazy(() => import("./pages/PathwayTracker").then((m) => ({ default: m.PathwayTracker })))
const Settings = lazy(() => import("./pages/Settings").then((m) => ({ default: m.Settings })))
const NotFound = lazy(() => import("./pages/NotFound").then((m) => ({ default: m.NotFound })))

// Fades pages in and out on navigation. Keyed on the path, so query-string
// changes (tabs, ?edit=) don't animate. The old page leaves quickly, then the
// new one rises in; Suspense sits inside so the loading skeleton does too.
function AnimatedRoutes() {
  const location = useLocation()
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: [0.16, 1, 0.3, 1] } }}
        exit={{ opacity: 0, transition: { duration: 0.1 } }}
      >
        <Suspense fallback={<PageSkeleton />}>
          <Routes location={location}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/trackers" element={<Trackers />} />
            <Route path="/trackers/new" element={<AddTracker />} />
            <Route path="/datapoints" element={<Datapoints />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/automations" element={<Automations />} />
            <Route path="/trackers/:slug" element={<TrackerDetail />} />
            <Route path="/targets" element={<Targets />} />
            <Route path="/pathways" element={<Pathways />} />
            <Route path="/pathways/routes" element={<PathwayRoutes />} />
            <Route path="/pathways/joinable" element={<PathwayJoinable />} />
            <Route path="/pathways/browse" element={<PathwayBrowse />} />
            <Route path="/pathways/tracker/:name" element={<PathwayTracker />} />
            <Route path="/logs" element={<Navigate to="/settings?tab=logs" replace />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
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
