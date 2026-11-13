import { zodResolver } from "@hookform/resolvers/zod";
import { WEEKDAY_LABELS, type Booking } from "@barberbot/shared";
import { useMemo } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ApiError } from "@/api/client";
import { FormDialog } from "@/components/form-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { barbersApi, servicesApi, useOpeningHours } from "@/features/catalog/queries";
import { errorMessage } from "@/lib/errors";
import { formatDate, formatDuration, formatIdr } from "@/lib/format";
import { hhmmToMinutes, minutesToHHmm, shopDateTimeToIso, shopToday, toShopParts, weekdayOf } from "@/lib/time";
import { useAvailability, useCustomers, useCreateCustomer, useSaveBooking } from "./queries";

const bookingFormSchema = z
  .object({
    customerId: z.string(),
    serviceId: z.string().min(1, "Pick a service"),
    barberId: z.string().min(1, "Pick a barber"),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date"),
    time: z.string().regex(/^\d{2}:\d{2}$/, "Pick a time"),
    walkIn: z.boolean().optional(),
    walkInName: z.string().trim().min(2, "At least 2 characters").max(60, "At most 60 characters").optional(),
  })
  .superRefine((values, ctx) => {
    if (!values.walkIn && !values.customerId) {
      ctx.addIssue({ code: "custom", path: ["customerId"], message: "Pick a customer" });
    }
  });
type BookingFormValues = z.infer<typeof bookingFormSchema>;

const SLOT_ERRORS = new Set(["CONFLICT", "OUTSIDE_HOURS", "IN_PAST"]);

/** Keys the server may send in `fieldErrors`, mapped to the form field that shows them. */
const SERVER_FIELD_MAP: Record<string, keyof BookingFormValues | undefined> = {
  customerId: "customerId",
  serviceId: "serviceId",
  barberId: "barberId",
  date: "date",
  startAt: "time",
  walkInName: "walkInName",
};

