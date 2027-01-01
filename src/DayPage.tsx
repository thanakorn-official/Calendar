/** What is on the chosen day, and after today what comes next. */
import { Actions, Ask, Box, Button, Empty, Moai, Page, Section, useEscape } from "@noah/ui";
import { MapPin, Pencil, Plus, Repeat as Again, Trash2 } from "@noah/ui/signs";
import { calendar } from "@noah/ui/statues/calendar";
import { useState } from "react";
import type { Language, Occurrence } from "./api";
import { say, span, type Day } from "./days";
import type { T } from "./i18n";
import { colorOf } from "./Month";

export function DayPage({ day, today, events, next, known, colors, names, language, t, onAdd, onChoose, onEdit, onRemove }: {
  day: Day; today: Day; events: readonly Occurrence[]; next: readonly Occurrence[];
  /** Whether the events of this month have arrived. */
  known: boolean; colors: ReadonlyMap<string, number>; names: ReadonlyMap<string, string>; language: Language; t: T;
  onAdd: () => void; onChoose: (day: Day) => void; onEdit: (id: string) => void; onRemove: (id: string, start: string | null) => void;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  useEscape(asking === null ? undefined : () => setAsking(null));
  const row = (event: Occurrence) => {
    const key = event.event + event.start;
    const own = event.feed === null;
    const from = names.get(event.feed ?? "");
    return (
      <li key={key} className="occasion" data-color={colorOf(event, colors)}>
        <p className="time">{event.dayOff ? t("dayOff") : event.allDay ? t("wholeDay") : span(event, day, language)}{event.repeats && own && <Again size={14} aria-label={t("repeats")} />}</p>
        <h3>{event.title}</h3>
        {event.place && <p><MapPin size={14} aria-hidden="true" />{event.place}</p>}
        {from && <p>{from}</p>}
        {event.note && <p className="note">{event.note}</p>}
        {own && asking !== key && (
          <Actions>
            <Button kind="quiet" small flush icon={Pencil} aria-label={t("editNamed", { title: event.title })} onClick={() => onEdit(event.event)}>{t("edit")}</Button>
            <Button kind="quiet" small icon={Trash2} aria-label={t("deleteNamed", { title: event.title })} onClick={() => setAsking(key)}>{t("remove")}</Button>
          </Actions>
        )}
        {asking === key && (
          <Ask danger text={t(event.repeats ? "removeWhich" : "removeAsk", { title: event.title })} close={{ name: t("dismiss"), run: () => setAsking(null) }}>
            <Button kind="danger" onClick={() => { setAsking(null); onRemove(event.event, event.start); }}>{t(event.repeats ? "removeOne" : "remove")}</Button>
            {event.repeats && <Button kind="danger" onClick={() => { setAsking(null); onRemove(event.event, null); }}>{t("removeAll")}</Button>}
          </Ask>
        )}
      </li>
    );
  };
  return (
    <Page title={say(day, language, { weekday: "long" })} lead={say(day, language, { day: "numeric", month: "long", year: "numeric" })}
      actions={<Button kind="primary" icon={Plus} title={t("addKey")} onClick={onAdd}>{t("add")}</Button>}>
      {known && events.length === 0 && <Empty picture={<Moai of={calendar} size={132} />} text={t(day === today ? "empty" : "emptyDay")} />}
      {events.length > 0 && <Box label={t("on")}>{events.map(row)}</Box>}
      {next.length > 0 && (
        <Section title={t("coming")}>
          <Box label={t("coming")}>
            {next.map((event) => {
              const on = event.start.slice(0, 10);
              return (
                <li key={event.event + event.start} className="next" data-color={colorOf(event, colors)}>
                  <button type="button" onClick={() => onChoose(on)}>
                    <span>{event.title}</span>
                    <small>{say(on, language, { weekday: "short", day: "numeric", month: "short" })} {event.allDay ? "" : event.start.slice(11, 16)}</small>
                  </button>
                </li>
              );
            })}
          </Box>
        </Section>
      )}
    </Page>
  );
}
