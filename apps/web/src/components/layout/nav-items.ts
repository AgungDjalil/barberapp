import {
  CalendarDays,
  ChartColumn,
  CircleHelp,
  Clock,
  LayoutDashboard,
  MessagesSquare,
  Route,
  Scissors,
  Smartphone,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  /** Which live count to show next to the label. */
  badge?: "pendingBookings" | "waitingHuman";
}

export const NAV_SECTIONS: { label: string; items: NavItem[] }[] = [
  {
    label: "Daily work",
    items: [
      { to: "/", label: "Home", icon: LayoutDashboard, end: true },
      { to: "/conversations", label: "Conversations", icon: MessagesSquare, badge: "waitingHuman" },
      { to: "/bookings", label: "Bookings", icon: CalendarDays, badge: "pendingBookings" },
      { to: "/routes", label: "Routes", icon: Route },
      { to: "/reports", label: "Reports", icon: ChartColumn },
      { to: "/customers", label: "Customers", icon: UsersRound },
    ],
  },
  {
    label: "Shop setup",
    items: [
      { to: "/services", label: "Services", icon: Scissors },
      { to: "/barbers", label: "Barbers", icon: Users },
      { to: "/faq", label: "FAQ", icon: CircleHelp },
      { to: "/opening-hours", label: "Opening hours", icon: Clock },
    ],
  },
  {
    label: "Try it",
    items: [{ to: "/simulator", label: "Simulator", icon: Smartphone }],
  },
];
