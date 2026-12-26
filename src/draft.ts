/** What is typed into the form, and the event it becomes. */
import type { Own, Repeat } from "./api";
import { addDays, type Day } from "./days";

export interface Draft {
  id: string; title: string; note: string; allDay: boolean;
  from: Day; to: Day; begins: string; ends: string;
  repeat: Repeat; remind: string; except: string[];
}

/** Minutes before the start. A whole day starts at midnight, so its morning is after that. */
export const REMIND_TIMES = ["none", "0", "10", "30", "60", "1440"] as const;
export const REMIND_DAYS = ["none", "-540", "900"] as const;

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clock = (total: number) => `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;

/** A time as people type it: `9`, `930`, `9:30` and `9.30` are all half past nine or nine. */
export function readTime(text: string): string | null {
  const [, hour, minute = "00"] = /^\s*(\d{1,2})(?:\s*[:.]?\s*(\d{2}))?\s*$/.exec(text) ?? [];
  return hour !== undefined && Number(hour) < 24 && Number(minute) < 60 ? `${hour.padStart(2, "0")}:${minute}` : null;
}

/** The next full hour if it is for today, otherwise nine in the morning. */
export function fresh(day: Day, today: Day, hour: number): Draft {
  const begins = Math.min(day === today ? hour + 1 : 9, 22) * 60;
  return { id: "", title: "", note: "", allDay: false, from: day, to: day, begins: clock(begins), ends: clock(begins + 60), repeat: "never", remind: "10", except: [] };
}

export function edit(own: Own): Draft {
  const { id, title, note, allDay, repeat, except } = own;
  return {
    id, title, note, allDay, repeat, except,
    from: own.start.slice(0, 10),
    to: allDay ? addDays(own.end.slice(0, 10), -1) : own.end.slice(0, 10),
    begins: allDay ? "09:00" : own.start.slice(11, 16),
    ends: allDay ? "10:00" : own.end.slice(11, 16),
    remind: own.remind === null ? "none" : String(own.remind),
  };
}

/** Moving the start takes the end along, so the length stays. */
export function move(draft: Draft, part: Partial<Pick<Draft, "from" | "begins">>): Draft {
  const next = { ...draft, ...part };
  if (part.from) {
    let days = 0;
    while (days < 366 && addDays(draft.from, days) < draft.to) days += 1;
    next.to = addDays(part.from, days);
  }
  if (part.begins && draft.from === draft.to) {
    const length = draft.begins && draft.ends ? Math.max(0, minutes(draft.ends) - minutes(draft.begins)) : 60;
    next.ends = clock(Math.min(minutes(part.begins) + length, 23 * 60 + 59));
  }
  return next;
}

export function wholeDay(draft: Draft, allDay: boolean): Draft {
  return { ...draft, allDay, remind: draft.remind === "none" ? "none" : allDay ? "-540" : "10" };
}

/** Why it cannot be saved yet. */
export function missing(draft: Draft): "title" | "time" | "order" | null {
  if (!draft.title.trim()) return "title";
  if (!draft.from || !draft.to || (!draft.allDay && (!draft.begins || !draft.ends))) return "time";
  const late = draft.allDay ? draft.to < draft.from : `${draft.to}T${draft.ends}` < `${draft.from}T${draft.begins}`;
  return late ? "order" : null;
}

export function finish(draft: Draft): Own {
  const { id, note, allDay, repeat, except } = draft;
  return {
    id, title: draft.title.trim(), note: note.trim(), allDay, repeat, except,
    start: `${draft.from}T${allDay ? "00:00" : draft.begins}:00`,
    end: allDay ? `${addDays(draft.to, 1)}T00:00:00` : `${draft.to}T${draft.ends}:00`,
    remind: draft.remind === "none" ? null : Number(draft.remind),
  };
}
