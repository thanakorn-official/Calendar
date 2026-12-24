//! The user's own events, in one file on this PC.

use crate::event::{Occurrence, Own, Repeat};
use chrono::NaiveDateTime;
use noah_kit::files;
use std::io;
use std::path::PathBuf;

pub struct Diary {
    file: PathBuf,
    list: Vec<Own>,
}

impl Diary {
    pub fn load(file: PathBuf) -> Self {
        let list = match std::fs::read(&file) {
            Ok(bytes) => serde_json::from_slice(&bytes).unwrap_or_else(|_| {
                // Whatever is wrong with it, it is all the user has: the next save must not replace it.
                let _ = std::fs::rename(&file, file.with_extension("broken.json"));
                Vec::new()
            }),
            Err(_) => Vec::new(),
        };
        Self { file, list }
    }

    /// Keeps `list` only once it is on disk.
    fn keep(&mut self, list: Vec<Own>) -> io::Result<()> {
        files::save(&self.file, &list)?;
        self.list = list;
        Ok(())
    }

    pub fn get(&self, id: &str) -> Option<&Own> {
        self.list.iter().find(|own| own.id == id)
    }

    /// Adds an event, or replaces the one with its id.
    pub fn save(&mut self, mut own: Own) -> io::Result<()> {
        own.end = own.end.max(own.start);
        let mut list = self.list.clone();
        match list.iter_mut().find(|other| other.id == own.id) {
            Some(place) => {
                // Taken out times mean nothing once the event is at another time.
                if (place.start, place.repeat, place.all_day)
                    != (own.start, own.repeat, own.all_day)
                {
                    own.except.clear();
                }
                *place = own;
            }
            None => {
                let number = |own: &Own| own.id.parse::<u64>().unwrap_or(0);
                own.id = (list.iter().map(number).max().unwrap_or(0) + 1).to_string();
                list.push(own);
            }
        }
        self.keep(list)
    }

    /// Removes an event, or only the one time it starts at `start`.
    pub fn remove(&mut self, id: &str, start: Option<NaiveDateTime>) -> io::Result<()> {
        let mut list = self.list.clone();
        let repeated = (list.iter_mut()).find(|own| own.id == id && own.repeat != Repeat::Never);
        match (start, repeated) {
            (Some(start), Some(own)) => own.except.push(start),
            _ => list.retain(|own| own.id != id),
        }
        self.keep(list)
    }

    /// With the minutes before each at which to remind.
    pub fn within(&self, from: NaiveDateTime, to: NaiveDateTime) -> Vec<(Occurrence, Option<i32>)> {
        (self.list.iter())
            .filter_map(|own| Some((own.event()?, own.remind)))
            .flat_map(|(event, remind)| {
                let found = event.within(from, to).into_iter();
                found.map(move |one| (one, remind))
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::event::tests::{own, time};

    fn starts(diary: &Diary) -> Vec<String> {
        let found = diary.within(time("2026-12-01 00:00"), time("2027-01-01 00:00"));
        (found.iter())
            .map(|(one, _)| one.start.format("%d").to_string())
            .collect()
    }

    #[test]
    fn events_come_back_after_a_restart() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("events.json");
        let mut diary = Diary::load(file.clone());
        let new = |start, end, repeat| Own {
            id: String::new(),
            ..own(start, end, repeat)
        };
        diary
            .save(new("2026-12-04 09:00", "2026-12-04 10:00", Repeat::Weekly))
            .unwrap();
        diary
            .save(new("2026-12-08 09:00", "2026-12-08 08:00", Repeat::Never))
            .unwrap();
        assert_eq!(starts(&diary), ["04", "11", "18", "25", "08"]);
        diary.remove("1", Some(time("2026-12-18 09:00"))).unwrap();
        diary.remove("2", Some(time("2026-12-08 09:00"))).unwrap();

        let mut diary = Diary::load(file);
        assert_eq!(starts(&diary), ["04", "11", "25"]);
        // A new title keeps what was taken out, a new time does not.
        let mut same = diary.get("1").unwrap().clone();
        same.title = "Other".into();
        diary.save(same.clone()).unwrap();
        assert_eq!(starts(&diary).len(), 3);
        same.start = time("2026-12-05 09:00");
        same.end = time("2026-12-05 10:00");
        diary.save(same).unwrap();
        assert_eq!(starts(&diary), ["05", "12", "19", "26"]);
        diary.remove("1", None).unwrap();
        assert_eq!(starts(&diary), [""; 0]);
    }

    #[test]
    fn a_file_that_cannot_be_read_is_put_aside() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("events.json");
        std::fs::write(&file, "[{half").unwrap();
        let mut diary = Diary::load(file);
        diary
            .save(own("2026-12-04 09:00", "2026-12-04 10:00", Repeat::Never))
            .unwrap();
        let aside = dir.path().join("events.broken.json");
        assert_eq!(std::fs::read_to_string(aside).unwrap(), "[{half");
    }
}
