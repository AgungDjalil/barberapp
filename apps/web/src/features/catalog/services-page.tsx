import { zodResolver } from "@hookform/resolvers/zod";
import { SLOT_STEP_MINUTES, serviceInputSchema, type Service, type ServiceInput } from "@barberbot/shared";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormDialog } from "@/components/form-dialog";
import { PageHeader } from "@/components/page-header";
import { ListQueryView } from "@/components/query-view";
import { ReadOnlyNote } from "@/components/read-only-note";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { canManageCatalog } from "@/features/auth/permissions";
import { useCurrentUser } from "@/features/auth/use-auth";
import { errorMessage } from "@/lib/errors";
import { showFormError } from "@/lib/form-errors";
import { formatDuration, formatIdr } from "@/lib/format";
import { servicesApi } from "./queries";

const DURATIONS = Array.from({ length: 240 / SLOT_STEP_MINUTES }, (_, i) => (i + 1) * SLOT_STEP_MINUTES);

function ServiceFormDialog({ service, onClose }: { service: Service | null; onClose: () => void }) {
  const create = servicesApi.useCreate();
  const update = servicesApi.useUpdate();
  const form = useForm<ServiceInput>({
    resolver: zodResolver(serviceInputSchema),
    defaultValues: service
      ? { name: service.name, durationMinutes: service.durationMinutes, priceIdr: service.priceIdr, active: service.active }
      : { name: "", durationMinutes: 45, priceIdr: 75_000, active: true },
  });
  const { errors } = form.formState;
  const price = useWatch({ control: form.control, name: "priceIdr" });
  const pending = create.isPending || update.isPending;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      if (service) {
        await update.mutateAsync({ id: service.id, input: values });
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

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={service ? "Edit service" : "Add service"}
      description="Customers see the name, duration and price when they ask the bot."
      submitLabel={service ? "Save changes" : "Add service"}
      pending={pending}
      onSubmit={(e) => void onSubmit(e)}
    >
      <FieldGroup>
        <Field data-invalid={errors.name ? true : undefined}>
          <FieldLabel htmlFor="service-name">Name</FieldLabel>
          <Input id="service-name" aria-invalid={errors.name ? true : undefined} {...form.register("name")} />
          <FieldError errors={[errors.name]} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={errors.durationMinutes ? true : undefined}>
            <FieldLabel htmlFor="service-duration">Duration</FieldLabel>
            <Controller
              control={form.control}
              name="durationMinutes"
              render={({ field }) => (
                <Select value={String(field.value)} onValueChange={(v) => field.onChange(Number(v))}>
                  <SelectTrigger id="service-duration" className="w-full" aria-invalid={errors.durationMinutes ? true : undefined}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DURATIONS.map((m) => (
                      <SelectItem key={m} value={String(m)}>
                        {formatDuration(m)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <FieldError errors={[errors.durationMinutes]} />
          </Field>
          <Field data-invalid={errors.priceIdr ? true : undefined}>
            <FieldLabel htmlFor="service-price">Price (IDR)</FieldLabel>
            <Input
              id="service-price"
              type="number"
              inputMode="numeric"
              min={0}
              step={1000}
              aria-invalid={errors.priceIdr ? true : undefined}
              aria-describedby="service-price-preview"
              {...form.register("priceIdr", { valueAsNumber: true })}
            />
            <FieldDescription id="service-price-preview">
              {Number.isFinite(price) ? formatIdr(price) : "Enter a whole amount"}
            </FieldDescription>
            <FieldError errors={[errors.priceIdr]} />
          </Field>
        </div>
        <Controller
          control={form.control}
          name="active"
          render={({ field }) => (
            <Field orientation="horizontal">
              <Switch id="service-active" checked={field.value} onCheckedChange={field.onChange} />
              <FieldLabel htmlFor="service-active" className="font-normal">
                Offered to customers
              </FieldLabel>
            </Field>
          )}
        />
      </FieldGroup>
    </FormDialog>
  );
}

export function ServicesPage() {
  const user = useCurrentUser();
  const canEdit = canManageCatalog(user);
  const query = servicesApi.useList();
  const update = servicesApi.useUpdate();
  const remove = servicesApi.useRemove();
  const [editing, setEditing] = useState<Service | "new" | null>(null);
  const [deleting, setDeleting] = useState<Service | null>(null);

  const toggleActive = (service: Service, active: boolean) => {
    update.mutate(
      { id: service.id, input: { active } },
      {
        onSuccess: () => toast.success(active ? `${service.name} is offered again` : `${service.name} turned off`),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  const confirmDelete = () => {
    if (!deleting) return;
    remove.mutate(deleting.id, {
      onSuccess: () => {
        toast.success(`${deleting.name} deleted`);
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
        title="Services"
        description="What customers can book, with duration and price."
        actions={
          canEdit ? (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden /> Add service
            </Button>
          ) : null
        }
      />
      {!canEdit ? <ReadOnlyNote>Only admins can change services.</ReadOnlyNote> : null}

      <ListQueryView
        query={query}
        loadingLabel="Loading services" loadingLayout="grid"
        empty={{
          title: "No services yet",
          description: "Add the first service so customers can book it.",
          action: canEdit ? <Button onClick={() => setEditing("new")}>Add service</Button> : undefined,
        }}
      >
        {(services) => (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {services.map((service) => (
              <li key={service.id} className="flex flex-col gap-3 rounded-lg border bg-surface p-4">
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium">{service.name}</span>
                    {!service.active ? <Badge variant="secondary">Off</Badge> : null}
                  </div>
                  <span className="shrink-0 text-sm font-medium tabular-nums">{formatIdr(service.priceIdr)}</span>
                </div>
                <p className="text-sm text-muted-foreground">{formatDuration(service.durationMinutes)}</p>
                {canEdit ? (
                  <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3">
                    <Switch
                      checked={service.active}
                      onCheckedChange={(active) => toggleActive(service, active)}
                      aria-label={`${service.name}: offered to customers`}
                    />
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" aria-label={`Edit ${service.name}`} onClick={() => setEditing(service)}>
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${service.name}`}
                        onClick={() => setDeleting(service)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </ListQueryView>

      {editing ? (
        <ServiceFormDialog
          key={editing === "new" ? "new" : editing.id}
          service={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "service"}?`}
        description="Customers will no longer be able to book it. A service that already has bookings can't be deleted; turn it off instead."
        confirmLabel="Delete service"
        pending={remove.isPending}
        onConfirm={confirmDelete}
      />
    </>
  );
}
