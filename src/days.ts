/** Days as `2026-12-25`, which sort and compare as text, and what falls on them. */
import type { Language, Occurrence } from "./api";

export type Day = string;
const two = (n: number) => String(n).padStart(2, "0");
export const dayOf = (date: Date): Day => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
/** Noon, so that no change of the clocks can move it to another day. */
export const dateOf = (day: Day): Date => new Date(`${day}T12:00:00`);

export function addDays(day: Day, days: number): Day {
  const date = dateOf(day);
  date.setDate(date.getDate() + days);
  return dayOf(date);
}

/** The same day of another month, or its last one if it has fewer. */
export function addMonths(day: Day, months: number): Day {
  const date = dateOf(day);
  const wanted = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(wanted, last));
  return dayOf(date);
}

/** The six weeks around the month of `day`: always as many, so the window never jumps. */
export function weeks(day: Day, mondayFirst: boolean): Day[] {
  const first = `${day.slice(0, 7)}-01`;
  const back = (dateOf(first).getDay() + (mondayFirst ? 6 : 0)) % 7;
  return Array.from({ length: 42 }, (_, i) => addDays(first, i - back));
}

/** The last day something touches. An event until midnight does not reach the next day. */
export function lastDay({ start, end }: Pick<Occurrence, "start" | "end">): Day {
  if (end <= start) return start.slice(0, 10);
  return end.slice(11, 16) === "00:00" ? addDays(end.slice(0, 10), -1) : end.slice(0, 10);
}

/** What is on each of `days`, in the order given. */
export function byDay(events: readonly Occurrence[], days: readonly Day[]): Map<Day, Occurrence[]> {
  const map = new Map<Day, Occurrence[]>(days.map((day) => [day, []]));
  for (const event of events) {
    const last = lastDay(event);
    for (let day = event.start.slice(0, 10); day <= last; day = addDays(day, 1)) {
      if (day > (days.at(-1) ?? "")) break;
      map.get(day)?.push(event);
    }
  }
  return map;
}

/** What begins after `day`, the soonest first. Days that are only good to know wait until they are here. */
export function coming(events: readonly Occurrence[], day: Day, count: number): Occurrence[] {
  return events.filter((event) => event.start.slice(0, 10) > day && (event.feed !== "holidays" || event.dayOff))
    .sort((a, b) => a.start.localeCompare(b.start)).slice(0, count);
}

const locale = (language: Language) => (language === "th" ? "th-TH" : "en-GB");
const forms = new Map<string, Intl.DateTimeFormat>();
/** Thai dates come with the Buddhist year by themselves. */
export function say(day: Day, language: Language, options: Intl.DateTimeFormatOptions): string {
  const key = language + JSON.stringify(options);
  let form = forms.get(key);
  if (!form) forms.set(key, form = new Intl.DateTimeFormat(locale(language), options));
  return form.format(dateOf(day));
}

/** `14:00`, or with the day if it begins or ends on another one. */
export function span(event: Occurrence, day: Day, language: Language): string {
  const side = (time: string) => (time.slice(0, 10) === day ? "" : `${say(time.slice(0, 10), language, { day: "numeric", month: "short" })} `) + time.slice(11, 16);
  return event.end <= event.start ? side(event.start) : `${side(event.start)} – ${side(event.end)}`;
}
