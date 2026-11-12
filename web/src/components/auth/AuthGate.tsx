import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { queries } from "../../api/queries";
import { getApiErrorMessage } from "../../api/client";
import { useAuthState } from "../../lib/authState";
import { APP_NAME, BrandMark } from "../layout/BrandMark";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";
import { LoginForm } from "./LoginForm";
import { SetupForm } from "./SetupForm";

/**
 * Shows the app while signed in, and the sign-in screen in its place once the
 * server says the session has ended. There's no /login route: the URL stays
 * as it was, so signing in carries on with the page that was asked for.
 *
 * The app renders straight away, without asking the server first, so the
 * saved cache paints at once; the first 401 from any request switches to the
 * sign-in screen (see authState.ts). Swapping the app out unmounts it, which
 * stops its queries, prefetching and notification stream until sign-in.
 */
export function AuthGate({ children }: { children: ReactNode }) {
    const state = useAuthState();
    return state === "authed" ? children : <SignInScreen />;
}

function SignInScreen() {
    const status = useQuery(queries.auth.status());
    // Set when setup hands over to signing in, with a note saying why.
    const [handover, setHandover] = useState<{ username: string; message: string } | null>(null);

    useEffect(() => {
        document.title = `Sign in · ${APP_NAME}`;
    }, []);

    return (
        <main className="min-h-screen flex items-center justify-center px-4 py-12">
            <div className="w-full max-w-sm space-y-6">
                <div className="flex flex-col items-center gap-3">
                    <BrandMark size="lg" />
                    <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">Tracker Squared</h1>
                </div>

                <Card className="p-6">
                    {handover ? (
                        <LoginForm initialUsername={handover.username} notice={<Alert tone="info">{handover.message}</Alert>} />
                    ) : status.isPending ? (
                        <div className="space-y-4" aria-busy>
                            <Skeleton className="h-5 w-24" />
                            <Skeleton className="h-9 w-full" />
                            <Skeleton className="h-9 w-full" />
                            <Skeleton className="h-9 w-full" />
                        </div>
                    ) : status.isError ? (
                        <Alert
                            tone="error"
                            title="Can't reach the server"
                            action={
                                <Button size="sm" onClick={() => status.refetch()} busy={status.isFetching}>
                                    Retry
                                </Button>
                            }
                        >
                            {getApiErrorMessage(status.error)}
                        </Alert>
                    ) : status.data.setup_required ? (
                        <SetupForm onUseLogin={(username, message) => setHandover({ username, message })} />
                    ) : (
                        <LoginForm />
                    )}
                </Card>
            </div>
        </main>
    );
}
