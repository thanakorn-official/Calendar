/** The card beside the tray: today, and what comes next. */
import { Card } from "@noah/ui";
import { useCallback, useEffect, useState } from "react";
import { api, onChanged, type Occurrence, type Settings } from "./api";
import { addDays, dayOf, say, type Day } from "./days";
import { translator } from "./i18n";

/** As far ahead as it looks, and how many later events it names. */
const AHEAD = 14;
const LATER = 3;

interface Shown { today: Day; settings: Settings; events: Occurrence[] }

export function TrayCard() {
  const [shown, setShown] = useState<Shown | null>(null);
  const load = useCallback(() => {
    const today = dayOf(new Date());
    void Promise.all([api.overview(), api.events(`${today}T00:00:00`, `${addDays(today, AHEAD)}T00:00:00`)])
      .then(([{ settings }, events]) => setShown({ today, settings, events }));
  }, []);
  useEffect(() => {
    load();
    const stop = onChanged(load);
    window.addEventListener("focus", load);
    return () => { window.removeEventListener("focus", load); void stop.then((off) => off()); };
  }, [load]);
  if (!shown) return null;
  const { today, settings: { language }, events } = shown;
  document.documentElement.lang = language;
  const t = translator(language);
  const tomorrow = addDays(today, 1);
  const now = events.filter((event) => event.start < tomorrow);
  // Days that are only good to know wait until they are here.
  const later = events.filter((event) => event.start >= tomorrow && (event.feed !== "holidays" || event.dayOff))
    .sort((a, b) => a.start.localeCompare(b.start)).slice(0, LATER);
  const day = (event: Occurrence) => event.start.slice(0, 10);
  const row = (event: Occurrence, on: string | null) => (
    <li key={`${event.feed}-${event.event}-${event.start}`} data-off={event.dayOff ? "" : undefined}>
      <span title={event.title}>{event.title}{on && <small>{on}</small>}</span>
      <b>{event.allDay ? t("wholeDay") : event.start.slice(11, 16)}</b>
    </li>
  );
  return (
    <Card of="calendar" title={say(today, language, { day: "numeric", month: "long" })} text={say(today, language, { weekday: "long" })} onFit={api.fitCard} onClose={api.closeCard}>
      <ul className="ui-rows">
        {now.length === 0 && <li className="free">{t("free")}</li>}
        {now.map((event) => row(event, null))}
        {later.map((event) => row(event, day(event) === tomorrow ? t("tomorrow") : say(day(event), language, { weekday: "short", day: "numeric", month: "short" })))}
      </ul>
    </Card>
  );
}
