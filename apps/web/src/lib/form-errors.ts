import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { toast } from "sonner";
import { ApiError } from "@/api/client";
import { errorMessage } from "./errors";

/**
 * Shows an API error on the form: field errors go next to their fields,
 * anything else becomes an error toast.
 */
export function showFormError<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  /** Maps an API field path (e.g. "keywords.2") to a form field. */
  mapField: (key: string) => Path<T> = (key) => key as Path<T>,
): void {
  if (error instanceof ApiError && Object.keys(error.fieldErrors).length > 0) {
    for (const [key, message] of Object.entries(error.fieldErrors)) {
      setError(mapField(key), { type: "server", message });
    }
    return;
  }
  toast.error(errorMessage(error));
}
