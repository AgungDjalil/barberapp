import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import type { Closure } from "@barberbot/shared";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/states";
import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { errorMessage } from "@/lib/errors";
import { showFormError } from "@/lib/form-errors";
import { formatDate } from "@/lib/format";
import { shopDateTimeToIso } from "@/lib/time";
import { barbersApi, useClosures, useCreateClosure, useDeleteClosure } from "./queries";

const formSchema = z
  .object({
    fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a start date"),
    toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick an end date"),
    barberId: z.string(),
    reason: z.string().trim().max(120, "At most 120 characters"),
  })
  .refine((c) => c.toDate >= c.fromDate, {
    message: "The end date must be on or after the start date",
    path: ["toDate"],
  });
type FormValues = z.infer<typeof formSchema>;

function rangeText(from: string, to: string): string {
  const first = formatDate(shopDateTimeToIso(from, "12:00"));
  if (from === to) return first;
  return `${first} – ${formatDate(shopDateTimeToIso(to, "12:00"))}`;
}

function ClosureForm({ onClose }: { onClose: () => void }) {
  const create = useCreateClosure();
  const barbers = barbersApi.useList();
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { fromDate: "", toDate: "", barberId: "", reason: "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await create.mutateAsync({
        fromDate: values.fromDate,
        toDate: values.toDate,
        barberId: values.barberId || undefined,
        reason: values.reason.trim() || undefined,
      });
      toast.success("Closure saved");
      onClose();
    } catch (error) {
      showFormError(error, form.setError, (key) => (key === "toDate" || key === "fromDate" || key === "barberId" || key === "reason" ? key : "_") as keyof FormValues);
    }
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Add closure"
      description="Whole days only, in Asia/Jakarta (WIB)."
      submitLabel="Create closure"
      pending={create.isPending}
      onSubmit={(e) => void onSubmit(e)}
    >
      <Field data-invalid={errors.fromDate ? true : undefined}>
        <FieldLabel htmlFor="closure-from">From</FieldLabel>
        <Input id="closure-from" type="date" aria-label="From" {...form.register("fromDate")} />
        <FieldError errors={[errors.fromDate]} />
      </Field>
      <Field data-invalid={errors.toDate ? true : undefined}>
        <FieldLabel htmlFor="closure-to">To</FieldLabel>
        <Input id="closure-to" type="date" aria-label="To" {...form.register("toDate")} />
        <FieldError errors={[errors.toDate]} />
      </Field>
      <Field>
        <FieldLabel htmlFor="closure-barber">Barber</FieldLabel>
        <Controller
          control={form.control}
          name="barberId"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="closure-barber" aria-label="Barber">
                <SelectValue placeholder="Whole shop" />
              </SelectTrigger>
              <SelectContent>
                {(barbers.data ?? []).map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        <FieldError errors={[errors.barberId]} />
      </Field>
      <Field data-invalid={errors.reason ? true : undefined}>
        <FieldLabel htmlFor="closure-reason">Reason</FieldLabel>
        <Input id="closure-reason" placeholder="e.g. Public holiday" {...form.register("reason")} />
        <FieldError errors={[errors.reason]} />
      </Field>
    </FormDialog>
  );
}

export function ClosuresSection({ canEdit }: { canEdit: boolean }) {
  const closures = useClosures();
  const barbers = barbersApi.useList();
  const remove = useDeleteClosure();
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Closure | null>(null);

  return (
    <section className="min-w-0 xl:mt-0">
      <div className="mb-3 flex items-end justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">Special closures</h2>
          <p className="text-sm text-muted-foreground">Whole shop or one barber, for holidays and leave.</p>
        </div>
        {canEdit ? (
          <Button variant="outline" onClick={() => setAdding(true)}>
            <Plus aria-hidden /> Add closure
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">Only admins can change special closures.</p>
        )}
      </div>

      {closures.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading closures…
        </p>
      ) : closures.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(closures.error)}
        </p>
      ) : closures.data.length === 0 ? (
        <EmptyState title="No closures right now." description="Add one for holidays, renovations or leave." />
      ) : (
        <ul className="flex flex-col gap-2">
          {closures.data.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 rounded-lg border bg-surface p-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium tabular-nums">{rangeText(c.fromDate, c.toDate)}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {c.barberId ? (barbers.data ?? []).find((b) => b.id === c.barberId)?.name ?? "Barber" : "Whole shop"}
                  {c.reason ? ` · ${c.reason}` : ""}
                </p>
              </div>
              {canEdit ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Delete closure"
                  onClick={() => setDeleting(c)}
                >
                  <Trash2 aria-hidden />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {adding ? <ClosureForm onClose={() => setAdding(false)} /> : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this closure?"
        description={deleting ? `${rangeText(deleting.fromDate, deleting.toDate)} will be bookable again.` : ""}
        confirmLabel="Delete"
        pending={remove.isPending}
        onConfirm={() => {
          if (!deleting) return;
          void remove
            .mutateAsync(deleting.id)
            .then(() => {
              toast.success("Closure deleted");
              setDeleting(null);
            })
            .catch((error: unknown) => toast.error(errorMessage(error)));
        }}
      />
    </section>
  );
}
