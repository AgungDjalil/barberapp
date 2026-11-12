import { useRouteError } from "react-router";
import { Button } from "@/components/ui/button";

/** Shown when a page fails to load or render (for example, a chunk failed to download). */
export function RouteError() {
  const error = useRouteError();
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div role="alert" className="flex max-w-md flex-col items-center gap-3 rounded-lg border bg-surface p-8 text-center">
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="text-sm text-muted-foreground">
          {error instanceof Error ? error.message : "This page couldn't load."}
        </p>
        <Button onClick={() => window.location.reload()}>Reload</Button>
      </div>
    </main>
  );
}
