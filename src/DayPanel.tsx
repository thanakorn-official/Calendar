/** What is on the chosen day, and the form for the user's own events. */
import { Actions, Ask, Button, Field, Hint, Problem, Switch } from "@noah/ui";
import { ChevronDown, MapPin, Pencil, Plus, Repeat as Again, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import type { Language, Occurrence, Repeat } from "./api";
import { say, span, type Day } from "./days";
import { missing, move, REMIND_DAYS, REMIND_TIMES, wholeDay, type Draft } from "./draft";
import type { T } from "./i18n";

const REPEATS: readonly Repeat[] = ["never", "daily", "weekly", "monthly", "yearly"];

export function DayPanel({ day, today, events, known, colors, names, language, t, onAdd, onEdit, onRemove }: {
  day: Day; today: Day; events: readonly Occurrence[];
  /** Whether the events of this month have arrived. */
  known: boolean; colors: ReadonlyMap<string, number>; names: ReadonlyMap<string, string>; language: Language; t: T;
  onAdd: () => void; onEdit: (id: string) => void; onRemove: (id: string, start: string | null) => void;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <>
      <header className="date">
        <h2>{say(day, language, { weekday: "long" })}</h2>
        <p>{say(day, language, { day: "numeric", month: "long", year: "numeric" })}</p>
      </header>
      {known && events.length === 0 && <Hint>{t(day === today ? "empty" : "emptyDay")}</Hint>}
      {events.length > 0 && (
        <ul className="list">
          {events.map((event) => {
            const key = event.event + event.start;
            const own = event.feed === null;
            return (
              <li key={key} data-color={event.dayOff ? "off" : own ? "own" : colors.get(event.feed ?? "") ?? "holiday"}>
                <h3>{event.title}</h3>
                <p>{event.dayOff ? t("dayOff") : event.allDay ? t("wholeDay") : span(event, day, language)}{event.repeats && own && <Again size={14} aria-label={t("repeats")} />}</p>
                {names.has(event.feed ?? "") && <p>{names.get(event.feed ?? "")}</p>}
                {event.place && <p><MapPin size={14} aria-hidden="true" />{event.place}</p>}
                {event.note && <p className="note">{event.note}</p>}
                {own && asking !== key && (
                  <div className="tools">
                    <Button kind="quiet" icon={Pencil} onClick={() => onEdit(event.event)}>{t("edit")}</Button>
                    <Button kind="quiet" icon={Trash2} onClick={() => setAsking(key)}>{t("remove")}</Button>
                  </div>
                )}
                {asking === key && (
                  <Ask danger text={t(event.repeats ? "removeWhich" : "removeAsk", { title: event.title })}>
                    <Button autoFocus kind="danger" onClick={() => { setAsking(null); onRemove(event.event, event.start); }}>{t(event.repeats ? "removeOne" : "remove")}</Button>
                    {event.repeats && <Button kind="danger" onClick={() => { setAsking(null); onRemove(event.event, null); }}>{t("removeAll")}</Button>}
                    <Button onClick={() => setAsking(null)}>{t("cancel")}</Button>
                  </Ask>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Actions fill><Button kind="primary" icon={Plus} onClick={onAdd}>{t("add")}</Button></Actions>
    </>
  );
}

function Pick<V extends string>({ label, value, options, onPick }: { label: string; value: V; options: ReadonlyArray<readonly [V, string]>; onPick: (value: V) => void }) {
  const id = useId();
  return (
    <div className="pick">
      <label htmlFor={id}>{label}</label>
      <span><select id={id} value={value} onChange={(event) => onPick(event.target.value as V)}>{options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}</select><ChevronDown size={16} aria-hidden="true" /></span>
    </div>
  );
}

export function EventForm({ draft, t, onChange, onSave, onCancel }: { draft: Draft; t: T; onChange: (draft: Draft) => void; onSave: () => void; onCancel: () => void }) {
  const [tried, setTried] = useState(false);
  const note = useId();
  const lacks = missing(draft);
  const set = (part: Partial<Draft>) => onChange({ ...draft, ...part });
  const times: readonly string[] = draft.allDay ? REMIND_DAYS : REMIND_TIMES;
  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); if (lacks) setTried(true); else onSave(); }}>
      <h2>{t(draft.id ? "editEvent" : "newEvent")}</h2>
      {draft.id && draft.repeat !== "never" && <Hint>{t("editAll")}</Hint>}
      <Field label={t("title")} autoFocus placeholder={t("titleHint")} maxLength={200} value={draft.title} onChange={(event) => set({ title: event.target.value })} />
      <Switch label={t("wholeDay")} on={draft.allDay} onChange={(on) => onChange(wholeDay(draft, on))} />
      <div className="pair">
        <Field type="date" label={t("from")} value={draft.from} onChange={(event) => onChange(event.target.value ? move(draft, { from: event.target.value }) : { ...draft, from: "" })} />
        <Field type="date" label={t("to")} value={draft.to} onChange={(event) => set({ to: event.target.value })} />
        {!draft.allDay && <Field type="time" label={t("begins")} value={draft.begins} onChange={(event) => onChange(event.target.value ? move(draft, { begins: event.target.value }) : { ...draft, begins: "" })} />}
        {!draft.allDay && <Field type="time" label={t("ends")} value={draft.ends} onChange={(event) => set({ ends: event.target.value })} />}
      </div>
      <div className="pair">
        <Pick label={t("remind")} value={draft.remind} options={times.map((time) => [time, t(`remind.${time}` as Parameters<T>[0])] as const)} onPick={(remind) => set({ remind })} />
        <Pick label={t("repeat")} value={draft.repeat} options={REPEATS.map((repeat) => [repeat, t(repeat)] as const)} onPick={(repeat) => set({ repeat })} />
      </div>
      <div className="ui-field">
        <label htmlFor={note}>{t("note")}</label>
        <textarea id={note} rows={3} value={draft.note} onChange={(event) => set({ note: event.target.value })} />
      </div>
      {tried && lacks && <Problem>{t(`missing.${lacks}`)}</Problem>}
      <Actions fill>
        <Button type="submit" kind="primary">{t("save")}</Button>
        <Button onClick={onCancel}>{t("cancel")}</Button>
      </Actions>
    </form>
  );
}
