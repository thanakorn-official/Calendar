//! An event wherever it came from, and the days it falls on. Times are the ones on this PC's clock.

use chrono::{DateTime, Duration, NaiveDateTime, TimeZone};
use rrule::{RRule, RRuleSet, Tz, Unvalidated};
use serde::{Deserialize, Serialize};
use std::str::FromStr;

/// More than this many times in one look is a mistake in the event, not a plan.
const MOST: u16 = 1000;

#[derive(Debug, Clone, PartialEq)]
pub struct Event {
    pub id: String,
    pub title: String,
    pub note: String,
    pub place: String,
    /// In the event's own time zone, so that one at 9:00 in London stays at 9:00 there all year.
    /// Whole days are at midnight UTC and mean the day itself.
    pub start: DateTime<Tz>,
    pub length: Duration,
    pub all_day: bool,
    /// An RRULE without its name.
    pub rule: Option<String>,
    pub except: Vec<DateTime<Tz>>,
}

/// One time an event happens.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Occurrence {
    pub event: String,
    /// `None` for the user's own, otherwise the calendar it is from.
    pub feed: Option<String>,
    pub title: String,
    pub note: String,
    pub place: String,
    pub start: NaiveDateTime,
    /// The first moment after it.
    pub end: NaiveDateTime,
    pub all_day: bool,
    pub repeats: bool,
    /// A public holiday.
    pub day_off: bool,
}

fn on_this_clock(time: DateTime<Tz>, all_day: bool) -> NaiveDateTime {
    if all_day {
        time.naive_utc()
    } else {
        time.with_timezone(&Tz::LOCAL).naive_local()
    }
}

/// The time a clock in `zone` shows as `time`. One that is skipped in spring moves on by an hour.
pub fn at(zone: Tz, time: NaiveDateTime) -> Option<DateTime<Tz>> {
    let find = |time| zone.from_local_datetime(&time).earliest();
    find(time).or_else(|| find(time + Duration::hours(1)))
}

/// `UNTIL` has to be in UTC for the rules here, and calendars write it in three ways.
fn split_until(rule: &str) -> (String, Option<&str>) {
    let is_until = |part: &&str| part.to_ascii_uppercase().starts_with("UNTIL=");
    let rest: Vec<&str> = rule.split(';').filter(|part| !is_until(part)).collect();
    let until = rule.split(';').find(is_until).map(|part| &part[6..]);
    (rest.join(";"), until)
}

fn until(text: &str, zone: Tz) -> Option<DateTime<Tz>> {
    let time = |text, form| NaiveDateTime::parse_from_str(text, form).ok();
    let found = if let Some(utc) = text.strip_suffix('Z') {
        at(Tz::UTC, time(utc, "%Y%m%dT%H%M%S")?)?
    } else if text.len() == 8 {
        // The whole of that day still counts.
        at(zone, time(&format!("{text}T235959"), "%Y%m%dT%H%M%S")?)?
    } else {
        at(zone, time(text, "%Y%m%dT%H%M%S")?)?
    };
    let zone = if zone.is_local() { Tz::LOCAL } else { Tz::UTC };
    Some(found.with_timezone(&zone))
}

impl Event {
    /// Every start that is after `from` and before `to`.
    fn starts(&self, from: DateTime<Tz>, to: DateTime<Tz>) -> Vec<DateTime<Tz>> {
        let once = || Vec::from_iter((self.start > from && self.start < to).then_some(self.start));
        let Some(rule) = &self.rule else {
            return once();
        };
        let (rule, end) = split_until(rule);
        let Ok(mut rule) = RRule::<Unvalidated>::from_str(&rule) else {
            return once();
        };
        if let Some(end) = end.and_then(|end| until(end, self.start.timezone())) {
            rule = rule.until(end);
        }
        let Ok(rule) = rule.validate(self.start) else {
            return once();
        };
        let set = RRuleSet::new(self.start)
            .rrule(rule)
            .set_exdates(self.except.clone());
        let mut starts = set.after(from).before(to).all(MOST).dates;
        starts.retain(|start| *start > from && *start < to);
        starts
    }

