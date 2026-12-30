/** Six weeks of days. Each is as wide as the next; what does not fit is counted. In a window as narrow as a phone a
 *  day has a dot for each event. */
import { useMedia } from "@noah/ui";
import { memo, useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Language, Occurrence } from "./api";
import { addDays, addMonths, say, type Day } from "./days";
import type { T } from "./i18n";

/** The heights of a line in a day and of what is above the first, in the style sheet too. */
const LINE = 22;
const ABOVE = 36;
const DOTS = 4;
const NONE: readonly Occurrence[] = [];

/** Whose it is: `off` for a public holiday, `own` for the user's, a number for another calendar. */
export const colorOf = (event: Occurrence, colors: ReadonlyMap<string, number>) =>
  event.dayOff ? "off" : event.feed === null ? "own" : colors.get(event.feed) ?? "holiday";

interface CellProps {
  day: Day; events: readonly Occurrence[]; outside: boolean; today: boolean; chosen: boolean; weekend: boolean;
  /** How many lines fit below the number; 0 for dots. */
  room: number; colors: ReadonlyMap<string, number>; language: Language; t: T; onChoose: (day: Day, open: boolean) => void;
}

const Cell = memo(function Cell({ day, events, outside, today, chosen, weekend, room, colors, language, t, onChoose }: CellProps) {
  const off = events.some((event) => event.dayOff);
  const shown = events.length > room ? events.slice(0, Math.max(0, room - 1)) : events;
  const label = [say(day, language, { weekday: "long", day: "numeric", month: "long" }), ...events.map((event) => event.title)].join(", ");
  return (
    <button type="button" role="gridcell" className="day" aria-label={label} aria-selected={chosen} aria-current={today ? "date" : undefined} tabIndex={chosen ? 0 : -1}
      data-day={day} data-outside={outside ? "" : undefined} data-off={off || weekend ? "" : undefined} onClick={() => onChoose(day, false)} onDoubleClick={() => onChoose(day, true)}>
      <span className="number">{Number(day.slice(8))}</span>
      {room === 0 ? (
        <span className="dots">{events.slice(0, DOTS).map((event) => <i key={event.event + event.start} data-color={colorOf(event, colors)} />)}</span>
      ) : shown.map((event) => (
        <span key={event.event + event.start} className="event" data-color={colorOf(event, colors)} data-whole={event.allDay ? "" : undefined}>
          {!event.allDay && event.start.slice(0, 10) === day && <b>{event.start.slice(11, 16)}</b>}{event.title}
        </span>
      ))}
      {room > 0 && shown.length < events.length && <span className="more">{t("more", { n: events.length - shown.length })}</span>}
    </button>
  );
});

export function Month({ days, chosen, today, events, colors, mondayFirst, language, t, onChoose }: {
  days: readonly Day[]; chosen: Day; today: Day; events: ReadonlyMap<Day, Occurrence[]>; colors: ReadonlyMap<string, number>;
  mondayFirst: boolean; language: Language; t: T; onChoose: (day: Day, open: boolean) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const cells = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(3);
  const dots = useMedia("(max-width: 700px)");
  useEffect(() => {
    if (!cells.current) return;
    const watch = new ResizeObserver(([entry]) => { if (entry) setRoom(Math.max(1, Math.floor((entry.contentRect.height / 6 - ABOVE) / LINE))); });
    watch.observe(cells.current);
    return () => watch.disconnect();
  }, []);
  const byKey = useRef(false);
  // The focus goes with the choice, but only if the choice was made here.
  useEffect(() => {
    if (byKey.current) grid.current?.querySelector<HTMLElement>(`[data-day="${chosen}"]`)?.focus();
    byKey.current = false;
  }, [chosen]);
  const keys = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey) return;
    const to: Record<string, () => Day> = {
      ArrowLeft: () => addDays(chosen, -1), ArrowRight: () => addDays(chosen, 1), ArrowUp: () => addDays(chosen, -7), ArrowDown: () => addDays(chosen, 7),
      PageUp: () => addMonths(chosen, -1), PageDown: () => addMonths(chosen, 1),
    };
    const go = to[event.key];
    if (!go) return;
    event.preventDefault();
    byKey.current = true;
    onChoose(go(), false);
  };
  return (
    <div className="month" role="grid" ref={grid} onKeyDown={keys}>
      <div className="names" role="row">
        {days.slice(0, 7).map((day) => <span key={day} role="columnheader" aria-label={say(day, language, { weekday: "long" })}>{say(day, language, { weekday: "short" })}</span>)}
      </div>
      <div className="weeks" role="rowgroup" ref={cells}>
        {Array.from({ length: 6 }, (_, week) => (
          <div key={week} className="week" role="row">
            {days.slice(week * 7, week * 7 + 7).map((day, at) => (
              <Cell key={at} day={day} events={events.get(day) ?? NONE} outside={day.slice(0, 7) !== chosen.slice(0, 7)} today={day === today} chosen={day === chosen}
                weekend={at === (mondayFirst ? 6 : 0)} room={dots ? 0 : room} colors={colors} language={language} t={t} onChoose={onChoose} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