export function BookingFormDialog({
  booking,
  initial,
  onClose,
}: {
  booking: Booking | null;
  /** Prefill for a new booking, e.g. from a calendar slot. */
  initial?: { date: string; time: string; barberId?: string } | undefined;
  onClose: () => void;
}) {
  const services = servicesApi.useList();
  const barbers = barbersApi.useList();
  const customers = useCustomers();
  const openingHours = useOpeningHours();
  const save = useSaveBooking();
  const createCustomer = useCreateCustomer();

  const form = useForm<BookingFormValues>({
    resolver: zodResolver(bookingFormSchema),
    defaultValues: booking
      ? {
          customerId: booking.customerId,
          serviceId: booking.serviceId,
          barberId: booking.barberId,
          date: toShopParts(booking.startAt).date,
          time: minutesToHHmm(toShopParts(booking.startAt).minutes),
          walkIn: false,
        }
      : {
          customerId: "",
          serviceId: "",
          barberId: initial?.barberId ?? "",
          date: initial?.date ?? shopToday(),
          time: initial?.time ?? "",
          walkIn: false,
        },
  });
  const { errors } = form.formState;
  const [serviceId, barberId, date, walkIn] = useWatch({
    control: form.control,
    name: ["serviceId", "barberId", "date", "walkIn"],
  });

  const service = services.data?.find((s) => s.id === serviceId);
  const barber = barbers.data?.find((b) => b.id === barberId);
  const availability = useAvailability({
    serviceId,
    date,
    barberId: barberId || undefined,
    excludeBookingId: booking?.id,
  });

  // Every quarter hour the shop is open that day, marking the ones that are not free.
  const timeOptions = useMemo(() => {
    if (!service || !openingHours.data || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
    const day = openingHours.data[weekdayOf(date)];
    if (!day?.open) return [];
    const free = new Set(
      (availability.data?.slots ?? []).filter((s) => !barberId || s.barberId === barberId).map((s) => s.startAt),
    );
    const out: { value: string; free: boolean }[] = [];
    for (let m = hhmmToMinutes(day.start); m + service.durationMinutes <= hhmmToMinutes(day.end); m += 15) {
      out.push({ value: minutesToHHmm(m), free: free.has(shopDateTimeToIso(date, m)) });
    }
    return out;
  }, [service, openingHours.data, date, availability.data, barberId]);

  const freeCount = timeOptions.filter((t) => t.free).length;
  const walkInPlaceholder = /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? `Walk-in · ${formatDate(shopDateTimeToIso(date, 12 * 60))}`
    : "Walk-in";
  const shopClosed =
    openingHours.data && /^\d{4}-\d{2}-\d{2}$/.test(date) ? !openingHours.data[weekdayOf(date)]?.open : false;
  const barberOff = barber && /^\d{4}-\d{2}-\d{2}$/.test(date) ? !barber.hours[weekdayOf(date)]?.open : false;

  const timeHint = (() => {
    if (!serviceId || !barberId) return "Pick a service and barber to see free times.";
    if (shopClosed) return `The shop is closed on ${WEEKDAY_LABELS[weekdayOf(date)]}.`;
    if (barberOff && barber) return `${barber.name} doesn't work on ${WEEKDAY_LABELS[weekdayOf(date)]}.`;
    if (availability.isPending) return "Checking free times…";
    if (availability.isError) return "Couldn't check free times. You can still pick a time.";
    return freeCount === 0 ? "No free times on this day." : `${freeCount} free ${freeCount === 1 ? "time" : "times"}. Busy times are marked.`;
  })();

  const activeServices = (services.data ?? []).filter((s) => s.active || s.id === booking?.serviceId);
  const loadingRefs = services.isPending || barbers.isPending || customers.isPending || openingHours.isPending;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      let customerId = values.customerId;
      if (values.walkIn) {
        const customer = await createCustomer.mutateAsync({
          name: values.walkInName?.trim() || `Walk-in · ${formatDate(shopDateTimeToIso(values.date, 12 * 60))}`,
        });
        customerId = customer.id;
      }
      await save.mutateAsync({
        id: booking?.id ?? null,
        input: {
          customerId,
          serviceId: values.serviceId,
          barberId: values.barberId,
          startAt: shopDateTimeToIso(values.date, values.time),
        },
      });
      toast.success(booking ? "Booking updated" : "Booking created");
      onClose();
    } catch (error) {
      if (error instanceof ApiError && SLOT_ERRORS.has(error.code)) {
        form.setError("time", { type: "server", message: error.message });
        return;
      }
      if (error instanceof ApiError && Object.keys(error.fieldErrors).length > 0) {
        for (const [key, message] of Object.entries(error.fieldErrors)) {
          const field = SERVER_FIELD_MAP[key];
          if (field === undefined) {
            toast.error(errorMessage(error));
            return;
          }
          form.setError(field, { type: "server", message });
        }
        return;
      }
      toast.error(errorMessage(error));
    }
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={booking ? "Edit booking" : "New booking"}
      description="Times are in Asia/Jakarta (WIB)."
      submitLabel={booking ? "Save changes" : "Create booking"}
      pending={save.isPending || createCustomer.isPending}
      onSubmit={(e) => void onSubmit(e)}
    >
      {loadingRefs ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading customers, services and barbers…
        </p>
      ) : (
        <FieldGroup>
          <Field data-invalid={errors.customerId || errors.walkInName ? true : undefined}>
            {walkIn ? (
              <>
                <FieldLabel htmlFor="booking-walkin-name">Walk-in name</FieldLabel>
                <Controller
                  control={form.control}
                  name="walkInName"
                  render={({ field }) => (
                    <Input
                      id="booking-walkin-name"
                      placeholder={walkInPlaceholder}
                      aria-invalid={errors.walkInName ? true : undefined}
                      {...field}
                      value={field.value ?? ""}
                    />
                  )}
                />
                <FieldError errors={[errors.walkInName]} />
              </>
            ) : (
              <>
                <FieldLabel htmlFor="booking-customer">Customer</FieldLabel>
                <Controller
                  control={form.control}
                  name="customerId"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="booking-customer" className="w-full" aria-invalid={errors.customerId ? true : undefined}>
                        <SelectValue placeholder="Pick a customer" />
                      </SelectTrigger>
                      <SelectContent className="max-h-72">
                        {(customers.data ?? []).map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name} <span className="text-muted-foreground">{c.phone}</span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldDescription>Customers are added when they message the shop on WhatsApp.</FieldDescription>
              </>
            )}
            <FieldError errors={[errors.customerId]} />
          </Field>

          <Field orientation="horizontal">
            <Controller
              control={form.control}
              name="walkIn"
              render={({ field }) => (
                <Checkbox
                  id="booking-walkin"
                  checked={field.value ?? false}
                  onCheckedChange={(checked) => {
                    field.onChange(checked === true);
                    form.clearErrors("customerId");
                  }}
                />
              )}
            />
            <FieldLabel htmlFor="booking-walkin">Walk-in (no WhatsApp account)</FieldLabel>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={errors.serviceId ? true : undefined}>
              <FieldLabel htmlFor="booking-service">Service</FieldLabel>
              <Controller
                control={form.control}
                name="serviceId"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(v) => {
                      field.onChange(v);
                      form.clearErrors("time");
                    }}
                  >
                    <SelectTrigger id="booking-service" className="w-full" aria-invalid={errors.serviceId ? true : undefined}>
                      <SelectValue placeholder="Pick a service" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeServices.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name} · {formatDuration(s.durationMinutes)} · {formatIdr(s.priceIdr)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldError errors={[errors.serviceId]} />
            </Field>

            <Field data-invalid={errors.barberId ? true : undefined}>
              <FieldLabel htmlFor="booking-barber">Barber</FieldLabel>
              <Controller
                control={form.control}
                name="barberId"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(v) => {
                      field.onChange(v);
                      form.clearErrors("time");
                    }}
                  >
                    <SelectTrigger id="booking-barber" className="w-full" aria-invalid={errors.barberId ? true : undefined}>
                      <SelectValue placeholder="Pick a barber" />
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

            <Field data-invalid={errors.date ? true : undefined}>
              <FieldLabel htmlFor="booking-date">Date</FieldLabel>
              <Input
                id="booking-date"
                type="date"
                aria-invalid={errors.date ? true : undefined}
                aria-describedby="booking-date-label"
                {...form.register("date", { onChange: () => form.clearErrors("time") })}
              />
              <FieldDescription id="booking-date-label">
                {/^\d{4}-\d{2}-\d{2}$/.test(date) ? formatDate(shopDateTimeToIso(date, 12 * 60)) : "Pick a date"}
              </FieldDescription>
              <FieldError errors={[errors.date]} />
            </Field>

            <Field data-invalid={errors.time ? true : undefined}>
              <FieldLabel htmlFor="booking-time">Time</FieldLabel>
              <Controller
                control={form.control}
                name="time"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(v) => {
                      field.onChange(v);
                      form.clearErrors("time");
                    }}
                    disabled={timeOptions.length === 0}
                  >
                    <SelectTrigger
                      id="booking-time"
                      className="w-full tabular-nums"
                      aria-invalid={errors.time ? true : undefined}
                      aria-describedby="booking-time-hint"
                    >
                      <SelectValue placeholder="Pick a time" />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      {timeOptions.map((t) => (
                        <SelectItem key={t.value} value={t.value} className="tabular-nums">
                          {t.value}
                          {t.free ? "" : <span className="text-muted-foreground"> · busy</span>}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldDescription id="booking-time-hint">{timeHint}</FieldDescription>
              <FieldError errors={[errors.time]} />
            </Field>
          </div>
        </FieldGroup>
      )}
    </FormDialog>
  );
}
