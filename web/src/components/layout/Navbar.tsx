import { useState, useEffect, useRef } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { NavButton } from "../../ui/NavButton";
import { NAV_ROOT_STATE } from "../../utils/navigationOrigins";
import { BellIcon, SettingsCogIcon } from "../notifications/NotificationIcons";
import { NotificationDropdown } from "../notifications/NotificationDropdown";
import { useNotification } from "../../context/NotificationContext";
import { XIcon } from "../ui/icons";
import { BrandMark } from "./BrandMark";
import { MobileAccountSection, UserMenu } from "./UserMenu";

export function Navbar() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const { unreadCount } = useNotification();
  const location = useLocation();
  const [prevPath, setPrevPath] = useState(location.pathname);
  const bellButtonRef = useRef<HTMLButtonElement>(null);

  // Close mobile menu whenever navigation occurs
  if (location.pathname !== prevPath) {
    setPrevPath(location.pathname);
    setIsMobileMenuOpen(false);
    setIsNotificationsOpen(false);
  }

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isMobileMenuOpen) setIsMobileMenuOpen(false);
        if (isNotificationsOpen) setIsNotificationsOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMobileMenuOpen, isNotificationsOpen]);

  const navLinks = (
    <>
      <NavButton to="/trackers">
        Trackers
      </NavButton>
      <NavButton to="/datapoints">
        Datapoints
      </NavButton>
      <NavButton to="/automations">
        Automations
      </NavButton>
      <NavButton to="/analytics">
        Analytics
      </NavButton>
      <NavButton to="/targets">
        Targets
      </NavButton>
      <NavButton to="/pathways">
        Pathways
      </NavButton>
    </>
  );

  return (
    <header className="sticky top-0 z-30 w-full border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        
        {/* Left: Brand + Desktop Links */}
        <div className="flex items-center gap-8">
          <Link 
            to="/" 
            state={NAV_ROOT_STATE}
            className="flex items-center gap-2.5 text-slate-900 dark:text-slate-100 font-bold text-lg tracking-tight hover:opacity-85 transition-opacity"
          >
            <BrandMark />
            <span>Tracker Squared</span>
          </Link>

          {/* Desktop Navigation Links */}
          <nav aria-label="Main Navigation" className="hidden md:flex items-center gap-1">
            {navLinks}
          </nav>
        </div>

        {/* Right: Notifications Bell, Settings Cog, Account Menu, Mobile Hamburger */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Notifications Bell with Dropdown */}
          <div className="relative">
            <button
              ref={bellButtonRef}
              type="button"
              onClick={() => setIsNotificationsOpen((prev) => !prev)}
              aria-expanded={isNotificationsOpen}
              aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
              className={`p-2 rounded-xl transition-colors cursor-pointer relative ${
                isNotificationsOpen
                  ? "bg-blue-50 text-blue-600 dark:bg-blue-950/70 dark:text-blue-400"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <BellIcon className="w-5 h-5 sm:w-6 sm:h-6" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 flex items-center justify-center min-w-[16px] h-4 px-1 text-[10px] font-bold text-white bg-rose-500 rounded-full ring-2 ring-white dark:ring-slate-900 shadow-xs">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>

            <NotificationDropdown
              isOpen={isNotificationsOpen}
              onClose={() => setIsNotificationsOpen(false)}
              triggerRef={bellButtonRef}
            />
          </div>

          {/* Settings Cog Button */}
          <NavLink
            to="/settings"
            state={NAV_ROOT_STATE}
            aria-label="Settings"
            title="Settings"
            className={({ isActive }) =>
              `p-2 rounded-xl transition-colors cursor-pointer ${
                isActive
                  ? "bg-blue-50 text-blue-600 dark:bg-blue-950/70 dark:text-blue-400"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              }`
            }
          >
            <SettingsCogIcon className="w-5 h-5 sm:w-6 sm:h-6" />
          </NavLink>

          {/* Account menu; on mobile it's at the foot of the hamburger menu instead */}
          <div className="hidden md:block">
            <UserMenu />
          </div>

          {/* Mobile Hamburger Toggle Button */}
          <div className="flex items-center md:hidden ml-1">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen((prev) => !prev)}
              aria-expanded={isMobileMenuOpen}
              aria-label="Toggle navigation menu"
              className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
            >
              {isMobileMenuOpen ? (
                <XIcon className="w-6 h-6" />
              ) : (
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              )}
            </button>
          </div>
        </div>

      </div>

      {/* Mobile Navigation Drawer Dropdown */}
      {isMobileMenuOpen && (
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 pt-2 pb-4 flex flex-col gap-1 shadow-lg animate-in slide-in-from-top-2 duration-150"
        >
          {navLinks}
          <MobileAccountSection />
        </nav>
      )}
    </header>
  );
}
