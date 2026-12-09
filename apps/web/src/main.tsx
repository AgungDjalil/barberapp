import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { USE_MOCKS } from "@/api/config";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/features/auth/auth-context";
import { applyTheme, getTheme } from "@/lib/theme";
import { router } from "@/router";
import "./index.css";

applyTheme(getTheme());

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
  },
});

async function enableMocking(): Promise<void> {
  if (!USE_MOCKS) return;
  const { startMockApi } = await import("@/mocks/browser");
  await startMockApi();
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

void enableMocking().then(() => {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
          <Toaster position="top-right" richColors={false} closeButton />
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
});