    /// Every time it touches the days from `from` until `to`.
    pub fn within(&self, from: NaiveDateTime, to: NaiveDateTime) -> Vec<Occurrence> {
        let zone = if self.all_day { Tz::UTC } else { Tz::LOCAL };
        let (Some(first), Some(last)) = (at(zone, from), at(zone, to)) else {
            return Vec::new();
        };
        // Something without a length still belongs to the moment it is at.
        let reach = self.length.max(Duration::seconds(1));
        (self.starts(first - reach, last).into_iter())
            .map(|start| Occurrence {
                event: self.id.clone(),
                feed: None,
                title: self.title.clone(),
                note: self.note.clone(),
                place: self.place.clone(),
                start: on_this_clock(start, self.all_day),
                end: on_this_clock(start + self.length, self.all_day),
                all_day: self.all_day,
                repeats: self.rule.is_some(),
                day_off: false,
            })
            .collect()
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Repeat {
    #[default]
    Never,
    Daily,
    Weekly,
    Monthly,
    Yearly,
}

/// An event the user made here.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Own {
    /// Empty until it is saved for the first time.
    pub id: String,
    pub title: String,
    pub note: String,
    pub start: NaiveDateTime,
    /// The first moment after it.
    pub end: NaiveDateTime,
    pub all_day: bool,
    pub repeat: Repeat,
    /// Minutes before the start, or after it if negative: a whole day starts at midnight.
    pub remind: Option<i32>,
    /// Starts taken out of the repetition.
    pub except: Vec<NaiveDateTime>,
}

impl Own {
    pub fn event(&self) -> Option<Event> {
        let zone = if self.all_day { Tz::UTC } else { Tz::LOCAL };
        let rule = match self.repeat {
            Repeat::Never => None,
            Repeat::Daily => Some("FREQ=DAILY"),
            Repeat::Weekly => Some("FREQ=WEEKLY"),
            Repeat::Monthly => Some("FREQ=MONTHLY"),
            Repeat::Yearly => Some("FREQ=YEARLY"),
        };
        Some(Event {
            id: self.id.clone(),
            title: self.title.clone(),
            note: self.note.clone(),
            place: String::new(),
            start: at(zone, self.start)?,
            length: (self.end - self.start).max(Duration::zero()),
            all_day: self.all_day,
            rule: rule.map(Into::into),
            except: self
                .except
                .iter()
                .filter_map(|time| at(zone, *time))
                .collect(),
        })
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub fn time(text: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M").unwrap()
    }

    pub fn own(start: &str, end: &str, repeat: Repeat) -> Own {
        Own {
            id: "a".into(),
            title: "Meeting".into(),
            start: time(start),
            end: time(end),
            repeat,
            ..Own::default()
        }
    }

    fn days(event: &Event, from: &str, to: &str) -> Vec<String> {
        (event.within(time(from), time(to)).iter())
            .map(|found| found.start.format("%d %H:%M").to_string())
            .collect()
    }

    #[test]
    fn an_event_is_found_on_every_day_it_touches() {
        let event = own("2026-12-24 22:00", "2026-12-25 02:00", Repeat::Never)
            .event()
            .unwrap();
        for (from, to, found) in [
            ("2026-12-24 00:00", "2026-12-25 00:00", 1),
            ("2026-12-25 00:00", "2026-12-26 00:00", 1),
            ("2026-12-26 00:00", "2026-12-27 00:00", 0),
            // It ends when the look begins, and begins when the look ends.
            ("2026-12-25 02:00", "2026-12-26 00:00", 0),
            ("2026-12-24 00:00", "2026-12-24 22:00", 0),
        ] {
            assert_eq!(event.within(time(from), time(to)).len(), found, "{from}");
        }
        let moment = own("2026-12-25 00:00", "2026-12-25 00:00", Repeat::Never)
            .event()
            .unwrap();
        assert_eq!(
            days(&moment, "2026-12-25 00:00", "2026-12-26 00:00").len(),
            1
        );
        assert_eq!(
            days(&moment, "2026-12-24 00:00", "2026-12-25 00:00").len(),
            0
        );
    }

    #[test]
    fn repetitions_leave_out_what_was_taken_out() {
        let mut weekly = own("2026-12-04 09:00", "2026-12-04 10:00", Repeat::Weekly);
        weekly.except = vec![time("2026-12-18 09:00")];
        let event = weekly.event().unwrap();
        let december = days(&event, "2026-12-01 00:00", "2027-01-01 00:00");
        assert_eq!(december, ["04 09:00", "11 09:00", "25 09:00"]);
        assert_eq!(
            days(&event, "2036-12-01 00:00", "2036-12-08 00:00").len(),
            1
        );
    }

    #[test]
    fn a_whole_day_is_that_day_on_every_clock() {
        let mut birthday = own("2020-12-25 00:00", "2020-12-26 00:00", Repeat::Yearly);
        birthday.all_day = true;
        let found =
            (birthday.event().unwrap()).within(time("2026-12-01 00:00"), time("2027-01-01 00:00"));
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].start, time("2026-12-25 00:00"));
        assert_eq!(found[0].end, time("2026-12-26 00:00"));
    }

    #[test]
    fn a_rule_ends_where_it_says_however_that_is_written() {
        let zone: Tz = chrono_tz::Asia::Bangkok.into();
        let event = |rule: &str| Event {
            start: at(zone, time("2026-12-01 09:00")).unwrap(),
            rule: Some(rule.into()),
            ..own("2026-12-01 09:00", "2026-12-01 10:00", Repeat::Never)
                .event()
                .unwrap()
        };
        for (rule, count) in [
            ("FREQ=DAILY;UNTIL=20261205", 5),
            ("FREQ=DAILY;UNTIL=20261205T015959Z", 4),
            ("FREQ=DAILY;UNTIL=20261205T020000Z", 5),
            ("FREQ=DAILY;UNTIL=20261205T085900", 4),
            ("FREQ=DAILY;COUNT=3", 3),
            // One that makes no sense happens once.
            ("FREQ=SOMETIMES", 1),
        ] {
            let found = event(rule).within(time("2026-11-01 00:00"), time("2027-02-01 00:00"));
            assert_eq!(found.len(), count, "{rule}");
        }
    }
}
