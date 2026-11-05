import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "../ui/Button";

interface Props {
    children: ReactNode;
    fallbackTitle?: string;
    widgetName?: string;
    onReset?: () => void;
}

interface State {
    hasError: boolean;
    error: Error | null;
}

export class WidgetErrorBoundary extends Component<Props, State> {
    constructor(props: Props) {
        super(props);
        this.state = {
            hasError: false,
            error: null,
        };
    }

    static getDerivedStateFromError(error: Error): State {
        return {
            hasError: true,
            error,
        };
    }

    componentDidCatch(error: Error, errorInfo: ErrorInfo) {
        console.error("Widget error boundary caught error:", error, errorInfo);
    }

    handleRetry = () => {
        this.setState({ hasError: false, error: null });
        this.props.onReset?.();
    };

    render() {
        if (this.state.hasError) {
            return (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-900/60 p-6 shadow-xs text-center space-y-3 my-2">
                    <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto text-base font-bold">
                        ⚠
                    </div>
                    <div>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {this.props.widgetName ? `Error loading ${this.props.widgetName}` : (this.props.fallbackTitle || "Failed to render component")}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                            {this.state.error?.message || "An error occurred while displaying this section."}
                        </p>
                    </div>
                    <Button
                        variant="primary"
                        size="sm"
                        onClick={this.handleRetry}
                    >
                        Retry
                    </Button>
                </div>
            );
        }

        return this.props.children;
    }
}

export default WidgetErrorBoundary;
