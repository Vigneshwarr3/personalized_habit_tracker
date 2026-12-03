import { describe, expect, it } from "vitest"
import { bestFit, trendFor } from "@/pages/overview/trendModel"
import type { HeatCell, SummaryRow } from "@/lib/queries"
import { addDays } from "@/lib/time"

const cell = (date: string, hour: number, minutes: Record<string, number>): HeatCell =>
  ({ date, hour, category_id: 1, category: "x", color: "#000000", minutes, devices: [], places: [] })
const row = (category: string, activity: string | null, hours: number): SummaryRow =>
  ({ category_id: 1, category, color: "#111111", hours, activity_id: null, activity, activity_color: "#222222" })

const rows = [row("Work › Meetings", "Work", 2), row("Work › Coding", "Work", 3), row("Sleep", null, 8)]
const dates = ["2026-11-01", "2026-11-02", "2026-11-03"]

describe("trend", () => {
  it("adds each day's hours per sub-category and in total; empty days are 0 h", () => {
    const cells = [
      cell("2026-11-01", 9, { "Work › Meetings": 60, "Sleep": 30 }),
      cell("2026-11-01", 10, { "Work › Coding": 30, "Unclassified": 30 }),
      cell("2026-11-03", 9, { "Work › Coding": 45 }),
    ]
    const t = trendFor(cells, dates, rows, "Work", null)
    expect(t.weekly).toBe(false)
    expect(t.lines.map((l) => l.name)).toEqual(["Work", "Coding", "Meetings"])
    expect(t.points.map((p) => p.values.__total)).toEqual([1.5, 0, 0.75])
    expect(t.points.map((p) => p.values["Work › Meetings"])).toEqual([1, 0, 0])
  })
  it("a selected sub-category shows only its own line", () => {
    const t = trendFor([cell("2026-11-02", 9, { "Work › Coding": 30, "Work › Meetings": 60 })], dates, rows, "Work", "Coding")
    expect(t.lines.map((l) => l.name)).toEqual(["Coding"])
    expect(t.points.map((p) => p.values["Work › Coding"])).toEqual([0, 0.5, 0])
  })
  it("an activity that is a single category has just the total line", () => {
    const t = trendFor([cell("2026-11-02", 1, { Sleep: 60 })], dates, rows, "Sleep", null)
    expect(t.lines.map((l) => l.key)).toEqual(["__total"])
    expect(t.points[1].values.__total).toBe(1)
  })
  it("over 60 days: one point per week with that week's total hours", () => {
    const long = Array.from({ length: 64 }, (_, i) => addDays("2026-09-01", i))
    const cells = long.map((d) => cell(d, 9, { "Work › Coding": 60 }))
    const t = trendFor(cells, long, rows, "Work", null)
    expect(t.weekly).toBe(true)
    expect(t.points).toHaveLength(10)
    expect(t.points[0]).toMatchObject({ date: "2026-09-01", end: "2026-09-07" })
    expect(t.points[0].values.__total).toBe(7)
    expect(t.points[9].values.__total).toBe(1) // last, partial week
  })
  it("best-fit line", () => {
    expect(bestFit([1, 2, 3])).toEqual([1, 2, 3])
    expect(bestFit([2, 2, 2, 2])).toEqual([2, 2, 2, 2])
    const f = bestFit([0, 4, 0, 4])
    expect(f[3] - f[0]).toBeCloseTo(2.4)
    expect(bestFit([5])).toEqual([5])
  })
})
