/** The form for the user's own events. */
import { Actions, Ask, Button, Field, Form, Page, Problem, Select, Switch, TextArea, useEscape } from "@noah/ui";
import { useEffect, useRef, useState } from "react";
import type { Language, Repeat } from "./api";
import { say, type Day } from "./days";
import { missing, move, readTime, REMIND_DAYS, REMIND_TIMES, wholeDay, type Draft } from "./draft";
import type { T } from "./i18n";

const REPEATS: readonly Repeat[] = ["never", "daily", "weekly", "monthly", "yearly"];
const HALVES = Array.from({ length: 48 }, (_, at) => `${String(at >> 1).padStart(2, "0")}:${at % 2 ? "30" : "00"}`);

/** Always 24 hours, as in the month; what Windows offers follows its own language. */
function Time({ label, value, onPick }: { label: string; value: string; onPick: (value: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => { if (value) setText(value); }, [value]);
  const settle = () => { const time = readTime(text); setText(time ?? text); if ((time ?? "") !== value) onPick(time ?? ""); };
  return <Field label={label} value={text} suggestions={HALVES} inputMode="numeric" placeholder="09:30" maxLength={5} onFocus={(event) => event.target.select()}
    onChange={(event) => setText(event.target.value)} onBlur={settle} onKeyDown={(event) => { if (event.key === "Enter") settle(); }} />;
}

export function EventForm({ draft, language, t, onChange, onSave, onClose }: { draft: Draft; language: Language; t: T; onChange: (draft: Draft) => void; onSave: () => void; onClose: () => void }) {
  const [tried, setTried] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const first = useRef(draft);
  // What was typed is not thrown away by one key.
  const leave = () => { if (JSON.stringify(draft) === JSON.stringify(first.current)) onClose(); else setLeaving(true); };
  useEscape(leaving ? () => setLeaving(false) : leave);
  const lacks = missing(draft);
  const set = (part: Partial<Draft>) => onChange({ ...draft, ...part });
  // The field shows a date the way Windows is set, which can read either way round.
  const words = (day: Day) => day && say(day, language, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const times: readonly string[] = draft.allDay ? REMIND_DAYS : REMIND_TIMES;
  return (
    <Page title={t(draft.id ? "editEvent" : "newEvent")} lead={draft.id && draft.repeat !== "never" && t("editAll")}>
      <Form onSend={() => { if (lacks) setTried(true); else onSave(); }}>
        <Field label={t("title")} autoFocus needed={t("missing.title")} placeholder={t("titleHint")} maxLength={200} value={draft.title} onChange={(event) => set({ title: event.target.value })} />
        <Switch label={t("wholeDay")} on={draft.allDay} onChange={(on) => onChange(wholeDay(draft, on))} />
        <div className="pair">
          <Field type="date" label={t("from")} hint={words(draft.from)} value={draft.from} onChange={(event) => onChange(event.target.value ? move(draft, { from: event.target.value }) : { ...draft, from: "" })} />
          <Field type="date" label={t("to")} hint={words(draft.to)} value={draft.to} onChange={(event) => set({ to: event.target.value })} />
          {!draft.allDay && <Time label={t("begins")} value={draft.begins} onPick={(begins) => onChange(begins ? move(draft, { begins }) : { ...draft, begins })} />}
          {!draft.allDay && <Time label={t("ends")} value={draft.ends} onPick={(ends) => set({ ends })} />}
        </div>
        <div className="pair">
          <Select label={t("remind")} value={draft.remind} options={times.map((time) => [time, t(`remind.${time}` as Parameters<T>[0])] as const)} onPick={(remind) => set({ remind })} />
          <Select label={t("repeat")} value={draft.repeat} options={REPEATS.map((repeat) => [repeat, t(repeat)] as const)} onPick={(repeat) => set({ repeat })} />
        </div>
        <TextArea label={t("note")} rows={3} value={draft.note} onChange={(event) => set({ note: event.target.value })} />
        {tried && lacks && <Problem>{t(`missing.${lacks}`)}</Problem>}
        <div className="foot">
          {leaving ? (
            <Ask text={t("leaveAsk")} close={{ name: t("dismiss"), run: () => setLeaving(false) }}>
              <Button kind="primary" type="submit">{t("save")}</Button>
              <Button onClick={onClose}>{t("leave")}</Button>
            </Ask>
          ) : (
            <Actions>
              <Button type="submit" kind="primary">{t("save")}</Button>
              <Button onClick={leave}>{t("cancel")}</Button>
            </Actions>
          )}
        </div>
      </Form>
    </Page>
  );
}
