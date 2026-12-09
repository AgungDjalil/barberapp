import { CornerDownLeft, Search, User } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useCustomers } from "@/features/customers/queries";
import { cn } from "@/lib/utils";
import { NAV_SECTIONS } from "./layout/nav-items";

interface Entry {
  key: string;
  label: string;
  hint: string;
  to: string;
  icon: typeof User;
}

const PAGES: Entry[] = NAV_SECTIONS.flatMap((section) =>
  section.items.map((item) => ({ key: item.to, label: item.label, hint: section.label, to: item.to, icon: item.icon })),
);

/** Ctrl/⌘ + K: jump to a page or a customer. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const term = query.trim();
  const customers = useCustomers({ search: term });

  const entries = useMemo<Entry[]>(() => {
    const lower = term.toLowerCase();
    const pages = PAGES.filter((p) => p.label.toLowerCase().includes(lower));
    const people =
      term.length < 2
        ? []
        : (customers.data ?? []).slice(0, 6).map((c) => ({
            key: `customer-${c.id}`,
            label: c.name,
            hint: c.phone || "Customer",
            to: `/customers/${c.id}`,
            icon: User,
          }));
    return [...pages, ...people];
  }, [term, customers.data]);

  const go = (entry: Entry | undefined) => {
    if (!entry) return;
    onOpenChange(false);
    void navigate(entry.to);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuery("");
        onOpenChange(next);
      }}
    >
      <DialogContent showCloseButton={false} className="top-[20%] translate-y-0 gap-0 p-0 sm:max-w-lg">
        <DialogTitle className="sr-only">Quick search</DialogTitle>
        <DialogDescription className="sr-only">Type to jump to a page or a customer.</DialogDescription>
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls="palette-results"
            aria-activedescendant={entries[active] ? `palette-${entries[active].key}` : undefined}
            aria-label="Search pages and customers"
            placeholder="Search pages and customers…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((i) => Math.min(i + 1, entries.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(entries[active]);
              }
            }}
            className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <ul id="palette-results" role="listbox" className="max-h-80 overflow-y-auto p-1">
          {entries.length === 0 ? (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nothing found.</li>
          ) : (
            entries.map((entry, i) => (
              <li
                key={entry.key}
                id={`palette-${entry.key}`}
                role="option"
                aria-selected={i === active}
                onMouseMove={() => setActive(i)}
                onClick={() => go(entry)}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm",
                  i === active && "bg-primary-soft text-accent-foreground",
                )}
              >
                <entry.icon className="size-4 shrink-0" aria-hidden />
                <span className="flex-1 truncate font-medium">{entry.label}</span>
                <span className="truncate text-xs text-muted-foreground">{entry.hint}</span>
                {i === active ? <CornerDownLeft className="size-3.5 shrink-0" aria-hidden /> : null}
              </li>
            ))
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
