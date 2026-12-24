use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    #[default]
    Th,
    En,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub monday_first: bool,
    /// Thai public holidays.
    pub holidays: bool,
    /// Days such as Valentine's that nobody has off.
    pub observances: bool,
    /// Minutes before an appointment from another calendar.
    pub remind_others: Option<i32>,
    /// Closing the window leaves the reminders working from the tray.
    pub keep_running: bool,
    pub auto_update: bool,
    pub language: Language,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            monday_first: false,
            holidays: true,
            observances: true,
            remind_others: Some(10),
            keep_running: true,
            auto_update: true,
            language: Language::default(),
        }
    }
}
