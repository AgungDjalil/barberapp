import { zodResolver } from "@hookform/resolvers/zod";
import { barberInputSchema, type Barber, type BarberInput } from "@barberbot/shared";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormDialog } from "@/components/form-dialog";
import { PageHeader } from "@/components/page-header";
import { ListQueryView } from "@/components/query-view";
import { ReadOnlyNote } from "@/components/read-only-note";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { WeeklyHoursEditor } from "@/components/weekly-hours-editor";
import { canManageCatalog } from "@/features/auth/permissions";
import { useCurrentUser } from "@/features/auth/use-auth";
import { errorMessage } from "@/lib/errors";
import { showFormError } from "@/lib/form-errors";
import { dayErrors, defaultWeek, summarizeHours } from "@/lib/hours";
import { barbersApi } from "./queries";

function BarberFormDialog({ barber, onClose }: { barber: Barber | null; onClose: () => void }) {
  const create = barbersApi.useCreate();
  const update = barbersApi.useUpdate();
  const form = useForm<BarberInput>({
    resolver: zodResolver(barberInputSchema),
    defaultValues: barber ? { name: barber.name, hours: barber.hours } : { name: "", hours: defaultWeek() },
  });
  const { errors } = form.formState;
  const pending = create.isPending || update.isPending;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      if (barber) {
        await update.mutateAsync({ id: barber.id, input: values });
        toast.success(`${values.name} updated`);
      } else {
        await create.mutateAsync(values);
        toast.success(`${values.name} added`);
      }
      onClose();
    } catch (error) {
      showFormError(error, form.setError);
    }
  });

  const hoursMessage = errors.hours?.message ?? errors.hours?.root?.message;

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={barber ? "Edit barber" : "Add barber"}
      description="The bot only offers slots inside a barber's working hours and the shop's opening hours."
      submitLabel={barber ? "Save changes" : "Add barber"}
      pending={pending}
      wide
      onSubmit={(e) => void onSubmit(e)}
    >
      <FieldGroup>
        <Field data-invalid={errors.name ? true : undefined}>
          <FieldLabel htmlFor="barber-name">Name</FieldLabel>
          <Input id="barber-name" aria-invalid={errors.name ? true : undefined} {...form.register("name")} />
          <FieldError errors={[errors.name]} />
        </Field>
        <FieldSet>
          <FieldLegend variant="label">Working days and hours</FieldLegend>
          <Controller
            control={form.control}
            name="hours"
            render={({ field }) => (
              <WeeklyHoursEditor
                value={field.value}
                onChange={field.onChange}
                errors={dayErrors(errors.hours)}
                openLabel="Working"
                closedLabel="Day off"
              />
            )}
          />
          {hoursMessage ? (
            <p role="alert" className="text-sm text-destructive">
              {hoursMessage}
            </p>
          ) : null}
        </FieldSet>
      </FieldGroup>
    </FormDialog>
  );
}

export function BarbersPage() {
  const user = useCurrentUser();
  const canEdit = canManageCatalog(user);
  const query = barbersApi.useList();
  const remove = barbersApi.useRemove();
  const [editing, setEditing] = useState<Barber | "new" | null>(null);
  const [deleting, setDeleting] = useState<Barber | null>(null);

  const confirmDelete = () => {
    if (!deleting) return;
    remove.mutate(deleting.id, {
      onSuccess: () => {
        toast.success(`${deleting.name} removed`);
        setDeleting(null);
      },
      onError: (error) => {
        toast.error(errorMessage(error));
        setDeleting(null);
      },
    });
  };

  return (
    <>
      <PageHeader
        title="Barbers"
        description="Who cuts, and on which days and hours."
        actions={
          canEdit ? (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden /> Add barber
            </Button>
          ) : null
        }
      />
      {!canEdit ? <ReadOnlyNote>Only admins can change barbers.</ReadOnlyNote> : null}

      <ListQueryView
        query={query}
        loadingLabel="Loading barbers" loadingLayout="grid"
        empty={{
          title: "No barbers yet",
          description: "Add a barber so customers can book.",
          action: canEdit ? <Button onClick={() => setEditing("new")}>Add barber</Button> : undefined,
        }}
      >
        {(barbers) => (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {barbers.map((barber) => (
              <li key={barber.id} className="flex items-start justify-between gap-4 rounded-lg border bg-surface p-4">
                <div className="min-w-0">
                  <p className="font-medium">{barber.name}</p>
                  <p className="text-sm text-muted-foreground">{summarizeHours(barber.hours)}</p>
                </div>
                {canEdit ? (
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="icon" aria-label={`Edit ${barber.name}`} onClick={() => setEditing(barber)}>
                      <Pencil />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Remove ${barber.name}`} onClick={() => setDeleting(barber)}>
                      <Trash2 />
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </ListQueryView>

      {editing ? (
        <BarberFormDialog
          key={editing === "new" ? "new" : editing.id}
          barber={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Remove ${deleting?.name ?? "barber"}?`}
        description="The bot will stop offering their slots. A barber with upcoming bookings can't be removed until those are cancelled or moved."
        confirmLabel="Remove barber"
        pending={remove.isPending}
        onConfirm={confirmDelete}
      />
    </>
  );
}
