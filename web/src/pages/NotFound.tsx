import { BackLink } from "../components/common/BackLink";
import { buttonClass } from "../components/ui/buttonStyles";
import { usePageTitle } from "../hooks/useBack";

export function NotFound() {
  usePageTitle("Page not found");
  return (
    <main className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-6">
      <div className="max-w-md w-full text-center space-y-6">
        <div className="w-20 h-20 rounded-3xl bg-accent-soft border border-accent-line flex items-center justify-center mx-auto text-accent-fg shadow-sm">
          <span className="text-3xl font-black">404</span>
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-fg tracking-tight">Page Not Found</h1>
          <p className="text-sm text-fg-muted leading-relaxed">
            The page or route you are looking for does not exist or has been relocated.
          </p>
        </div>

        <div>
          <BackLink
            fallback="/"
            className={buttonClass("primary")}
          >
            {(label) => (
              <>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
                Back to {label}
              </>
            )}
          </BackLink>
        </div>
      </div>
    </main>
  );
}
