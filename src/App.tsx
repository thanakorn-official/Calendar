/** The month on the left, the chosen day on the right. The panel also holds the form and the settings. */
import { Button, IconButton, Mark, Panel, Problem } from "@noah/ui";
import { ChevronLeft, ChevronRight, Settings2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, onChanged, onSelfUpdate, type Occurrence, type Overview, type SelfUpdate, type Trouble } from "./api";
import { DayPanel, EventForm } from "./DayPanel";
import { addDays, addMonths, byDay, dayOf, say, weeks, type Day } from "./days";
import { edit, finish, fresh, type Draft } from "./draft";
import { translator } from "./i18n";
import { Month } from "./Month";
import { SettingsPanel } from "./SettingsPanel";

/** The heights of a line in a day and of what is above the first, in the style sheet too. */
const LINE = 22;
const ABOVE = 34;
const NONE: readonly Occurrence[] = [];
const UNKNOWN = { days: [] as readonly Day[], found: NONE };

/** Today, also after midnight. */
function useToday(): Day {
  const [today, setToday] = useState(() => dayOf(new Date()));
  useEffect(() => {
    const look = () => setToday(dayOf(new Date()));
    const timer = window.setInterval(look, 30_000);
    window.addEventListener("focus", look);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", look); };
  }, []);
  return today;
}

export function App() {
  const today = useToday();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [self, setSelf] = useState<SelfUpdate>({ step: "idle" });
  const [events, setEvents] = useState(UNKNOWN);
  const [chosen, setChosen] = useState(today);
  const [side, setSide] = useState<"day" | "settings" | Draft>("day");
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [room, setRoom] = useState(3);
  const language = overview?.settings.language ?? "th";
  const mondayFirst = overview?.settings.mondayFirst ?? false;
  const t = useMemo(() => translator(language), [language]);
  const month = chosen.slice(0, 7);
  const days = useMemo(() => weeks(`${month}-01`, mondayFirst), [month, mondayFirst]);

  // Only the newest answer counts: whoever leafs quickly gets them out of order. And it is always for the
  // month in view, also when something that was begun in another one ends.
  const asked = useRef(0);
  const inView = useRef(days);
  inView.current = days;
  const load = useCallback(() => {
    const days = inView.current;
    const now = ++asked.current;
    void api.overview().then(setOverview);
    void api.events(`${days[0]}T00:00:00`, `${addDays(days[41] ?? "", 1)}T00:00:00`).then((found) => { if (asked.current === now) setEvents({ days, found }); });
  }, []);
  useEffect(load, [load, days]);
  useEffect(() => {
    const stop = onChanged(load);
    return () => { void stop.then((off) => off()); };
  }, [load]);
  useEffect(() => {
    void api.selfUpdate().then(setSelf);
    const stop = onSelfUpdate(setSelf);
    return () => { void stop.then((off) => off()); };
  }, []);
  useEffect(() => { document.documentElement.lang = language; }, [language]);

  const main = useRef<HTMLElement>(null);
  const ready = overview !== null;
  useEffect(() => {
    if (!main.current) return;
    const watch = new ResizeObserver(([entry]) => {
      const height = entry ? (entry.contentRect.height - 28) / 6 : 0;
      setRoom(Math.max(1, Math.floor((height - ABOVE) / LINE)));
    });
    watch.observe(main.current);
    return () => watch.disconnect();
  }, [ready]);

  const map = useMemo(() => byDay(events.found, days), [events, days]);
  const calendars = overview?.calendars;
  const colors = useMemo(() => new Map(calendars?.map((calendar, at) => [calendar.id, at % 5] as const)), [calendars]);
  const names = useMemo(() => new Map(calendars?.map((calendar) => [calendar.id, calendar.name] as const)), [calendars]);

  const add = useCallback((day: Day) => setSide(fresh(day, dayOf(new Date()), new Date().getHours())), []);
  const choose = useCallback((day: Day, open: boolean) => {
    setChosen(day);
    // A form that was begun stays open while the user looks something up in the month.
    if (open) add(day); else setSide((now) => (typeof now === "object" && now.title ? now : "day"));
  }, [add]);
  const keep = useCallback((work: Promise<void>) => { void work.then(() => setTrouble(null), (why: Trouble) => setTrouble(why)).finally(load); }, [load]);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.key === "Escape") return setSide("day");
      if (event.ctrlKey && event.key === "n") { event.preventDefault(); add(chosen); }
      const typing = event.target instanceof HTMLElement && event.target.closest("input, textarea, select");
      if (!typing && !event.ctrlKey && !event.altKey && event.code === "KeyT") setChosen(dayOf(new Date()));
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [add, chosen]);

  if (!overview) return null;
  const save = (draft: Draft) => {
    const event = finish(draft);
    void api.save(event).then(() => { setTrouble(null); setSide("day"); setChosen(event.start.slice(0, 10)); }, (why: Trouble) => setTrouble(why)).finally(load);
  };

  return (
    <>
      <header className="top">
        <Mark of="calendar" size={46} />
        <h1 aria-live="polite">{say(`${month}-01`, language, { month: "long", year: "numeric" })}</h1>
        {(self.step === "available" || self.step === "ready") && <Button kind="primary" onClick={() => void api.installUpdate()}>{t("update", { version: self.version })}</Button>}
        <Button disabled={chosen === today} onClick={() => choose(today, false)}>{t("today")}</Button>
        <IconButton icon={ChevronLeft} name={t("previous")} onClick={() => choose(addMonths(chosen, -1), false)} />
        <IconButton icon={ChevronRight} name={t("next")} onClick={() => choose(addMonths(chosen, 1), false)} />
        <IconButton icon={Settings2} name={t("settings")} aria-pressed={side === "settings"} onClick={() => setSide(side === "settings" ? "day" : "settings")} />
      </header>
      <main ref={main}>
        <Month days={days} chosen={chosen} today={today} events={map} room={room} colors={colors} mondayFirst={mondayFirst} language={language} t={t} onChoose={choose} />
      </main>
      <Panel edge="side">
        {trouble && <Problem close={{ name: t("dismiss"), run: () => setTrouble(null) }}>{t(trouble)}</Problem>}
        {side === "settings" ? <SettingsPanel overview={overview} self={self} colors={colors} t={t} keep={keep} close={() => setSide("day")} />
          : side === "day" ? (
            <DayPanel key={chosen} day={chosen} today={today} events={map.get(chosen) ?? NONE} known={events.days === days} colors={colors} names={names} language={language} t={t} onAdd={() => add(chosen)}
              onEdit={(id) => void api.own(id).then((own) => { if (own) setSide(edit(own)); })} onRemove={(id, start) => keep(api.remove(id, start))} />
          ) : <EventForm draft={side} language={language} t={t} onChange={setSide} onSave={() => save(side)} onCancel={() => setSide("day")} />}
      </Panel>
    </>
  );
}
