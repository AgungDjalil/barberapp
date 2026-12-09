import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { EmptyState, ErrorState, LoadingState } from "./states";

/** Renders loading, error, empty or data for a list query. */
export function ListQueryView<T>({
  query,
  loadingLabel,
  loadingLayout,
  empty,
  children,
}: {
  query: UseQueryResult<T[]>;
  loadingLabel: string;
  loadingLayout?: "list" | "grid";
  empty: { title: string; description?: string; action?: ReactNode };
  children: (items: T[]) => ReactNode;
}) {
  if (query.isPending) return <LoadingState label={loadingLabel} layout={loadingLayout} rows={loadingLayout === "grid" ? 6 : undefined} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data.length === 0) return <EmptyState {...empty} />;
  return <>{children(query.data)}</>;
}
