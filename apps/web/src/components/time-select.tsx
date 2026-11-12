import { SLOT_STEP_MINUTES, type HHmm } from "@barberbot/shared";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { minutesToHHmm } from "@/lib/time";
import { cn } from "@/lib/utils";

const TIMES: HHmm[] = Array.from({ length: (24 * 60) / SLOT_STEP_MINUTES }, (_, i) =>
  minutesToHHmm(i * SLOT_STEP_MINUTES),
);

/**
 * 24-hour time picker in 15-minute steps. A native time input would follow the
 * browser's locale (AM/PM in many), while the shop works in 24-hour WIB time.
 */
export function TimeSelect({
  value,
  onChange,
  id,
  className,
  disabled,
  invalid,
  describedBy,
  "aria-label": ariaLabel,
}: {
  value: HHmm;
  onChange: (value: HHmm) => void;
  id?: string;
  className?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string | undefined;
  "aria-label"?: string;
}) {
  const options = TIMES.includes(value) ? TIMES : [...TIMES, value].sort();
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled ?? false}>
      <SelectTrigger
        id={id}
        className={cn("w-28 tabular-nums", className)}
        aria-label={ariaLabel}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {options.map((t) => (
          <SelectItem key={t} value={t} className="tabular-nums">
            {t}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
