//! Which events to speak up about, and how.

use crate::event::Occurrence;
use crate::settings::Language;
use chrono::{Duration, NaiveDateTime};

/// How far ahead of an event a reminder can be, and how long after midnight on its day.
pub const AHEAD: Duration = Duration::days(2);

/// Something without a length is still news for a little while.
const LINGER: Duration = Duration::minutes(10);

/// The reminders that came up after `last` and until `now`. After the PC was asleep that can be a while:
/// what is over by now is left out.
pub fn due(
    events: impl IntoIterator<Item = (Occurrence, Option<i32>)>,
    last: NaiveDateTime,
    now: NaiveDateTime,
) -> Vec<Occurrence> {
    let mut due: Vec<Occurrence> = (events.into_iter())
        .filter(|(event, remind)| {
            let Some(remind) = remind else { return false };
            let moment = event.start - Duration::minutes(i64::from(*remind));
            moment > last && moment <= now && event.end.max(event.start + LINGER) > now
        })
        .map(|(event, _)| event)
        .collect();
    due.sort_by_key(|event| event.start);
    due
}

/// Windows cuts a longer text off, in the middle of a word.
const LONGEST: usize = 127;

/// What is still to come today, for the text below the tray icon.
pub fn today(events: &[Occurrence]) -> String {
    let mut text = String::new();
    for event in events {
        let line = if event.all_day {
            event.title.clone()
        } else {
            format!("{} {}", event.start.format("%H:%M"), event.title)
        };
        let more = usize::from(!text.is_empty());
        if text.encode_utf16().count() + more + line.encode_utf16().count() > LONGEST {
            break;
        }
        if more > 0 {
            text.push('\n');
        }
        text.push_str(&line);
    }
    if text.is_empty() {
        text.push_str("Calendar");
    }
    text
}

/// What the notice says below the title.
pub fn words(event: &Occurrence, now: NaiveDateTime, language: Language) -> String {
    let th = language == Language::Th;
    let days = (event.start.date() - now.date()).num_days();
    let when = if event.all_day {
        match (days, th) {
            (1, true) => "พรุ่งนี้".into(),
            (1, false) => "Tomorrow".into(),
            (_, true) => "วันนี้".into(),
            (_, false) => "Today".into(),
        }
    } else {
        let time = event.start.format("%H:%M");
        // Rounded up: at 13:50:01 it is still 10 minutes to 14:00.
        let minutes = ((event.start - now).num_seconds() + 59) / 60;
        match (days, minutes, th) {
            (1.., 60.., true) => format!("พรุ่งนี้ {time}"),
            (1.., 60.., false) => format!("Tomorrow at {time}"),
            (_, 60, true) => format!("{time} อีก 1 ชั่วโมง"),
            (_, 60, false) => format!("{time}, in 1 hour"),
            (_, 1..60, true) => format!("{time} อีก {minutes} นาที"),
            (_, 1..60, false) => format!("{time}, in {minutes} min"),
            (_, ..=0, true) => format!("{time} ถึงเวลาแล้ว"),
            (_, ..=0, false) => format!("{time}, now"),
            _ => time.to_string(),
        }
    };
    if event.place.is_empty() {
        when
    } else {
        format!("{when}\n{}", event.place)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::event::Repeat;
    use crate::event::tests::{own, time};

    fn at(start: &str, end: &str) -> Occurrence {
        let event = own(start, end, Repeat::Never).event().unwrap();
        event
            .within(time("2026-12-01 00:00"), time("2027-01-01 00:00"))
            .remove(0)
    }

    #[test]
    fn the_tray_names_what_is_to_come_and_no_more_than_fits() {
        let mut meeting = at("2026-12-25 14:00", "2026-12-25 15:00");
        meeting.title = "ประชุม".into();
        assert_eq!(today(&[]), "Calendar");
        assert_eq!(today(std::slice::from_ref(&meeting)), "14:00 ประชุม");
        let many = vec![meeting; 40];
        assert!(today(&many).encode_utf16().count() <= LONGEST);
    }

    #[test]
    fn a_reminder_comes_once_and_not_for_what_is_over() {
        let meeting = at("2026-12-25 14:00", "2026-12-25 15:00");
        let said = |remind, last: &str, now: &str| {
            due([(meeting.clone(), remind)], time(last), time(now)).len()
        };
        assert_eq!(said(Some(10), "2026-12-25 13:49", "2026-12-25 13:50"), 1);
        assert_eq!(said(Some(10), "2026-12-25 13:50", "2026-12-25 13:51"), 0);
        assert_eq!(said(Some(10), "2026-12-25 13:48", "2026-12-25 13:49"), 0);
        assert_eq!(said(None, "2026-12-25 13:49", "2026-12-25 13:50"), 0);
        // The PC slept through it.
        assert_eq!(said(Some(10), "2026-12-25 09:00", "2026-12-25 14:30"), 1);
        assert_eq!(said(Some(10), "2026-12-25 09:00", "2026-12-25 15:00"), 0);
        let moment = at("2026-12-25 14:00", "2026-12-25 14:00");
        let now = time("2026-12-25 14:00");
        assert_eq!(
            due([(moment, Some(0))], time("2026-12-25 13:59"), now).len(),
            1
        );
    }

    #[test]
    fn a_whole_day_is_reminded_in_the_morning() {
        let mut day = at("2026-12-25 00:00", "2026-12-26 00:00");
        day.all_day = true;
        let now = time("2026-12-25 09:00");
        let found = due([(day, Some(-540))], time("2026-12-25 08:59"), now);
        assert_eq!(words(&found[0], now, Language::En), "Today");
        assert_eq!(
            words(&found[0], time("2026-12-24 09:00"), Language::Th),
            "พรุ่งนี้"
        );
    }

    #[test]
    fn the_notice_says_how_long_is_left() {
        let mut event = at("2026-12-25 14:00", "2026-12-25 15:00");
        for (now, text) in [
            ("2026-12-25 13:50", "14:00, in 10 min"),
            ("2026-12-25 13:00", "14:00, in 1 hour"),
            ("2026-12-25 14:00", "14:00, now"),
            ("2026-12-24 14:00", "Tomorrow at 14:00"),
            ("2026-12-25 09:00", "14:00"),
        ] {
            assert_eq!(words(&event, time(now), Language::En), text);
        }
        event.place = "Room 1".into();
        assert_eq!(
            words(&event, time("2026-12-25 13:50"), Language::Th),
            "14:00 อีก 10 นาที\nRoom 1"
        );
    }
}
