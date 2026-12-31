//! Calendars from elsewhere, read again and again from their address. The last answer stays on this PC, so
//! they are there without the internet too.

use crate::event::{Event, Occurrence};
use crate::ics;
use crate::settings::{Language, Settings};
use chrono::NaiveDateTime;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// The calendar of Thai holidays, which is not in the user's list.
pub const HOLIDAYS: &str = "holidays";
const LARGEST: usize = 32 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Feed {
    pub id: String,
    pub name: String,
    /// Whoever has this can read the calendar, so it never goes to the window or into a message.
    pub url: String,
    pub on: bool,
}

/// Why a calendar could not be read.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Trouble {
    /// What was typed is no address.
    Address,
    Offline,
    /// The address answers, but not to us.
    Refused,
    NoCalendar,
    Disk,
}

/// A link such as `webcal://…` or `https://…`. Without encryption anyone on the way could read along.
pub fn address(text: &str) -> Result<String, Trouble> {
    let text = text.trim();
    let rest = ["webcal://", "webcals://", "https://"]
        .iter()
        .find_map(|start| {
            text.get(..start.len())?
                .eq_ignore_ascii_case(start)
                .then(|| &text[start.len()..])
        });
    let url = format!("https://{}", rest.ok_or(Trouble::Address)?);
    let host = reqwest::Url::parse(&url).map_err(|_| Trouble::Address)?;
    host.host_str().ok_or(Trouble::Address)?;
    Ok(url)
}

fn holidays(language: Language) -> &'static str {
    match language {
        Language::Th => {
            "https://calendar.google.com/calendar/ical/th.th%23holiday%40group.v.calendar.google.com/public/basic.ics"
        }
        Language::En => {
            "https://calendar.google.com/calendar/ical/en.th%23holiday%40group.v.calendar.google.com/public/basic.ics"
        }
    }
}

pub struct Web(reqwest::Client);

impl Web {
    pub fn new() -> Self {
        let client = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(15))
            .read_timeout(Duration::from_secs(30))
            .build();
        Self(client.unwrap_or_default())
    }

    pub async fn get(&self, url: &str) -> Result<String, Trouble> {
        let mut answer = self.0.get(url).send().await.map_err(|_| Trouble::Offline)?;
        if !answer.status().is_success() {
            return Err(Trouble::Refused);
        }
        let mut bytes = Vec::new();
        while let Some(more) = answer.chunk().await.map_err(|_| Trouble::Offline)? {
            if bytes.len() + more.len() > LARGEST {
                return Err(Trouble::NoCalendar);
            }
            bytes.extend_from_slice(&more);
        }
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    }
}

#[derive(Default)]
struct Read {
    events: Vec<Event>,
    /// When it was last read, in milliseconds since 1970.
    checked: Option<i64>,
    trouble: Option<Trouble>,
}

/// What the window shows of a calendar.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct View {
    pub id: String,
    pub name: String,
    pub on: bool,
    pub checked: Option<i64>,
    pub trouble: Option<Trouble>,
}

pub struct Feeds {
    folder: PathBuf,
    pub list: Vec<Feed>,
    read: HashMap<String, Read>,
}

impl Feeds {
    /// The user's list and what is still known of each calendar.
    pub fn load(data: &Path) -> Self {
        let folder = data.join("calendars");
        let list: Vec<Feed> = noah_kit::files::load(&data.join("calendars.json"));
        let mut feeds = Self {
            folder,
            list,
            read: HashMap::new(),
        };
        let ids = feeds.list.iter().map(|feed| feed.id.clone());
        for id in ids.chain([HOLIDAYS.into()]).collect::<Vec<_>>() {
            let file = feeds.file(&id);
            let calendar = std::fs::read_to_string(&file)
                .ok()
                .and_then(|text| ics::read(&text));
            let time = std::fs::metadata(&file).and_then(|file| file.modified());
            let read = Read {
                events: calendar.unwrap_or_default().events,
                checked: time
                    .ok()
                    .map(|time| chrono::DateTime::<chrono::Utc>::from(time).timestamp_millis()),
                trouble: None,
            };
            feeds.read.insert(id, read);
        }
        feeds
    }

    /// `id` is one this program made up, so it is safe in a path.
    fn file(&self, id: &str) -> PathBuf {
        self.folder.join(format!("{id}.ics"))
    }

    fn save_list(&self) -> Result<(), Trouble> {
        let file = self.folder.with_file_name("calendars.json");
        noah_kit::files::save(&file, &self.list).map_err(|_| Trouble::Disk)
    }

