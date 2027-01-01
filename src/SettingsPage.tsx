import { Actions, Ask, Box, Button, clock, Field, Form, IconButton, Problem, Section, Select, Settings, Switch, type SelfUpdate } from "@noah/ui";
import { RefreshCw, Trash2 } from "@noah/ui/signs";
import { calendar } from "@noah/ui/statues/calendar";
import { useState } from "react";
import { api, type Calendar, type Overview, type Settings as Set, type Trouble } from "./api";
import type { T } from "./i18n";
import licence from "../LICENSE?raw";

const parts = () => import("../THIRD_PARTY_NOTICES.txt?raw").then((file) => file.default);

/** The calendars that live elsewhere, and the field for one more. */
function Others({ overview, colors, t, keep, change }: { overview: Overview; colors: ReadonlyMap<string, number>; t: T; keep: (work: Promise<void>) => void; change: (part: Partial<Set>) => void }) {
  const [url, setUrl] = useState("");
  const [adding, setAdding] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const { calendars, settings } = overview;
  const add = async () => {
    setAdding(true);
    setTrouble(null);
    await api.addCalendar(url).then(() => setUrl(""), (why: Trouble) => setTrouble(why));
    setAdding(false);
  };
  const row = ({ id, name, on, checked, trouble }: Calendar) => (
    <div key={id} className="feed" data-color={colors.get(id)}>
      <Switch label={name} hint={!trouble && checked !== null && t("readAt", { time: clock(checked, settings.language) })} on={on} onChange={(on) => keep(api.switchCalendar(id, on))} />
      <IconButton kind="quiet" icon={Trash2} name={t("removeNamed", { title: name })} onClick={() => setAsking(id)} />
      {trouble && <Problem>{t(trouble)}</Problem>}
      {asking === id && (
        <Ask danger text={t("removeCalendarAsk", { title: name })} close={{ name: t("dismiss"), run: () => setAsking(null) }}>
          <Button kind="danger" onClick={() => { setAsking(null); keep(api.removeCalendar(id)); }}>{t("removeCalendar")}</Button>
        </Ask>
      )}
    </div>
  );
  return (
    <Section title={t("others")} actions={calendars.length > 0 && <Button icon={RefreshCw} turning={reading} disabled={reading} onClick={() => { setReading(true); void api.refresh().finally(() => setReading(false)); }}>{t("refresh")}</Button>}>
      <Box plain>
        {calendars.map(row)}
        {calendars.length > 0 && (
          <Select label={t("remindOthers")} value={String(settings.remindOthers)} options={[["null", t("remind.none")], ["10", t("remind.10")], ["30", t("remind.30")], ["60", t("remind.60")]]} onPick={(value) => change({ remindOthers: value === "null" ? null : Number(value) })} />
        )}
        <Form onSend={() => void add()}>
          <Field label={t("link")} hint={t("othersHint")} needed={t("missing.link")} placeholder="https://" value={url} onChange={(event) => setUrl(event.target.value)} />
          {trouble && <Problem>{t(trouble)}</Problem>}
          <Actions><Button type="submit" disabled={adding}>{t(adding ? "connecting" : "connect")}</Button></Actions>
        </Form>
      </Box>
    </Section>
  );
}

export function SettingsPage({ overview, self, colors, t, keep, close }: { overview: Overview; self: SelfUpdate; colors: ReadonlyMap<string, number>; t: T; keep: (work: Promise<void>) => void; close: () => void }) {
  const { settings } = overview;
  const change = (part: Partial<Set>) => keep(api.saveSettings({ ...settings, ...part }));
  return (
    <Settings of={calendar} name="Calendar" version={overview.version} language={settings.language} onLanguage={(language) => change({ language })}
      start={{ on: overview.startWithWindows, onChange: (on) => keep(api.setStartWithWindows(on)) }}
      work={<Switch label={t("keepRunning")} hint={t("keepHint")} on={settings.keepRunning} onChange={(keepRunning) => change({ keepRunning })} />}
      update={self} auto={settings.autoUpdate} onAuto={(autoUpdate) => change({ autoUpdate })} onCheck={() => void api.checkUpdate()} onInstall={() => void api.installUpdate()}
      licence={licence} parts={parts} onClose={close}>
      <Others overview={overview} colors={colors} t={t} keep={keep} change={change} />
      <Section title={t("daysOff")}>
        <Box plain>
          <Switch label={t("holidays")} on={settings.holidays} onChange={(holidays) => change({ holidays })} />
          {settings.holidays && overview.holidayTrouble && <Problem>{t(overview.holidayTrouble)}</Problem>}
          {settings.holidays && <Switch label={t("observances")} on={settings.observances} onChange={(observances) => change({ observances })} />}
          <Switch label={t("mondayFirst")} on={settings.mondayFirst} onChange={(mondayFirst) => change({ mondayFirst })} />
        </Box>
      </Section>
    </Settings>
  );
}
