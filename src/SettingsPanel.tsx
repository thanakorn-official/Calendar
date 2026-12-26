import { About, Ask, Button, Choice, Field, Hint, IconButton, PanelTitle, Problem, Switch } from "@noah/ui";
import { RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { api, type Overview, type SelfUpdate, type Settings, type Trouble } from "./api";
import type { T } from "./i18n";
import licence from "../LICENSE?raw";

const parts = () => import("../THIRD_PARTY_NOTICES.txt?raw").then((file) => file.default);

function selfText(self: SelfUpdate, t: T): string {
  if (self.step === "failed") return t(`self.${self.reason}`);
  if (self.step === "downloading") return t("self.downloading", { percent: self.percent });
  if (self.step === "available" || self.step === "ready") return "";
  return t(`self.${self.step}`);
}

function Others({ overview, colors, t, keep }: { overview: Overview; colors: ReadonlyMap<string, number>; t: T; keep: (work: Promise<void>) => void }) {
  const [url, setUrl] = useState("");
  const [adding, setAdding] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const add = async () => {
    setAdding(true);
    setTrouble(null);
    await api.addCalendar(url).then(() => setUrl(""), (why: Trouble) => setTrouble(why));
    setAdding(false);
  };
  const time = (checked: number) => new Date(checked).toLocaleTimeString(overview.settings.language, { hour: "2-digit", minute: "2-digit" });
  return (
    <section>
      <header><h2>{t("others")}</h2>{overview.calendars.length > 0 && <IconButton icon={RefreshCw} name={t("refresh")} turning={reading} disabled={reading} onClick={() => { setReading(true); void api.refresh().finally(() => setReading(false)); }} />}</header>
      {overview.calendars.length > 0 && (
        <ul className="calendars">
          {overview.calendars.map((calendar) => (
            <li key={calendar.id} data-color={colors.get(calendar.id)}>
              <Switch label={calendar.name} on={calendar.on} onChange={(on) => keep(api.switchCalendar(calendar.id, on))} />
              <IconButton kind="quiet" icon={Trash2} name={t("removeNamed", { title: calendar.name })} onClick={() => setAsking(calendar.id)} />
              {calendar.trouble ? <Problem>{t(calendar.trouble)}</Problem> : calendar.checked !== null && <Hint>{t("readAt", { time: time(calendar.checked) })}</Hint>}
              {asking === calendar.id && (
                <Ask danger text={t("removeCalendarAsk", { title: calendar.name })} close={{ name: t("dismiss"), run: () => setAsking(null) }}>
                  <Button kind="danger" onClick={() => { setAsking(null); keep(api.removeCalendar(calendar.id)); }}>{t("removeCalendar")}</Button>
                </Ask>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(event) => { event.preventDefault(); void add(); }}>
        <Field label={t("link")} hint={t("othersHint")} placeholder="https://" value={url} onChange={(event) => setUrl(event.target.value)} />
        {trouble && <Problem>{t(trouble)}</Problem>}
        <Button type="submit" disabled={adding || !url.trim()}>{t(adding ? "connecting" : "connect")}</Button>
      </form>
    </section>
  );
}

export function SettingsPanel({ overview, self, colors, t, keep, close }: { overview: Overview; self: SelfUpdate; colors: ReadonlyMap<string, number>; t: T; keep: (work: Promise<void>) => void; close: () => void }) {
  const { settings } = overview;
  const change = (part: Partial<Settings>) => keep(api.saveSettings({ ...settings, ...part }));
  return (
    <>
      <PanelTitle title={t("settings")} close={{ name: t("closeSettings"), run: close }} />
      <Others overview={overview} colors={colors} t={t} keep={keep} />
      <section>
        <Switch label={t("holidays")} on={settings.holidays} onChange={(holidays) => change({ holidays })} />
        {settings.holidays && overview.holidayTrouble && <Problem>{t(overview.holidayTrouble)}</Problem>}
        {settings.holidays && <Switch label={t("observances")} on={settings.observances} onChange={(observances) => change({ observances })} />}
        <Switch label={t("mondayFirst")} on={settings.mondayFirst} onChange={(mondayFirst) => change({ mondayFirst })} />
        {overview.calendars.length > 0 && (
          <Choice label={t("remindOthers")} value={String(settings.remindOthers)} options={[["null", t("remind.none")], ["10", t("remind.10")], ["30", t("remind.30")], ["60", t("remind.60")]]} onPick={(value) => change({ remindOthers: value === "null" ? null : Number(value) })} />
        )}
        <Switch label={t("keepRunning")} on={settings.keepRunning} onChange={(keepRunning) => change({ keepRunning })} />
        <Switch label={t("startWithWindows")} on={overview.startWithWindows} onChange={(on) => keep(api.setStartWithWindows(on))} />
        <Switch label={t("autoUpdate")} on={settings.autoUpdate} onChange={(autoUpdate) => change({ autoUpdate })} />
        <Choice label={t("language")} value={settings.language} options={[["th", "ไทย"], ["en", "English"]]} onPick={(language) => change({ language })} />
        <div className="version">
          <Hint role="status">{t("version", { version: overview.version })} {selfText(self, t)}</Hint>
          <Button disabled={self.step === "checking" || self.step === "downloading"} onClick={() => void api.checkUpdate()}>{t("check")}</Button>
        </div>
        <About of="calendar" name="Calendar" language={settings.language} licence={licence} parts={parts} />
      </section>
    </>
  );
}
