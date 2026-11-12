import { createBrowserRouter } from "react-router";
import { ComingSoon } from "@/components/coming-soon";
import { AppShell } from "@/components/layout/app-shell";
import { NotFound } from "@/components/not-found";
import { LoginPage } from "@/features/auth/login-page";
import { BookingsPage } from "@/features/bookings/bookings-page";
import { ConversationsPage } from "@/features/conversations/conversations-page";
import { SimulatorPage } from "@/features/simulator/simulator-page";
import { BarbersPage } from "@/features/catalog/barbers-page";
import { FaqPage } from "@/features/catalog/faq-page";
import { OpeningHoursPage } from "@/features/catalog/opening-hours-page";
import { ServicesPage } from "@/features/catalog/services-page";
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
        { path: "conversations", element: <ConversationsPage /> },
        { path: "conversations/:id", element: <ConversationsPage /> },
        { path: "bookings", element: <BookingsPage /> },
        { path: "services", element: <ServicesPage /> },
        { path: "barbers", element: <BarbersPage /> },
        { path: "faq", element: <FaqPage /> },
        { path: "opening-hours", element: <OpeningHoursPage /> },
        { path: "simulator", element: <SimulatorPage /> },
        { path: "*", element: <NotFound /> },
      ],
    },
  ],
  { basename: import.meta.env.BASE_URL },
);
