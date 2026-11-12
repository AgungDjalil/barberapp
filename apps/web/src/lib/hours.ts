import { WEEKDAY_LABELS, type DayHours, type WeeklyHours } from "@barberbot/shared";

const SHORT = (d: DayHours) => WEEKDAY_LABELS[d.weekday].slice(0, 3);

/**
 * Groups consecutive days with the same hours:
 * "Mon–Fri 10:00–19:00 · Sat 09:00–17:00". Returns "Closed all week" if none.
 */
export function summarizeHours(hours: WeeklyHours): string {
  const groups: { from: DayHours; to: DayHours }[] = [];
  for (const day of hours) {
    if (!day.open) continue;
    const last = groups[groups.length - 1];
    if (last && last.to.weekday === day.weekday - 1 && last.to.start === day.start && last.to.end === day.end) {
      last.to = day;
    } else {
      groups.push({ from: day, to: day });
    }
  }
  if (groups.length === 0) return "Closed all week";
  return groups
    .map(({ from, to }) => {
      const days = from.weekday === to.weekday ? SHORT(from) : `${SHORT(from)}–${SHORT(to)}`;
      return `${days} ${from.start}–${from.end}`;
    })
    .join(" · ");
}

export function defaultWeek(start = "10:00", end = "18:00"): WeeklyHours {
  return ([0, 1, 2, 3, 4, 5, 6] as const).map((weekday) => ({ weekday, open: weekday < 6, start, end }));
}

/** Pulls per-day messages out of react-hook-form's nested array errors. */
export function dayErrors(errors: unknown): Partial<Record<number, string>> {
  const out: Partial<Record<number, string>> = {};
  if (!Array.isArray(errors)) return out;
  errors.forEach((dayError: unknown, i) => {
    if (typeof dayError !== "object" || dayError === null) return;
    for (const key of ["end", "start", "open", "weekday"] as const) {
      const field = (dayError as Record<string, { message?: string } | undefined>)[key];
      if (field?.message) {
        out[i] = field.message;
        return;
      }
    }
  });
  return out;
}
