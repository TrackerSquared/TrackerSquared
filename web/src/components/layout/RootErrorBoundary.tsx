import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "../ui/Button";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class RootErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      error,
      errorInfo: null,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught runtime error caught by RootErrorBoundary:", error, errorInfo);
    this.setState({ errorInfo });
  }

  handleReload = () => {
    window.location.reload();
  };

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    window.location.assign("/");
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-well flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-surface rounded-2xl border border-line shadow-xl p-6 sm:p-8 space-y-6 text-center">
            <div className="w-16 h-16 rounded-2xl bg-danger-soft border border-danger-line flex items-center justify-center mx-auto text-danger-fg shadow-inner">
              <svg
                className="w-8 h-8"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>

            <div className="space-y-2">
              <h1 className="text-xl font-bold text-fg tracking-tight">
                An unexpected application error occurred
              </h1>
              <p className="text-xs text-fg-muted max-w-sm mx-auto leading-relaxed">
                Tracker² encountered an unhandled exception while rendering this view. Your saved
                data and settings remain safe.
              </p>
            </div>

            {this.state.error && (
              <div className="text-left bg-well rounded-xl p-3.5 text-fg-secondary font-mono text-[11px] overflow-x-auto max-h-40 border border-line">
                <span className="text-danger-fg font-bold block mb-1">
                  {this.state.error.name}: {this.state.error.message}
                </span>
                {this.state.error.stack && (
                  <span className="text-fg-muted whitespace-pre-wrap text-[10px]">
                    {this.state.error.stack.split("\n").slice(1, 4).join("\n")}
                  </span>
                )}
              </div>
            )}

            <div className="flex items-center justify-center gap-3 pt-2">
              <Button
                variant="primary"
                onClick={this.handleReload}
              >
                Reload Application
              </Button>
              <Button
                onClick={this.handleReset}
              >
                Return to Dashboard
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
