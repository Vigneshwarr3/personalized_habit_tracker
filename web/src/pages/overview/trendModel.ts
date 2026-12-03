import type { HeatCell, SummaryRow } from "@/lib/queries"

/** Ranges longer than this are shown one point per week instead of per day. */
export const WEEKLY_AFTER_DAYS = 60

export interface TrendLine { key: string; name: string; color: string; total?: boolean }
export interface TrendPoint { date: string; end: string; values: Record<string, number> }

/** Short name of a sub-category, as the pie shows it ("Work › Meetings" -> "Meetings"). */
export const shortName = (category: string) => category.split(" › ").slice(-1)[0]

/** Hours per day (or per week for long ranges) for one activity: its total, plus each sub-category.
 * `sub` (a short sub-category name): only that sub-category. Days with nothing tracked count as 0 h.
 * Works from the heatmap cells' per-hour minutes, which are counted the same way as the pie's hours. */
export function trendFor(cells: HeatCell[], dates: string[], rows: SummaryRow[], activity: string, sub: string | null) {
  const mine = rows.filter((r) => (r.activity ?? r.category) === activity)
  const picked = sub ? mine.filter((r) => shortName(r.category) === sub) : mine
  const color = mine[0]?.activity_color ?? mine[0]?.color ?? "#888888"
  const lines: TrendLine[] = sub
    ? picked.map((r) => ({ key: r.category, name: shortName(r.category), color: r.color, total: true }))
    : [
        { key: "__total", name: activity, color, total: true },
        // one sub-category that is the whole activity: its line would just repeat the total
        ...(mine.length > 1 ? [...mine].sort((a, b) => b.hours - a.hours).map((r) => ({ key: r.category, name: shortName(r.category), color: r.color })) : []),
      ]
  const cats = new Set(picked.map((r) => r.category))

  const daily = new Map<string, Record<string, number>>(dates.map((d) => [d, {}]))
  for (const c of cells) {
    const day = daily.get(c.date)
    if (!day) continue
    for (const [cat, min] of Object.entries(c.minutes)) {
      if (!cats.has(cat)) continue
      day[cat] = (day[cat] ?? 0) + min / 60
      day.__total = (day.__total ?? 0) + min / 60
    }
  }
  const zero = () => Object.fromEntries(lines.map((l) => [l.key, 0]))
  const weekly = dates.length > WEEKLY_AFTER_DAYS
  const points: TrendPoint[] = []
  dates.forEach((d, i) => {
    if (!weekly || i % 7 === 0) points.push({ date: d, end: d, values: zero() })
    const p = points[points.length - 1]
    p.end = d
    for (const l of lines) p.values[l.key] += daily.get(d)![l.key] ?? 0
  })
  for (const p of points) for (const k in p.values) p.values[k] = Math.round(p.values[k] * 100) / 100
  return { lines, points, weekly }
}

/** Straight best-fit (least squares) line through the values, one value per point. */
export function bestFit(ys: number[]): number[] {
  const n = ys.length
  if (n < 2) return ys.slice()
  const mx = (n - 1) / 2, my = ys.reduce((a, b) => a + b, 0) / n
  let sxy = 0, sxx = 0
  ys.forEach((y, x) => { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2 })
  const slope = sxy / sxx
  return ys.map((_, x) => my + slope * (x - mx))
}
