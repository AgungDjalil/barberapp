import { Lock } from "lucide-react";

export function ReadOnlyNote({ children }: { children: string }) {
  return (
    <p className="mb-4 flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
      <Lock className="size-4 shrink-0" aria-hidden />
      {children}
    </p>
  );
}
