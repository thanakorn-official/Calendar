/** Six weeks of days. Each is as wide as the next; what does not fit is counted. */
import { memo, useEffect, useRef, type KeyboardEvent } from "react";
import type { Language, Occurrence } from "./api";
import { addDays, addMonths, say, type Day } from "./days";
import type { T } from "./i18n";

interface CellProps {
  day: Day; events: readonly Occurrence[]; outside: boolean; today: boolean; chosen: boolean; weekend: boolean;
  /** How many lines fit below the number. */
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
      {shown.map((event) => (
        <span key={event.event + event.start} className="event" data-color={event.dayOff ? "off" : event.feed === null ? "own" : colors.get(event.feed) ?? "holiday"}>
          {!event.allDay && event.start.slice(0, 10) === day && <b>{event.start.slice(11, 16)}</b>}{event.title}
        </span>
      ))}
      {shown.length < events.length && <span className="more">{t("more", { n: events.length - shown.length })}</span>}
    </button>
  );
});

export function Month({ days, chosen, today, events, room, colors, mondayFirst, language, t, onChoose }: {
  days: readonly Day[]; chosen: Day; today: Day; events: ReadonlyMap<Day, Occurrence[]>; room: number; colors: ReadonlyMap<string, number>;
  mondayFirst: boolean; language: Language; t: T; onChoose: (day: Day, open: boolean) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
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
      {Array.from({ length: 6 }, (_, week) => (
        <div key={week} className="week" role="row">
          {days.slice(week * 7, week * 7 + 7).map((day, at) => (
            <Cell key={at} day={day} events={events.get(day) ?? []} outside={day.slice(0, 7) !== chosen.slice(0, 7)} today={day === today} chosen={day === chosen}
              weekend={at === (mondayFirst ? 6 : 0)} room={room} colors={colors} language={language} t={t} onChoose={onChoose} />
          ))}
        </div>
      ))}
    </div>
  );
}
