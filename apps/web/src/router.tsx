import { createBrowserRouter } from "react-router";
import { ComingSoon } from "@/components/coming-soon";
import { AppShell } from "@/components/layout/app-shell";
import { NotFound } from "@/components/not-found";
import { LoginPage } from "@/features/auth/login-page";
import { RequireAuth } from "@/features/auth/require-auth";

export const router = createBrowserRouter(
  [
    { path: "/login", element: <LoginPage /> },
    {
      path: "/",
      element: (
        <RequireAuth>
          <AppShell />
        </RequireAuth>
      ),
      children: [
        { index: true, element: <ComingSoon title="Home" phase={5} /> },
        { path: "conversations", element: <ComingSoon title="Conversations" phase={4} /> },
        { path: "conversations/:id", element: <ComingSoon title="Conversations" phase={4} /> },
        { path: "bookings", element: <ComingSoon title="Bookings" phase={3} /> },
        { path: "services", element: <ComingSoon title="Services" phase={2} /> },
        { path: "barbers", element: <ComingSoon title="Barbers" phase={2} /> },
        { path: "faq", element: <ComingSoon title="FAQ" phase={2} /> },
        { path: "opening-hours", element: <ComingSoon title="Opening hours" phase={2} /> },
        { path: "simulator", element: <ComingSoon title="Simulator" phase={4} /> },
        { path: "*", element: <NotFound /> },
      ],
    },
  ],
  { basename: import.meta.env.BASE_URL },
);
