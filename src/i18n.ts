import type { Language } from "./api";

const th = {
  previous: "เดือนก่อน", next: "เดือนถัดไป", today: "วันนี้", settings: "ตั้งค่า", closeSettings: "ปิดตั้งค่า", editNamed: "แก้ {title}", deleteNamed: "ลบ {title}", more: "อีก {n}", tomorrow: "พรุ่งนี้", free: "วันนี้ไม่มีนัด",
  empty: "วันนี้ยังไม่มีนัด", emptyDay: "ไม่มีนัด", add: "เพิ่มนัด", wholeDay: "ทั้งวัน", repeats: "นัดซ้ำ", dayOff: "วันหยุด", back: "กลับ",
  newEvent: "นัดใหม่", editEvent: "แก้นัด", title: "ชื่อนัด", titleHint: "เช่น ประชุมทีม หรือ จ่ายค่าบ้าน",
  day: "วันที่", from: "ตั้งแต่", to: "ถึง", begins: "เริ่ม", ends: "จบ",
  repeat: "ทำซ้ำ", never: "ไม่ซ้ำ", daily: "ทุกวัน", weekly: "ทุกสัปดาห์", monthly: "ทุกเดือน", yearly: "ทุกปี",
  remind: "เตือน", "remind.none": "ไม่เตือน", "remind.0": "ตอนถึงเวลา", "remind.10": "ก่อน 10 นาที", "remind.30": "ก่อน 30 นาที", "remind.60": "ก่อน 1 ชั่วโมง", "remind.1440": "ก่อน 1 วัน",
  "remind.-540": "9 โมงเช้าวันนั้น", "remind.900": "9 โมงเช้าวันก่อน",
  note: "บันทึก", save: "บันทึกนัด", cancel: "ยกเลิก", dismiss: "ปิดคำเตือนนี้", edit: "แก้", remove: "ลบ",
  "missing.title": "ใส่ชื่อนัดก่อน", "missing.time": "ใส่วันและเวลาให้ครบ", "missing.order": "เวลาจบอยู่ก่อนเวลาเริ่ม",
  editAll: "นัดนี้ซ้ำหลายครั้ง แก้แล้วจะเปลี่ยนทุกครั้ง",
  removeAsk: "ลบ “{title}” ไหม", removeWhich: "“{title}” ซ้ำหลายครั้ง จะลบครั้งนี้หรือทั้งหมด", removeOne: "แค่ครั้งนี้", removeAll: "ลบทั้งหมด",
  others: "ปฏิทินอื่น", othersHint: "Google Calendar: ตั้งค่าปฏิทินของคุณ แล้วคัดลอก “ที่อยู่ลับในรูปแบบ iCal” มาวางที่นี่ Outlook และ iCloud ใช้ลิงก์ที่เผยแพร่เป็น ICS ได้เหมือนกัน",
  link: "ลิงก์ iCal", connect: "เพิ่มปฏิทิน", connecting: "กำลังเพิ่ม", removeCalendarAsk: "เอา “{title}” ออกไหม ปฏิทินต้นทางยังอยู่เหมือนเดิม", removeCalendar: "เอาออก", removeNamed: "เอา {title} ออก",
  readAt: "อ่านล่าสุด {time}", refresh: "อ่านใหม่",
  holidays: "วันหยุดราชการไทย", observances: "วันสำคัญอื่น เช่น วาเลนไทน์ คริสต์มาส", mondayFirst: "เริ่มสัปดาห์วันจันทร์",
  remindOthers: "เตือนนัดจากปฏิทินอื่น", keepRunning: "ปิดหน้าต่างแล้วยังเตือนอยู่", startWithWindows: "เปิดพร้อม Windows",
  autoUpdate: "อัปเดตอัตโนมัติ", language: "ภาษา",
  address: "ลิงก์ไม่ถูกต้อง ต้องขึ้นต้นด้วย https:// หรือ webcal://", offline: "ต่อไม่ได้ เช็กอินเทอร์เน็ต แสดงข้อมูลที่อ่านไว้ล่าสุด",
  refused: "ลิงก์นี้เปิดไม่ได้ อาจถูกยกเลิกหรือไม่ได้แชร์ไว้", noCalendar: "ลิงก์นี้ไม่ใช่ปฏิทิน ใช้ลิงก์แบบ iCal ที่ลงท้ายด้วย .ics", disk: "บันทึกไม่ได้ เช็กพื้นที่ว่างในเครื่อง",
  version: "เวอร์ชัน {version}", check: "ตรวจอัปเดต", update: "อัปเดตเป็น {version}",
  "self.idle": "", "self.checking": "กำลังตรวจ", "self.upToDate": "ล่าสุดแล้ว",
  "self.downloading": "กำลังโหลด {percent}%",
  "self.offline": "ตรวจไม่ได้ เช็กอินเทอร์เน็ต", "self.signature": "ไม่ได้ติดตั้ง ลายเซ็นของไฟล์ไม่ถูกต้อง", "self.install": "เปิดตัวติดตั้งไม่ได้ ลองใหม่",
} as const;
export type Key = keyof typeof th;
const en: Record<Key, string> = {
  previous: "Previous month", next: "Next month", today: "Today", settings: "Settings", closeSettings: "Close settings", editNamed: "Edit {title}", deleteNamed: "Delete {title}", more: "{n} more", tomorrow: "Tomorrow", free: "Nothing today",
  empty: "Nothing planned today", emptyDay: "Nothing planned", add: "Add event", wholeDay: "All day", repeats: "Repeats", dayOff: "Public holiday", back: "Back",
  newEvent: "New event", editEvent: "Edit event", title: "Title", titleHint: "Team meeting, or pay the rent",
  day: "Day", from: "From", to: "To", begins: "Starts", ends: "Ends",
  repeat: "Repeat", never: "Never", daily: "Every day", weekly: "Every week", monthly: "Every month", yearly: "Every year",
  remind: "Remind me", "remind.none": "Never", "remind.0": "When it starts", "remind.10": "10 minutes before", "remind.30": "30 minutes before", "remind.60": "1 hour before", "remind.1440": "1 day before",
  "remind.-540": "At 9:00 that day", "remind.900": "At 9:00 the day before",
  note: "Note", save: "Save event", cancel: "Cancel", dismiss: "Close this warning", edit: "Edit", remove: "Delete",
  "missing.title": "Give it a title first", "missing.time": "Fill in the day and the times", "missing.order": "It ends before it starts",
  editAll: "This event repeats. Your changes go to every time.",
  removeAsk: "Delete “{title}”?", removeWhich: "“{title}” repeats. Delete this time or all of them?", removeOne: "Only this time", removeAll: "Delete all",
  others: "Other calendars", othersHint: "Google Calendar: open your calendar's settings and copy its “Secret address in iCal format” here. Links that Outlook and iCloud publish as ICS work too.",
  link: "iCal link", connect: "Add calendar", connecting: "Adding", removeCalendarAsk: "Remove “{title}”? The calendar itself stays as it is.", removeCalendar: "Remove", removeNamed: "Remove {title}",
  readAt: "Read at {time}", refresh: "Read again",
  holidays: "Thai public holidays", observances: "Other days, such as Valentine's and Christmas", mondayFirst: "Start the week on Monday",
  remindOthers: "Remind me of events in other calendars", keepRunning: "Keep reminding after the window is closed", startWithWindows: "Start with Windows",
  autoUpdate: "Update automatically", language: "Language",
  address: "That is not a link. It starts with https:// or webcal://", offline: "No connection. Check your internet. Showing what was read last.",
  refused: "This link does not open. It may have been withdrawn or not shared.", noCalendar: "This link is not a calendar. Use the iCal one, which ends in .ics", disk: "Could not save. Check your free disk space.",
  version: "Version {version}", check: "Check for updates", update: "Update to {version}",
  "self.idle": "", "self.checking": "Checking", "self.upToDate": "Up to date",
  "self.downloading": "Downloading {percent}%",
  "self.offline": "Could not check. Check your internet.", "self.signature": "Not installed: the file is not signed by NOAH.", "self.install": "The installer did not start. Try again.",
};
export type T = (key: Key, values?: Record<string, string | number>) => string;
export function translator(language: Language): T {
  const texts: Record<Key, string> = language === "th" ? th : en;
  return (key, values = {}) => texts[key].replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
}