    /// Id and address of everything there is to read.
    pub fn wanted(&self, settings: &Settings) -> Vec<(String, String)> {
        let own = self.list.iter().filter(|feed| feed.on);
        let own = own.map(|feed| (feed.id.clone(), feed.url.clone()));
        let days =
            (settings.holidays).then(|| (HOLIDAYS.into(), holidays(settings.language).into()));
        days.into_iter().chain(own).collect()
    }

    /// Takes in what an address answered. After a failure the last good answer stays.
    pub fn take(
        &mut self,
        id: &str,
        answer: Result<String, Trouble>,
        now: i64,
    ) -> Result<(), Trouble> {
        let calendar = answer.and_then(|text| {
            let calendar = ics::read(&text).ok_or(Trouble::NoCalendar)?;
            Ok((text, calendar))
        });
        let file = self.file(id);
        let read = self.read.entry(id.into()).or_default();
        match calendar {
            Ok((text, calendar)) => {
                *read = Read {
                    events: calendar.events,
                    checked: Some(now),
                    trouble: None,
                };
                let _ = std::fs::create_dir_all(&self.folder);
                std::fs::write(file, text).map_err(|_| Trouble::Disk)
            }
            Err(trouble) => {
                read.trouble = Some(trouble);
                Err(trouble)
            }
        }
    }

    /// Adds the calendar that `url` answered with.
    pub fn add(&mut self, url: String, text: String, now: i64) -> Result<(), Trouble> {
        let calendar = ics::read(&text).ok_or(Trouble::NoCalendar)?;
        if self.list.iter().any(|feed| feed.url == url) {
            return Ok(());
        }
        let host = reqwest::Url::parse(&url).ok();
        let host = host
            .and_then(|url| url.host_str().map(String::from))
            .unwrap_or_default();
        let name = calendar
            .name
            .filter(|name| !name.is_empty())
            .unwrap_or(host);
        let number = (1..).find(|n| self.list.iter().all(|feed| feed.id != format!("c{n}")));
        let id = format!("c{}", number.unwrap_or_default());
        self.list.push(Feed {
            id: id.clone(),
            name,
            url,
            on: true,
        });
        self.save_list().inspect_err(|_| {
            self.list.pop();
        })?;
        self.take(&id, Ok(text), now)
    }

    pub fn switch(&mut self, id: &str, on: bool) -> Result<(), Trouble> {
        for feed in self.list.iter_mut().filter(|feed| feed.id == id) {
            feed.on = on;
        }
        self.save_list()
    }

    pub fn remove(&mut self, id: &str) -> Result<(), Trouble> {
        self.list.retain(|feed| feed.id != id);
        self.read.remove(id);
        let _ = std::fs::remove_file(self.file(id));
        self.save_list()
    }

    pub fn view(&self) -> Vec<View> {
        (self.list.iter())
            .map(|feed| {
                let read = self.read.get(&feed.id);
                View {
                    id: feed.id.clone(),
                    name: feed.name.clone(),
                    on: feed.on,
                    checked: read.and_then(|read| read.checked),
                    trouble: read.and_then(|read| read.trouble),
                }
            })
            .collect()
    }

    pub fn holiday_trouble(&self) -> Option<Trouble> {
        self.read.get(HOLIDAYS)?.trouble
    }

