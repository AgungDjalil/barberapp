import { zodResolver } from "@hookform/resolvers/zod";
import { faqInputSchema, type FaqEntry } from "@barberbot/shared";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormDialog } from "@/components/form-dialog";
import { PageHeader } from "@/components/page-header";
import { ListQueryView } from "@/components/query-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/lib/errors";
import { showFormError } from "@/lib/form-errors";
import { faqApi } from "./queries";

/** The form edits keywords as one comma-separated line. */
const faqFormSchema = z.object({
  question: faqInputSchema.shape.question,
  answer: faqInputSchema.shape.answer,
  keywords: z
    .string()
    .transform((text) => [...new Set(text.split(",").map((k) => k.trim().toLowerCase()).filter(Boolean))])
    .pipe(faqInputSchema.shape.keywords),
});
type FaqFormInput = z.input<typeof faqFormSchema>;
type FaqFormOutput = z.output<typeof faqFormSchema>;

function FaqFormDialog({ entry, onClose }: { entry: FaqEntry | null; onClose: () => void }) {
  const create = faqApi.useCreate();
  const update = faqApi.useUpdate();
  const form = useForm<FaqFormInput, unknown, FaqFormOutput>({
    resolver: zodResolver(faqFormSchema),
    defaultValues: entry
      ? { question: entry.question, answer: entry.answer, keywords: entry.keywords.join(", ") }
      : { question: "", answer: "", keywords: "" },
  });
  const { errors } = form.formState;
  const pending = create.isPending || update.isPending;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      if (entry) {
        await update.mutateAsync({ id: entry.id, input: values });
        toast.success("FAQ entry updated");
      } else {
        await create.mutateAsync(values);
        toast.success("FAQ entry added");
      }
      onClose();
    } catch (error) {
      showFormError(error, form.setError, (key) => (key.startsWith("keywords") ? "keywords" : (key as keyof FaqFormInput)));
    }
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={entry ? "Edit FAQ entry" : "Add FAQ entry"}
      description="The bot answers with this text when a customer's message contains one of the keywords."
      submitLabel={entry ? "Save changes" : "Add entry"}
      pending={pending}
      onSubmit={(e) => void onSubmit(e)}
    >
      <FieldGroup>
        <Field data-invalid={errors.question ? true : undefined}>
          <FieldLabel htmlFor="faq-question">Question</FieldLabel>
          <Input id="faq-question" aria-invalid={errors.question ? true : undefined} {...form.register("question")} />
          <FieldError errors={[errors.question]} />
        </Field>
        <Field data-invalid={errors.answer ? true : undefined}>
          <FieldLabel htmlFor="faq-answer">Answer</FieldLabel>
          <Textarea id="faq-answer" rows={4} aria-invalid={errors.answer ? true : undefined} {...form.register("answer")} />
          <FieldError errors={[errors.answer]} />
        </Field>
        <Field data-invalid={errors.keywords ? true : undefined}>
          <FieldLabel htmlFor="faq-keywords">Keywords</FieldLabel>
          <Input
            id="faq-keywords"
            aria-invalid={errors.keywords ? true : undefined}
            aria-describedby="faq-keywords-help"
            {...form.register("keywords")}
          />
          <FieldDescription id="faq-keywords-help">
            Separate with commas. Add English and Indonesian words, e.g. parking, parkir.
          </FieldDescription>
          <FieldError errors={[errors.keywords]} />
        </Field>
      </FieldGroup>
    </FormDialog>
  );
}

export function FaqPage() {
  const query = faqApi.useList();
  const remove = faqApi.useRemove();
  const [editing, setEditing] = useState<FaqEntry | "new" | null>(null);
  const [deleting, setDeleting] = useState<FaqEntry | null>(null);

  const confirmDelete = () => {
    if (!deleting) return;
    remove.mutate(deleting.id, {
      onSuccess: () => {
        toast.success("FAQ entry deleted");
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
        title="FAQ"
        description="Answers the bot gives to common questions."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden /> Add entry
          </Button>
        }
      />

      <ListQueryView
        query={query}
        loadingLabel="Loading FAQ" loadingLayout="grid"
        empty={{
          title: "No FAQ entries yet",
          description: "Without entries the bot hands every question to your team.",
          action: <Button onClick={() => setEditing("new")}>Add entry</Button>,
        }}
      >
        {(entries) => (
          <ul className="grid items-start gap-3 xl:grid-cols-2 2xl:grid-cols-3">
            {entries.map((entry) => (
              <li key={entry.id} className="rounded-lg border bg-surface p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-medium">{entry.question}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{entry.answer}</p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="icon" aria-label={`Edit "${entry.question}"`} onClick={() => setEditing(entry)}>
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete "${entry.question}"`}
                      onClick={() => setDeleting(entry)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
                <ul className="mt-3 flex flex-wrap gap-1" aria-label="Keywords">
                  {entry.keywords.map((k) => (
                    <li key={k}>
                      <Badge variant="secondary" className="font-normal">
                        {k}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </ListQueryView>

      {editing ? (
        <FaqFormDialog
          key={editing === "new" ? "new" : editing.id}
          entry={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this FAQ entry?"
        description={`"${deleting?.question ?? ""}" The bot will stop answering this question.`}
        confirmLabel="Delete entry"
        pending={remove.isPending}
        onConfirm={confirmDelete}
      />
    </>
  );
}
