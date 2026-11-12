/** Edits hours for all 7 weekdays. Used for opening hours and barber working hours. */
import { WEEKDAY_LABELS, type DayHours, type WeeklyHours } from "@barberbot/shared";
import { useId } from "react";
import { Switch } from "@/components/ui/switch";
import { TimeSelect } from "./time-select";

export function WeeklyHoursEditor({
  value,
  onChange,
  errors = {},
  readOnly = false,
  openLabel = "Open",
  closedLabel = "Closed",
}: {
  value: WeeklyHours;
  onChange: (next: WeeklyHours) => void;
  /** Error message per weekday index. */
  errors?: Partial<Record<number, string>>;
  /** Shows the hours as text instead of controls. */
  readOnly?: boolean;
  openLabel?: string;
  closedLabel?: string;
}) {
  const baseId = useId();
  const update = (index: number, patch: Partial<DayHours>) => {
    onChange(value.map((day, i) => (i === index ? { ...day, ...patch } : day)));
  };

  if (readOnly) {
    return (
      <dl className="divide-y rounded-lg border bg-surface">
        {value.map((day) => (
          <div key={day.weekday} className="flex items-center justify-between gap-4 px-4 py-3">
            <dt className="text-sm font-medium">{WEEKDAY_LABELS[day.weekday]}</dt>
            <dd className="text-sm tabular-nums text-muted-foreground">
              {day.open ? `${day.start}–${day.end}` : closedLabel}
            </dd>
          </div>
        ))}
      </dl>
    );
  }

  return (
    <ul className="flex flex-col divide-y rounded-lg border bg-surface">
      {value.map((day, i) => {
        const label = WEEKDAY_LABELS[day.weekday];
        const error = errors[i];
        const errorId = `${baseId}-${i}-error`;
        return (
          <li key={day.weekday} className="flex flex-col gap-2 px-3 py-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="flex w-36 items-center gap-3">
                <Switch
                  id={`${baseId}-${i}-open`}
                  checked={day.open}
                  onCheckedChange={(open) => update(i, { open })}
                />
                <label htmlFor={`${baseId}-${i}-open`} className="text-sm font-medium">
                  {label}
                </label>
              </div>
              {day.open ? (
                <div className="flex items-center gap-2">
                  <TimeSelect
                    aria-label={`${label} from`}
                    value={day.start}
                    invalid={Boolean(error)}
                    describedBy={error ? errorId : undefined}
                    onChange={(start) => update(i, { start })}
                  />
                  <span className="text-sm text-muted-foreground" aria-hidden>
                    to
                  </span>
                  <TimeSelect
                    aria-label={`${label} until`}
                    value={day.end}
                    invalid={Boolean(error)}
                    describedBy={error ? errorId : undefined}
                    onChange={(end) => update(i, { end })}
                  />
                </div>
              ) : (
                <span className="text-sm text-muted-foreground">{closedLabel}</span>
              )}
              <span className="sr-only">{day.open ? openLabel : closedLabel}</span>
            </div>
            {error ? (
              <p id={errorId} role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
