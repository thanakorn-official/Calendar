//! Reads the calendars other programs give out (iCalendar, RFC 5545): the events, and nothing else.

use crate::event::{Event, at};
use chrono::{DateTime, Duration, NaiveDate, NaiveDateTime, NaiveTime};
use rrule::Tz;
use windows::Win32::Globalization::ucal_getTimeZoneIDForWindowsID;
use windows::core::PCSTR;

#[derive(Debug, Default, PartialEq)]
pub struct Calendar {
    pub name: Option<String>,
    pub events: Vec<Event>,
}

/// One line: `NAME;PARAMETER=VALUE:VALUE`.
struct Line<'a> {
    name: String,
    parameters: Vec<(String, &'a str)>,
    value: &'a str,
}

impl<'a> Line<'a> {
    fn read(line: &'a str) -> Option<Self> {
        // A colon inside quotes belongs to a parameter.
        let mut quoted = false;
        let colon = line.char_indices().find_map(|(at, letter)| {
            quoted ^= letter == '"';
            (letter == ':' && !quoted).then_some(at)
        })?;
        let (head, value) = (&line[..colon], &line[colon + 1..]);
        let mut parts = head.split(';');
        let name = parts.next()?.to_ascii_uppercase();
        let parameters = parts
            .filter_map(|part| part.split_once('='))
            .map(|(key, value)| (key.to_ascii_uppercase(), value.trim_matches('"')))
            .collect();
        Some(Self {
            name,
            parameters,
            value,
        })
    }

    fn parameter(&self, key: &str) -> Option<&'a str> {
        let mut all = self.parameters.iter();
        all.find(|(name, _)| name == key).map(|(_, value)| *value)
    }
}

/// `\n`, `\,`, `\;` and `\\` are written with a backslash.
fn plain(text: &str) -> String {
    let mut letters = text.chars();
    let mut plain = String::with_capacity(text.len());
    while let Some(letter) = letters.next() {
        match (letter == '\\').then(|| letters.next()).flatten() {
            Some('n' | 'N') => plain.push('\n'),
            Some(other) => plain.push(other),
            None => plain.push(letter),
        }
    }
    // Some titles begin with a space that has no width.
    let blank = |letter: char| letter.is_whitespace() || letter == '\u{200b}';
    plain.trim_matches(blank).into()
}

/// Outlook names time zones as Windows does.
fn windows_zone(name: &str) -> Option<chrono_tz::Tz> {
    let name: Vec<u16> = name.encode_utf16().chain([0]).collect();
    let mut found = [0u16; 64];
    let mut status = Default::default();
    let length = unsafe {
        ucal_getTimeZoneIDForWindowsID(
            name.as_ptr(),
            -1,
            PCSTR::null(),
            found.as_mut_ptr(),
            found.len() as i32,
            &mut status,
        )
    };
    String::from_utf16_lossy(found.get(..length as usize)?)
        .parse()
        .ok()
}

/// A zone nobody knows is taken for the one of this PC.
fn zone(name: &str) -> Tz {
    // Some write `/mozilla.org/20050126_1/Asia/Bangkok`.
    let ends = name.match_indices('/').map(|(at, _)| &name[at + 1..]);
    std::iter::once(name)
        .chain(ends)
        .find_map(|name| name.parse::<chrono_tz::Tz>().ok())
        .or_else(|| windows_zone(name))
        .map_or(Tz::LOCAL, Into::into)
}

/// The time, and whether it is a whole day.
fn time(value: &str, named: Option<&str>) -> Option<(DateTime<Tz>, bool)> {
    let value = value.trim();
    if value.len() == 8 {
        let day = NaiveDate::parse_from_str(value, "%Y%m%d").ok()?;
        return Some((at(Tz::UTC, day.and_time(NaiveTime::MIN))?, true));
    }
    let utc = value.strip_suffix('Z');
    let time = NaiveDateTime::parse_from_str(utc.unwrap_or(value), "%Y%m%dT%H%M%S").ok()?;
    let zone = match (utc, named) {
        (Some(_), _) => Tz::UTC,
        (None, Some(name)) => zone(name),
        (None, None) => Tz::LOCAL,
    };
    Some((at(zone, time)?, false))
}

