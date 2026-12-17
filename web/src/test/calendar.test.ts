import { describe, expect, it } from "vitest"
import {
  calendarWeeks, frequency, isDone, level, mix, monthLabels, pickedCategory, shades, textOn, weekday, MIN_SHADE,
} from "@/pages/overview/calendarModel"
import type { SummaryRow } from "@/lib/queries"

const row = (category_id: number, category: string, activity_id: number | null, activity: string | null): SummaryRow =>
  ({ category_id, category, color: `#${String(category_id).padStart(6, "0")}`, hours: 1, activity_id, activity, activity_color: activity ? "#aa0000" : null })
const rows = [row(11, "Work › Coding", 10, "Work"), row(12, "Work › Meetings", 10, "Work"), row(5, "Sleep", null, null)]

describe("picked category", () => {
  it("activity -> the activity id + color; sub -> the sub-category; unknown -> nothing", () => {
    expect(pickedCategory(rows, "Work", null)).toEqual({ id: 10, heading: "Work", color: "#aa0000" })
    expect(pickedCategory(rows, "Work", "Meetings")).toEqual({ id: 12, heading: "Work › Meetings", color: "#000012" })
    expect(pickedCategory(rows, "Sleep", null)).toEqual({ id: 5, heading: "Sleep", color: "#000005" })
    expect(pickedCategory(rows, "Nope", null)).toBeNull()
    expect(pickedCategory(rows, null, null)).toBeNull()
  })
})

describe("done", () => {
  it("at least: any time by default, else at least N minutes; no data is never done", () => {
    expect(isDone(1, { op: ">=", minutes: null })).toBe(true)
    expect(isDone(0, { op: ">=", minutes: null })).toBe(false)
    expect(isDone(0, { op: ">=", minutes: 0 })).toBe(false) // "at least 0" still needs some time
    expect(isDone(29, { op: ">=", minutes: 30 })).toBe(false)
    expect(isDone(30, { op: ">=", minutes: 30 })).toBe(true)
    expect(isDone(undefined, { op: ">=", minutes: null })).toBe(false)
  })
  it("at most: a day with data and at most N minutes (0 min counts); no data is never done", () => {
    expect(isDone(0, { op: "<=", minutes: 0 })).toBe(true)
    expect(isDone(15, { op: "<=", minutes: 0 })).toBe(false)
    expect(isDone(30, { op: "<=", minutes: 30 })).toBe(true)
    expect(isDone(undefined, { op: "<=", minutes: 30 })).toBe(false)
  })
})

describe("shades", () => {
  const days = { "2026-11-01": 120, "2026-11-02": 60, "2026-11-03": 0, "2026-11-04": 10 }
  it("at least: more minutes = darker, against the busiest done day; not-done days have no shade", () => {
    const s = shades(days, { op: ">=", minutes: 30 })
    expect(s.get("2026-11-01")).toBe(1)
    expect(s.get("2026-11-02")).toBeCloseTo(MIN_SHADE + (1 - MIN_SHADE) * 0.5)
    expect(s.has("2026-11-03")).toBe(false)
    expect(s.has("2026-11-04")).toBe(false)
  })
  it("at most: fewer minutes = darker; 0 min is the darkest", () => {
    const s = shades(days, { op: "<=", minutes: 60 })
    expect(s.get("2026-11-03")).toBe(1)
    expect(s.get("2026-11-02")).toBe(MIN_SHADE)
    expect(s.get("2026-11-04")).toBeCloseTo(MIN_SHADE + (1 - MIN_SHADE) * (1 - 10 / 60))
    expect(s.has("2026-11-01")).toBe(false)
  })
  it("at most 0: every done day is 0 min, all darkest", () => {
    expect([...shades(days, { op: "<=", minutes: 0 }).values()]).toEqual([1])
  })
})

describe("calendar weeks", () => {
  it("Sunday-first columns from the first day's week to today's; days outside are empty", () => {
    expect(weekday("2026-11-01")).toBe(0) // a Sunday
    const w = calendarWeeks("2026-11-04", "2026-11-17")
    expect(w).toHaveLength(3)
    expect(w[0]).toEqual([null, null, null, "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07"])
    expect(w[2]).toEqual(["2026-11-15", "2026-11-16", "2026-11-17", null, null, null, null])
  })
  it("month names where a month starts; the first column and January get the year", () => {
    const w = calendarWeeks("2026-11-06", "2027-01-10")
    expect(monthLabels(w)).toEqual([
      { col: 0, text: "Nov 2026" }, { col: 4, text: "Dec" }, { col: 8, text: "Jan 2027" },
    ])
  })
  it("no extra first label when a month starts right after", () => {
    const w = calendarWeeks("2026-11-25", "2026-12-20")
    expect(monthLabels(w)).toEqual([{ col: 1, text: "Dec 2026" }])
  })
})

describe("frequency", () => {
  it("per month and weekday: done days out of that weekday's finished days (first day .. yesterday)", () => {
    // Nov 2026: tracking starts Wed Nov 4; today = Wed Nov 25 (not counted)
    const days = { "2026-11-04": 60, "2026-11-11": 0, "2026-11-18": 45, "2026-11-08": 30 }
    const f = frequency(days, { op: ">=", minutes: null }, "2026-11-04", "2026-11-25")
    expect(f).toHaveLength(1)
    expect([f[0].name, f[0].year]).toEqual(["Nov", "2026"])
    expect(f[0].cells[3]).toEqual({ done: 2, of: 3 }) // Wednesdays 4, 11, 18 (25 = today)
    expect(f[0].cells[0]).toEqual({ done: 1, of: 3 }) // Sundays 8, 15, 22
    expect(f[0].cells[2]).toEqual({ done: 0, of: 3 }) // Tuesdays 10, 17, 24 (Nov 3 is before tracking)
  })
  it("one column per month; January shows the year", () => {
    const f = frequency({}, { op: ">=", minutes: null }, "2026-12-30", "2027-02-02")
    expect(f.map((m) => [m.name, m.year])).toEqual([["Dec", "2026"], ["Jan", "2027"], ["Feb", null]])
    expect(f[2].cells.reduce((a, c) => a + c.of, 0)).toBe(1) // Feb 1 only (Feb 2 is today)
  })
  it("color steps like uhabits", () => {
    expect([0, 0.1, 0.2, 0.5, 0.8, 1].map(level)).toEqual([0, 0, 1, 2, 2, 3])
  })
})

describe("colors", () => {
  it("blends and picks readable text", () => {
    expect(mix("#ff0000", "#ffffff", 1)).toBe("#ff0000")
    expect(mix("#ff0000", "#ffffff", 0)).toBe("#ffffff")
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080")
    expect(textOn("#ffffff")).toBe("#1d2127")
    expect(textOn("#0b1f5c")).toBe("#ffffff")
  })
})
