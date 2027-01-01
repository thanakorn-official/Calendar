/** The month on one sheet, the chosen day or the form beside it. The settings take the place of both. */
import { Button, Frame, IconButton, Page, Problem, type SelfUpdate } from "@noah/ui";
import { ChevronLeft, ChevronRight, Settings2 } from "@noah/ui/signs";
import { calendar } from "@noah/ui/statues/calendar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, onChanged, onSelfUpdate, type Occurrence, type Overview, type Trouble } from "./api";
import { DayPage } from "./DayPage";
import { addDays, addMonths, byDay, coming, dayOf, say, weeks, type Day } from "./days";
import { edit, finish, fresh, type Draft } from "./draft";
import { EventForm } from "./EventForm";
import { translator } from "./i18n";
import { Month } from "./Month";
import { SettingsPage } from "./SettingsPage";

const NONE: readonly Occurrence[] = [];
const UNKNOWN = { days: [] as readonly Day[], found: NONE };
/** How many of the next events today's page names. */
const NEXT = 3;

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
  const [draft, setDraft] = useState<Draft | null>(null);
  const [setting, setSetting] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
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

  const map = useMemo(() => byDay(events.found, days), [events, days]);
  const calendars = overview?.calendars;
  const colors = useMemo(() => new Map(calendars?.map(({ id }, at) => [id, at % 5] as const)), [calendars]);
  const names = useMemo(() => new Map(calendars?.map(({ id, name }) => [id, name] as const)), [calendars]);

  const add = useCallback((day: Day) => setDraft(fresh(day, dayOf(new Date()), new Date().getHours())), []);
  const choose = useCallback((day: Day, open: boolean) => {
    setChosen(day);
    // A form that was begun stays open while the user looks something up in the month.
    if (open) add(day); else setDraft((now) => (now?.title ? now : null));
  }, [add]);
  const keep = useCallback((work: Promise<void>) => { void work.then(() => setTrouble(null), (why: Trouble) => setTrouble(why)).finally(load); }, [load]);

  const writing = draft !== null;
  useEffect(() => {
    if (setting) return;
    const down = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key === "n") { event.preventDefault(); if (!writing) add(chosen); }
      const typing = event.target instanceof HTMLElement && event.target.closest("input, textarea, select");
      if (!typing && !event.ctrlKey && !event.altKey && event.code === "KeyT") setChosen(dayOf(new Date()));
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [add, chosen, setting, writing]);

  if (!overview) return null;
  const save = (done: Draft) => {
    const event = finish(done);
    void api.save(event).then(() => { setTrouble(null); setDraft(null); setChosen(event.start.slice(0, 10)); }, (why: Trouble) => setTrouble(why)).finally(load);
  };
  const known = events.days === days;
  const wrong = trouble && <Problem close={{ name: t("dismiss"), run: () => setTrouble(null) }}>{t(trouble)}</Problem>;
  const beside = {
    label: draft ? t(draft.id ? "editEvent" : "newEvent") : say(chosen, language, { day: "numeric", month: "long" }),
    about: draft ? "form" : null,
    content: <>
      {wrong}
      {draft ? <EventForm draft={draft} language={language} t={t} onChange={setDraft} onSave={() => save(draft)} onClose={() => setDraft(null)} /> : (
        <DayPage key={chosen} day={chosen} today={today} events={map.get(chosen) ?? NONE} next={known && chosen === today ? coming(events.found, today, NEXT) : NONE} known={known}
          colors={colors} names={names} language={language} t={t} onAdd={() => add(chosen)} onChoose={(day) => choose(day, false)}
          onEdit={(id) => void api.own(id).then((own) => { if (own) setDraft(edit(own)); })} onRemove={(id, start) => keep(api.remove(id, start))} />
      )}
    </>,
  };

  return (
    <Frame of={calendar} name="Calendar" at={setting ? "settings" : "month"} {...(setting ? {} : { beside })} top={<>
      {(self.step === "available" || self.step === "ready") && <Button kind="primary" onClick={() => void api.installUpdate()}>{t("update", { version: self.version })}</Button>}
      <IconButton icon={Settings2} name={t("settings")} aria-pressed={setting} onClick={() => setSetting(!setting)} />
    </>}>
      {setting ? <>{wrong}<SettingsPage overview={overview} self={self} colors={colors} t={t} keep={keep} close={() => setSetting(false)} /></> : (
        <Page fill title={say(`${month}-01`, language, { month: "long", year: "numeric" })} actions={<>
          <Button disabled={chosen === today} title={t("todayKey")} onClick={() => choose(today, false)}>{t("today")}</Button>
          <IconButton icon={ChevronLeft} name={t("previous")} onClick={() => choose(addMonths(chosen, -1), false)} />
          <IconButton icon={ChevronRight} name={t("next")} onClick={() => choose(addMonths(chosen, 1), false)} />
        </>}>
          <Month days={days} chosen={chosen} today={today} events={map} colors={colors} mondayFirst={mondayFirst} language={language} t={t} onChoose={choose} />
        </Page>
      )}
    </Frame>
  );
}
