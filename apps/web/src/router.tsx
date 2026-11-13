import { createBrowserRouter } from "react-router";
import { AppShell } from "@/components/layout/app-shell";
import { NotFound } from "@/components/not-found";
import { RouteError } from "@/components/route-error";
import { LoginPage } from "@/features/auth/login-page";
import { RequireAuth } from "@/features/auth/require-auth";

// Pages load on demand so the first screen stays small.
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
      errorElement: <RouteError />,
      children: [
        { index: true, lazy: () => import("@/features/home/home-page").then((m) => ({ Component: m.HomePage })) },
        {
          path: "conversations",
          lazy: () => import("@/features/conversations/conversations-page").then((m) => ({ Component: m.ConversationsPage })),
        },
        {
          path: "conversations/:id",
          lazy: () => import("@/features/conversations/conversations-page").then((m) => ({ Component: m.ConversationsPage })),
        },
        { path: "bookings", lazy: () => import("@/features/bookings/bookings-page").then((m) => ({ Component: m.BookingsPage })) },
        { path: "routes", lazy: () => import("@/features/routes/routes-page").then((m) => ({ Component: m.RoutesPage })) },
        { path: "reports", lazy: () => import("@/features/reports/reports-page").then((m) => ({ Component: m.ReportsPage })) },
        { path: "customers", lazy: () => import("@/features/customers/customers-page").then((m) => ({ Component: m.CustomersPage })) },
        {
          path: "customers/:id",
          lazy: () => import("@/features/customers/customer-detail-page").then((m) => ({ Component: m.CustomerDetailPage })),
        },
        { path: "services", lazy: () => import("@/features/catalog/services-page").then((m) => ({ Component: m.ServicesPage })) },
        { path: "barbers", lazy: () => import("@/features/catalog/barbers-page").then((m) => ({ Component: m.BarbersPage })) },
        { path: "faq", lazy: () => import("@/features/catalog/faq-page").then((m) => ({ Component: m.FaqPage })) },
        {
          path: "opening-hours",
          lazy: () => import("@/features/catalog/opening-hours-page").then((m) => ({ Component: m.OpeningHoursPage })),
        },
        { path: "simulator", lazy: () => import("@/features/simulator/simulator-page").then((m) => ({ Component: m.SimulatorPage })) },
        { path: "*", element: <NotFound /> },
      ],
    },
  ],
  { basename: import.meta.env.BASE_URL },
);