/// `P1W`, `P1DT2H30M`.
fn duration(text: &str) -> Option<Duration> {
    let mut total = Duration::zero();
    let mut number = String::new();
    for letter in text.trim_start_matches('+').strip_prefix('P')?.chars() {
        if letter.is_ascii_digit() {
            number.push(letter);
            continue;
        }
        if letter == 'T' {
            continue;
        }
        let count: i64 = std::mem::take(&mut number).parse().ok()?;
        total += match letter {
            'W' => Duration::try_weeks(count)?,
            'D' => Duration::try_days(count)?,
            'H' => Duration::try_hours(count)?,
            'M' => Duration::try_minutes(count)?,
            'S' => Duration::try_seconds(count)?,
            _ => return None,
        };
    }
    Some(total)
}

/// What is known of an event while its lines are read.
#[derive(Default)]
struct Draft {
    uid: String,
    title: String,
    note: String,
    place: String,
    start: Option<(DateTime<Tz>, bool)>,
    end: Option<DateTime<Tz>>,
    length: Option<Duration>,
    rule: Option<String>,
    except: Vec<DateTime<Tz>>,
    /// This is one time of a repeated event that was moved or changed.
    replaces: Option<DateTime<Tz>>,
    cancelled: bool,
}

impl Draft {
    fn take(&mut self, line: &Line) {
        let at = || time(line.value, line.parameter("TZID"));
        match line.name.as_str() {
            "UID" => self.uid = line.value.trim().into(),
            "SUMMARY" => self.title = plain(line.value),
            "DESCRIPTION" => self.note = plain(line.value),
            "LOCATION" => self.place = plain(line.value),
            "DTSTART" => self.start = at(),
            "DTEND" => self.end = at().map(|(end, _)| end),
            "DURATION" => self.length = duration(line.value.trim()),
            "RRULE" => self.rule = Some(line.value.trim().into()),
            "EXDATE" => {
                let zone = line.parameter("TZID");
                let times = line.value.split(',').filter_map(|text| time(text, zone));
                self.except.extend(times.map(|(time, _)| time));
            }
            "RECURRENCE-ID" => self.replaces = at().map(|(time, _)| time),
            "STATUS" => self.cancelled = line.value.trim().eq_ignore_ascii_case("CANCELLED"),
            _ => {}
        }
    }
}

