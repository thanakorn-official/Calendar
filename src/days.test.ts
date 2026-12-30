import { expect, test } from "vitest";
import type { Occurrence } from "./api";
import { addDays, addMonths, byDay, coming, lastDay, say, span, weeks } from "./days";
import { edit, finish, fresh, missing, move, readTime, wholeDay } from "./draft";

const event = (start: string, end: string, part: Partial<Occurrence> = {}): Occurrence => ({
  event: "1", feed: null, title: "Talk", note: "", place: "", start: `${start}:00`, end: `${end}:00`, allDay: false, repeats: false, dayOff: false, ...part,
});

test("days and months are counted over their ends", () => {
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
  expect(addMonths("2026-12-25", 1)).toBe("2027-01-25");
  expect(addMonths("2027-03-31", -13)).toBe("2026-02-28");
});

test("a month is shown as six whole weeks", () => {
  const sunday = weeks("2026-12-25", false);
  expect([sunday.length, sunday[0], sunday[2], sunday[41]]).toEqual([42, "2026-11-29", "2026-12-01", "2027-01-09"]);
  expect(weeks("2026-12-25", true)[0]).toBe("2026-11-30");
  expect(weeks("2026-11-05", false)[0]).toBe("2026-11-01");
  expect(weeks("2026-11-05", true)[0]).toBe("2026-10-26");
});

test("an event is on every day it touches", () => {
  expect(lastDay(event("2026-12-24T22:00", "2026-12-25T00:00"))).toBe("2026-12-24");
  expect(lastDay(event("2026-12-25T00:00", "2026-12-25T00:00"))).toBe("2026-12-25");
  const days = weeks("2026-12-01", false);
  const map = byDay([event("2026-11-20T00:00", "2026-12-01T00:00"), event("2027-01-08T10:00", "2027-02-01T10:00")], days);
  expect([...map].filter(([, on]) => on.length > 0).map(([day]) => day)).toEqual(["2026-11-29", "2026-11-30", "2027-01-08", "2027-01-09"]);
});

test("Thai dates have the Buddhist year", () => {
  expect(say("2026-12-25", "th", { month: "long", year: "numeric" })).toBe("ธันวาคม 2569");
  expect(say("2026-12-25", "en", { month: "long", year: "numeric" })).toBe("December 2026");
  expect(span(event("2026-12-24T22:00", "2026-12-25T01:30"), "2026-12-25", "en")).toBe("24 Dec 22:00 – 01:30");
  expect(span(event("2026-12-25T09:00", "2026-12-25T09:00"), "2026-12-25", "th")).toBe("09:00");
});

test("a new event starts at the next hour", () => {
  expect(fresh("2026-12-25", "2026-12-25", 13)).toMatchObject({ begins: "14:00", ends: "15:00" });
  expect(fresh("2026-12-26", "2026-12-25", 13)).toMatchObject({ begins: "09:00", ends: "10:00" });
  expect(fresh("2026-12-25", "2026-12-25", 23)).toMatchObject({ begins: "22:00", ends: "23:00" });
});

test("the end follows the start", () => {
  const draft = { ...fresh("2026-12-26", "2026-12-25", 13), ends: "11:30" };
  expect(move(draft, { begins: "13:00" })).toMatchObject({ begins: "13:00", ends: "15:30" });
  expect(move(draft, { begins: "23:00" }).ends).toBe("23:59");
  expect(move({ ...draft, to: "2026-12-28" }, { from: "2026-12-31" }).to).toBe("2027-01-02");
});

test("what was saved comes back into the form", () => {
  const draft = { ...fresh("2026-12-26", "2026-12-25", 13), id: "4", title: " Trip ", to: "2026-12-28" };
  expect(finish(draft)).toMatchObject({ title: "Trip", start: "2026-12-26T09:00:00", end: "2026-12-28T10:00:00", remind: 10 });
  const days = finish(wholeDay(draft, true));
  expect(days).toMatchObject({ start: "2026-12-26T00:00:00", end: "2026-12-29T00:00:00", remind: -540 });
  expect(edit(days)).toEqual({ ...wholeDay(draft, true), title: "Trip" });
  expect(finish({ ...draft, remind: "none" }).remind).toBeNull();
});

test("the form says what is missing", () => {
  const draft = { ...fresh("2026-12-26", "2026-12-25", 13), title: "Trip" };
  expect(missing(draft)).toBeNull();
  expect(missing({ ...draft, title: "  " })).toBe("title");
  expect(missing({ ...draft, begins: "" })).toBe("time");
  expect(missing({ ...draft, ends: "08:00" })).toBe("order");
  expect(missing({ ...draft, ends: "08:00", allDay: true })).toBeNull();
});

test("a time is read the way people write it", () => {
  expect(["9", "930", "9:30", "09.30", "1430", " 23:59 "].map(readTime)).toEqual(["09:00", "09:30", "09:30", "09:30", "14:30", "23:59"]);
  expect(["", "24", "9:3", "12:60", "noon"].map(readTime)).toEqual([null, null, null, null, null]);
});

test("a start typed again after it was wrong gives an hour", () => {
  const draft = { ...fresh("2026-12-25", "2026-12-01", 8), begins: "" };
  expect(move(draft, { begins: "14:00" }).ends).toBe("15:00");
});

test("what comes next leaves out today and the days that are only good to know", () => {
  const at = (title: string, start: string, part: Partial<Occurrence> = {}) => event(start, start, { title, ...part });
  const all = [
    at("late", "2026-12-28T09:00"), at("now", "2026-12-25T18:00"), at("soon", "2026-12-26T08:00"),
    at("valentine", "2026-12-26T00:00", { feed: "holidays" }), at("off", "2026-12-31T00:00", { feed: "holidays", dayOff: true }),
  ];
  expect(coming(all, "2026-12-25", 3).map(({ title }) => title)).toEqual(["soon", "late", "off"]);
  expect(coming(all, "2026-12-25", 1)).toHaveLength(1);
});
