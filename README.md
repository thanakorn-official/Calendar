# Calendar

ปฏิทินเดือนพร้อมวันหยุดไทย นัดของคุณ และปฏิทินที่คุณมีอยู่แล้ว เป็น Toolkit ของ [NOAH](https://github.com/thanakorn-official/NOAH) และใช้เดี่ยว ๆ ได้

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/window-dark.png">
  <img src="docs/window-light.png" alt="หน้าต่าง Calendar: เดือนธันวาคม 2569 วันหยุดเป็นสีแดง และนัดของวันที่เลือกทางขวา" width="860">
</picture>

- วันหยุดราชการไทยและวันหยุดชดเชย ปี พ.ศ. เมื่อใช้ภาษาไทย
- จดนัด ตั้งให้ซ้ำทุกวันถึงทุกปี และเตือนก่อนถึงเวลา แม้ปิดหน้าต่างไปแล้ว
- แสดง Google Calendar, Outlook และ iCloud ด้วยลิงก์ iCal อ่านใหม่ทุก 30 นาที แก้นัดต้องทำที่ปฏิทินต้นทาง
- ใช้คีย์บอร์ดได้: ลูกศรเลื่อนวัน, Page Up/Down เปลี่ยนเดือน, T กลับวันนี้, Ctrl+N เพิ่มนัด
- ภาษาไทยและอังกฤษ ธีมสว่างและมืดตาม Windows อัปเดตตัวเองได้

## ข้อมูลอยู่ที่ไหน

นัดของคุณและลิงก์ปฏิทินเก็บในเครื่องนี้เท่านั้น ที่ `%LOCALAPPDATA%\app.noah.calendar` วันหยุดมาจากปฏิทินสาธารณะ "วันหยุดในไทย" ของ Google ลิงก์ iCal แบบลับเปิดอ่านปฏิทินของคุณได้ทั้งหมด อย่าส่งต่อให้ใคร

## ติดตั้ง

ติดตั้งผ่าน NOAH หรือโหลด `NOAH-Calendar_<เวอร์ชัน>_x64-setup.exe` จาก[หน้า Releases](https://github.com/thanakorn-official/Calendar/releases/latest) ไม่ต้องใช้สิทธิ์ผู้ดูแล

## พัฒนา

ต้องมี Node.js 24, Rust 1.92 ขึ้นไป (MSVC) และ WebView2

```powershell
corepack enable
pnpm install
pnpm tauri dev
```

ตรวจงาน: `pnpm typecheck`, `pnpm test` และ `cargo test` ใน `src-tauri`

```text
src/                     หน้าต่าง (React)
src-tauri/src/event.rs   นัดหนึ่งอันตกวันไหนบ้าง รวมนัดซ้ำและเขตเวลา
src-tauri/src/ics.rs     อ่านไฟล์ iCalendar
src-tauri/src/feeds.rs   ปฏิทินจากที่อื่นและวันหยุด
src-tauri/src/diary.rs   นัดของผู้ใช้
src-tauri/src/remind.rs  เตือนนัดไหน เมื่อไร
```

ปล่อยเวอร์ชันใหม่ตาม[วิธีของ NOAH](https://github.com/thanakorn-official/NOAH/blob/main/docs/RELEASING.md)