/// None if this is no calendar.
pub fn read(text: &str) -> Option<Calendar> {
    // Long lines go on in the next one, which then starts with a space.
    let text = text.trim_start_matches('\u{feff}').replace("\r\n", "\n");
    let text = text.replace("\n ", "").replace("\n\t", "");
    if !text.trim_start().starts_with("BEGIN:VCALENDAR") {
        return None;
    }
    let mut calendar = Calendar::default();
    let mut drafts: Vec<Draft> = Vec::new();
    let mut draft: Option<Draft> = None;
    // Alarms are inside events and have descriptions of their own.
    let mut inside = 0;
    for line in text.lines().filter_map(Line::read) {
        match (line.name.as_str(), line.value.trim()) {
            ("BEGIN", "VEVENT") => draft = Some(Draft::default()),
            ("END", "VEVENT") => drafts.extend(draft.take()),
            ("BEGIN", _) => inside += 1,
            ("END", _) => inside -= 1,
            ("X-WR-CALNAME", name) if draft.is_none() => calendar.name = Some(plain(name)),
            _ => {
                if let Some(draft) = draft.as_mut().filter(|_| inside <= 1) {
                    draft.take(&line);
                }
            }
        }
    }
    let moved: Vec<(String, DateTime<Tz>)> = (drafts.iter())
        .filter_map(|draft| Some((draft.uid.clone(), draft.replaces?)))
        .collect();
    let events = drafts
        .into_iter()
        .enumerate()
        .filter_map(|(number, draft)| {
            let (start, all_day) = draft.start.filter(|_| !draft.cancelled)?;
            let mut except = draft.except;
            if draft.replaces.is_none() {
                let mine = moved.iter().filter(|(uid, _)| *uid == draft.uid);
                except.extend(mine.map(|(_, time)| *time));
            }
            // A day without an end is one day long, a time without one is a moment.
            let length = (draft.end.map(|end| end - start))
                .or(draft.length)
                .unwrap_or(Duration::days(i64::from(all_day)));
            Some(Event {
                // A moved time shares its uid with the rest.
                id: format!("{}#{number}", draft.uid),
                title: draft.title,
                note: draft.note,
                place: draft.place,
                start,
                length: length.max(Duration::zero()),
                all_day,
                rule: draft.rule.filter(|_| draft.replaces.is_none()),
                except,
            })
        });
    calendar.events = events.collect();
    Some(calendar)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::event::tests::time as clock;

    fn calendar(events: &str) -> String {
        format!("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:Work\\, mostly\r\n{events}END:VCALENDAR\r\n")
            .replace('|', "\r\n")
    }

    fn utc(event: &Event) -> String {
        event.start.naive_utc().format("%Y-%m-%d %H:%M").to_string()
    }

    #[test]
    fn events_are_read_with_their_words() {
        let text = calendar(
            "BEGIN:VEVENT|UID:1|DTSTART;TZID=Asia/Bangkok:20261225T140000|DTEND;TZID=Asia/Bangkok:20261225T153000|\
             SUMMARY:\u{200b}Plan\\; talk|DESCRIPTION:One\\nTwo very long li|  ne|LOCATION;X=\"a:b\":Room 1|\
             BEGIN:VALARM|DESCRIPTION:Not this|END:VALARM|END:VEVENT|",
        );
        let calendar = read(&text).unwrap();
        assert_eq!(calendar.name.as_deref(), Some("Work, mostly"));
        let [event] = &calendar.events[..] else {
            panic!("{:?}", calendar.events)
        };
        assert_eq!(event.title, "Plan; talk");
        assert_eq!(event.note, "One\nTwo very long li ne");
        assert_eq!(event.place, "Room 1");
        assert_eq!(utc(event), "2026-12-25 07:00");
        assert_eq!((event.length.num_minutes(), event.all_day), (90, false));
    }

    #[test]
    fn times_are_written_in_many_ways() {
        for (line, start) in [
            ("DTSTART:20261225T070000Z", "2026-12-25 07:00"),
            (
                "DTSTART;TZID=SE Asia Standard Time:20261225T140000",
                "2026-12-25 07:00",
            ),
            (
                "DTSTART;TZID=\"/x.org/1/Asia/Tokyo\":20261225T160000",
                "2026-12-25 07:00",
            ),
            ("DTSTART;VALUE=DATE:20261225", "2026-12-25 00:00"),
        ] {
            let text = calendar(&format!("BEGIN:VEVENT|{line}|END:VEVENT|"));
            assert_eq!(utc(&read(&text).unwrap().events[0]), start, "{line}");
        }
        assert_eq!(duration("P1DT2H30M"), Some(Duration::minutes(1590)));
        assert_eq!(duration("P2W"), Some(Duration::weeks(2)));
        assert_eq!(duration("soon"), None);
    }

    #[test]
    fn a_moved_time_takes_the_place_of_the_old_one() {
        let text = calendar(
            "BEGIN:VEVENT|UID:1|DTSTART:20261201T020000Z|DTEND:20261201T030000Z|RRULE:FREQ=DAILY;COUNT=5|\
             EXDATE:20261202T020000Z|END:VEVENT|\
             BEGIN:VEVENT|UID:1|RECURRENCE-ID:20261203T020000Z|DTSTART:20261220T020000Z|END:VEVENT|\
             BEGIN:VEVENT|UID:2|DTSTART:20261201T020000Z|STATUS:CANCELLED|END:VEVENT|",
        );
        let events = read(&text).unwrap().events;
        let count = |event: &Event| {
            event
                .within(clock("2026-11-01 00:00"), clock("2027-02-01 00:00"))
                .len()
        };
        assert_eq!(events.iter().map(count).collect::<Vec<_>>(), [3, 1]);
        assert_ne!(events[0].id, events[1].id);
    }

    #[test]
    fn what_is_no_calendar_is_told_apart_from_an_empty_one() {
        assert_eq!(read("<!doctype html>"), None);
        assert_eq!(read(&calendar("")).unwrap().events, []);
        // Broken lines are skipped.
        let text = calendar("BEGIN:VEVENT|nonsense|DTSTART:never|END:VEVENT|");
        assert_eq!(read(&text).unwrap().events, []);
    }
}
