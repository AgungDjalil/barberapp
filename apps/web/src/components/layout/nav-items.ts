import {
  CalendarDays,
  CircleHelp,
  Clock,
  LayoutDashboard,
  MessagesSquare,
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
}

export const NAV_SECTIONS: { label: string; items: NavItem[] }[] = [
  {
    label: "Daily work",
    items: [
      { to: "/", label: "Home", icon: LayoutDashboard, end: true },
      { to: "/conversations", label: "Conversations", icon: MessagesSquare },
      { to: "/bookings", label: "Bookings", icon: CalendarDays },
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