    pub fn within(
        &self,
        from: NaiveDateTime,
        to: NaiveDateTime,
        settings: &Settings,
    ) -> Vec<Occurrence> {
        let mut found = Vec::new();
        for (id, _) in self.wanted(settings) {
            let Some(read) = self.read.get(&id) else {
                continue;
            };
            for mut one in read.events.iter().flat_map(|event| event.within(from, to)) {
                if id == HOLIDAYS {
                    // Google says which is which in the first words of the note, and nothing else there.
                    let note = std::mem::take(&mut one.note);
                    one.day_off = !["วันสำคัญ", "Observance"]
                        .iter()
                        .any(|kind| note.starts_with(kind));
                    if !one.day_off && !settings.observances {
                        continue;
                    }
                    // Google writes New Year's Day with the wrong vowel, in a way that no Thai word is written.
                    one.title = one.title.replace("ขื้น", "ขึ้น");
                }
                one.feed = Some(id.clone());
                found.push(one);
            }
        }
        found
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::event::tests::time;

    const WORK: &str = "BEGIN:VCALENDAR\nX-WR-CALNAME:Work\nBEGIN:VEVENT\nUID:1\nDTSTART:20261225T020000Z\n\
        SUMMARY:Talk\nEND:VEVENT\nEND:VCALENDAR\n";

    fn december(feeds: &Feeds, settings: &Settings) -> Vec<(String, bool)> {
        let found = feeds.within(time("2026-12-01 00:00"), time("2027-01-01 00:00"), settings);
        found
            .into_iter()
            .map(|one| (one.title, one.day_off))
            .collect()
    }

    #[test]
    fn only_addresses_nobody_can_listen_in_on_are_taken() {
        assert_eq!(
            address(" webcal://a.example/x.ics ").as_deref(),
            Ok("https://a.example/x.ics")
        );
        assert_eq!(
            address("HTTPS://a.example/x?y=1").as_deref(),
            Ok("https://a.example/x?y=1")
        );
        for text in [
            "",
            "http://a.example/x.ics",
            "file:///c:/x.ics",
            "https://",
            "ปฏิทิน",
            "calendar",
        ] {
            assert_eq!(address(text), Err(Trouble::Address), "{text}");
        }
    }

    #[test]
    fn a_calendar_is_kept_and_survives_a_failure() {
        let dir = tempfile::tempdir().unwrap();
        let settings = Settings::default();
        let mut feeds = Feeds::load(dir.path());
        assert_eq!(
            feeds.add("https://a.example/1".into(), "<html>".into(), 1),
            Err(Trouble::NoCalendar)
        );
        feeds
            .add("https://a.example/1".into(), WORK.into(), 1)
            .unwrap();
        feeds
            .add("https://a.example/1".into(), WORK.into(), 1)
            .unwrap();
        feeds
            .add("https://a.example/2".into(), WORK.into(), 1)
            .unwrap();
        assert_eq!(
            feeds.take("c1", Err(Trouble::Offline), 2),
            Err(Trouble::Offline)
        );
        let view = feeds.view();
        assert_eq!(
            (view.len(), &*view[0].name, view[0].checked),
            (2, "Work", Some(1))
        );
        assert_eq!(
            (view[0].trouble, view[1].trouble),
            (Some(Trouble::Offline), None)
        );
        assert_eq!(december(&feeds, &settings).len(), 2);
        feeds.switch("c2", false).unwrap();

        let mut again = Feeds::load(dir.path());
        assert_eq!(again.list, feeds.list);
        assert_eq!(december(&again, &settings), [("Talk".into(), false)]);
        again.remove("c1").unwrap();
        assert_eq!(december(&Feeds::load(dir.path()), &settings), []);
        assert!(!dir.path().join("calendars/c1.ics").exists());
    }

    #[test]
    fn holidays_and_observances_are_told_apart() {
        let dir = tempfile::tempdir().unwrap();
        let mut feeds = Feeds::load(dir.path());
        let day = |day: u8, title: &str, note: &str| {
            format!(
                "BEGIN:VEVENT\nUID:{day}\nDTSTART;VALUE=DATE:202612{day:02}\nSUMMARY:{title}\nDESCRIPTION:{note}\nEND:VEVENT\n"
            )
        };
        let text = format!(
            "BEGIN:VCALENDAR\n{}{}END:VCALENDAR\n",
            day(10, "Constitution Day", "Public holiday"),
            day(25, "Christmas", "Observance\\nTo hide observances")
        );
        feeds.take(HOLIDAYS, Ok(text), 1).unwrap();
        let mut settings = Settings::default();
        let day_off = ("Constitution Day".into(), true);
        assert_eq!(
            december(&feeds, &settings),
            [day_off.clone(), ("Christmas".into(), false)]
        );
        settings.observances = false;
        assert_eq!(december(&feeds, &settings), [day_off]);
        settings.holidays = false;
        assert_eq!(december(&feeds, &settings), []);
        assert_eq!(feeds.view(), []);
    }

    #[test]
    fn new_years_day_is_spelled_right() {
        let dir = tempfile::tempdir().unwrap();
        let mut feeds = Feeds::load(dir.path());
        let text = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:1\nDTSTART;VALUE=DATE:20261231\nSUMMARY:วันก่อนวันขื้นปีใหม่\n\
            DESCRIPTION:วันหยุดนักขัตฤกษ์\nEND:VEVENT\nEND:VCALENDAR\n";
        feeds.take(HOLIDAYS, Ok(text.into()), 1).unwrap();
        let right = ("วันก่อนวันขึ้นปีใหม่".into(), true);
        assert_eq!(december(&feeds, &Settings::default()), [right]);
    }
}
