import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** Times are this PC's clock, written `2026-12-25T14:00:00`. */
export interface Occurrence {
  event: string;
  /** Null for the user's own. */
  feed: string | null;
  title: string;
  note: string;
  place: string;
  start: string;
  /** The first moment after it. */
  end: string;
  allDay: boolean;
  repeats: boolean;
  dayOff: boolean;
}
export type Repeat = "never" | "daily" | "weekly" | "monthly" | "yearly";
export interface Own {
  id: string; title: string; note: string; start: string; end: string; allDay: boolean;
  repeat: Repeat; remind: number | null; except: string[];
}
export type Language = "th" | "en";
export interface Settings {
  mondayFirst: boolean; holidays: boolean; observances: boolean; remindOthers: number | null;
  keepRunning: boolean; autoUpdate: boolean; language: Language;
}
export type Trouble = "address" | "offline" | "refused" | "noCalendar" | "disk";
export interface Calendar { id: string; name: string; on: boolean; checked: number | null; trouble: Trouble | null }
export interface Overview { settings: Settings; calendars: Calendar[]; holidayTrouble: Trouble | null; startWithWindows: boolean; version: string }
export type SelfUpdate =
  | { step: "idle" | "checking" | "upToDate" }
  | { step: "available" | "ready"; version: string; notes: string }
  | { step: "downloading"; version: string; percent: number }
  | { step: "failed"; reason: "offline" | "signature" | "install" };

export const api = {
  overview: () => invoke<Overview>("overview"),
  events: (from: string, to: string) => invoke<Occurrence[]>("events", { from, to }),
  own: (id: string) => invoke<Own | null>("own_event", { id }),
  save: (event: Own) => invoke<void>("save_event", { event }),
  /** With `start` only that one time of a repeated event. */
  remove: (id: string, start: string | null) => invoke<void>("remove_event", { id, start }),
  addCalendar: (url: string) => invoke<void>("add_calendar", { url }),
  switchCalendar: (id: string, on: boolean) => invoke<void>("switch_calendar", { id, on }),
  removeCalendar: (id: string) => invoke<void>("remove_calendar", { id }),
  refresh: () => invoke<void>("refresh"),
  saveSettings: (settings: Settings) => invoke<void>("save_settings", { settings }),
  setStartWithWindows: (on: boolean) => invoke<void>("set_start_with_windows", { on }),
  selfUpdate: () => invoke<SelfUpdate>("self_update_state"),
  checkUpdate: () => invoke<void>("self_update_check"),
  installUpdate: () => invoke<void>("self_update_install"),
  fitCard: (height: number, first: boolean) => invoke<void>("card_fit", { height, first }),
  closeCard: () => invoke<void>("card_close"),
};
export const onChanged = (run: () => void) => listen("calendar://changed", run);
export const onSelfUpdate = (run: (state: SelfUpdate) => void) =>
  listen<SelfUpdate>("noah://self-update", (event) => run(event.payload));
