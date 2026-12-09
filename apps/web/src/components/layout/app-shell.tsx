import { LogOut, Menu, Moon, Search, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useAuth, useCurrentUser } from "@/features/auth/use-auth";
import { CommandPalette } from "@/components/command-palette";
import { getTheme, setTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { BrandMark } from "./brand-mark";
import { NAV_SECTIONS } from "./nav-items";
import { useNavBadges } from "./use-nav-badges";

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const badges = useNavBadges();
  return (
    <nav aria-label="Main" className="flex flex-col gap-6">
      {NAV_SECTIONS.map((section) => (
        <div key={section.label} className="flex flex-col gap-1">
          <p className="px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">{section.label}</p>
          <ul className="flex flex-col gap-0.5">
            {section.items.map((item) => {
              const count = item.badge ? badges[item.badge] : 0;
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end ?? false}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        "flex h-9 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors",
                        isActive
                          ? "bg-primary-soft text-accent-foreground"
                          : "text-foreground/80 hover:bg-muted hover:text-foreground",
                      )
                    }
                  >
                    <item.icon className="size-4 shrink-0" aria-hidden />
                    {item.label}
                    {count > 0 && (
                      <Badge variant="secondary" className="ml-auto rounded-full px-2 tabular-nums">
                        {count}
                      </Badge>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function UserBlock() {
  const user = useCurrentUser();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [theme, setThemeState] = useState<Theme>(getTheme);
  const nextTheme: Theme = theme === "dark" ? "light" : "dark";
  return (
    <div className="flex items-center justify-between gap-2 border-t pt-4">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{user.name}</p>
        <Badge variant="secondary" className="mt-1 capitalize">
          {user.role}
        </Badge>
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Switch to ${nextTheme} mode`}
        title={`Switch to ${nextTheme} mode`}
        onClick={() => {
          setTheme(nextTheme);
          setThemeState(nextTheme);
        }}
      >
        {theme === "dark" ? <Sun /> : <Moon />}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Sign out"
        title="Sign out"
        onClick={() => {
          void logout().then(() => navigate("/login", { replace: true }));
        }}
      >
        <LogOut />
      </Button>
    </div>
  );
}

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { waitingHuman } = useNavBadges();

  // Ctrl/⌘ + K opens quick search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Chats waiting for staff show in the tab title, so it works from another tab.
  useEffect(() => {
    document.title = waitingHuman > 0 ? `(${waitingHuman}) BarberBot` : "BarberBot";
    return () => {
      document.title = "BarberBot";
    };
  }, [waitingHuman]);

  return (
    <div className="min-h-dvh bg-background lg:grid lg:grid-cols-[14rem_1fr]">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-surface px-4 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-4 focus:left-4"
      >
        Skip to content
      </a>

      {/* Laptop: fixed sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r bg-surface p-4 lg:flex">
        <BrandMark />
        <Button variant="outline" className="justify-start gap-2 font-normal text-muted-foreground" onClick={() => setPaletteOpen(true)}>
          <Search aria-hidden /> Search
          <kbd className="ml-auto rounded border bg-muted px-1.5 text-xs">Ctrl K</kbd>
        </Button>
        <div className="flex-1 overflow-y-auto">
          <Nav />
        </div>
        <UserBlock />
      </aside>

      {/* Phone and tablet: top bar with a slide-out menu */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-surface px-4 lg:hidden">
        <BrandMark />
        <div className="flex items-center">
        <Button variant="ghost" size="icon" aria-label="Search" onClick={() => setPaletteOpen(true)}>
          <Search />
        </Button>
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Open menu">
              <Menu />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="flex w-72 flex-col gap-6 p-4">
            <SheetHeader className="p-0">
              <SheetTitle asChild>
                <div>
                  <BrandMark />
                </div>
              </SheetTitle>
              <SheetDescription className="sr-only">Main navigation</SheetDescription>
            </SheetHeader>
            <div className="flex-1 overflow-y-auto">
              <Nav onNavigate={() => setMenuOpen(false)} />
            </div>
            <UserBlock />
          </SheetContent>
        </Sheet>
        </div>
      </header>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />

      <main id="main" tabIndex={-1} className="min-w-0 px-4 py-5 outline-none sm:px-6 lg:px-6 lg:py-6">
        <div className="w-full">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
