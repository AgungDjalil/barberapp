import { zodResolver } from "@hookform/resolvers/zod";
import { openingHoursInputSchema, type WeeklyHours } from "@barberbot/shared";
import { Loader2 } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { ReadOnlyNote } from "@/components/read-only-note";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { WeeklyHoursEditor } from "@/components/weekly-hours-editor";
import { canManageCatalog } from "@/features/auth/permissions";
import { useCurrentUser } from "@/features/auth/use-auth";
import { showFormError } from "@/lib/form-errors";
import { dayErrors } from "@/lib/hours";
import { useOpeningHours, useUpdateOpeningHours } from "./queries";
import { ClosuresSection } from "./closures-section";

const formSchema = z.object({ days: openingHoursInputSchema });
type FormValues = z.infer<typeof formSchema>;

function OpeningHoursForm({ initial, canEdit }: { initial: WeeklyHours; canEdit: boolean }) {
  const save = useUpdateOpeningHours();
  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: { days: initial } });
  const { errors, isDirty } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const saved = await save.mutateAsync(values.days);
      form.reset({ days: saved });
      toast.success("Opening hours saved");
    } catch (error) {
      showFormError(error, form.setError, (key) => (key === "_" ? "days" : (`days.${key}` as "days")));
    }
  });

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col gap-4">
      <Controller
        control={form.control}
        name="days"
        render={({ field }) => (
          <WeeklyHoursEditor value={field.value} onChange={field.onChange} errors={dayErrors(errors.days)} readOnly={!canEdit} />
        )}
      />
      {canEdit ? (
        <div className="flex gap-2">
          <Button type="submit" disabled={save.isPending || !isDirty}>
            {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Save hours
          </Button>
          <Button type="button" variant="outline" disabled={save.isPending || !isDirty} onClick={() => form.reset()}>
            Discard changes
          </Button>
        </div>
      ) : null}
    </form>
  );
}

export function OpeningHoursPage() {
  const user = useCurrentUser();
  const canEdit = canManageCatalog(user);
  const query = useOpeningHours();

  return (
    <>
      <PageHeader
        title="Opening hours"
        description="Bookings must fall inside these hours. Times are in Asia/Jakarta (WIB). Changes don't move existing bookings."
      />
      {!canEdit ? <ReadOnlyNote>Only admins can change opening hours.</ReadOnlyNote> : null}
      <div className="grid items-start gap-10 xl:grid-cols-2">
        <div className="min-w-0">
          {query.isPending ? (
            <LoadingState label="Loading opening hours" rows={7} />
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          ) : (
            <OpeningHoursForm initial={query.data} canEdit={canEdit} />
          )}
        </div>
        <ClosuresSection canEdit={canEdit} />
      </div>
    </>
  );
}
