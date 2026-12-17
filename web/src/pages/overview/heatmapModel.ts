/** Pure helpers for the hour-by-day heatmap (kept apart from the chart so they can be unit-tested). */
import type { HeatCell, SummaryRow } from "@/lib/queries"
import { shortName } from "./trendModel"

export const UNCLASSIFIED_COLOR = "#C9B6E4" // distinct from all seeded colors; blank cells = no data

/** Categories in view with their colors, in category-id order (color follows the category, not its rank). */
export function presentCategories(cells: HeatCell[]): [string, string][] {
  const seen = new Map<string, string>()
  const sorted = [...cells].sort((a, b) =>
    (a.category_id === null ? 1 : 0) - (b.category_id === null ? 1 : 0) || (a.category_id ?? 0) - (b.category_id ?? 0))
  for (const c of sorted) if (!seen.has(c.category)) seen.set(c.category, c.color ?? UNCLASSIFIED_COLOR)
  return [...seen.entries()]
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
const hh = (h: number) => String(h).padStart(2, "0")

export function hoverText(date: string, hour: number, c: HeatCell | undefined): string {
  if (!c) return `${date}  ${hh(hour)}:00<br>No data`
  const parts = Object.entries(c.minutes).sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${esc(k.split(" › ").slice(-1)[0])}: ${v} min`).join("<br>")
  const devs = c.devices?.length ? c.devices.join(", ") : "manual label"
  const where = (c.places ?? []).join(", ")
  return `<b>${esc(c.category)}</b><br>${date}  ${hh(hour)}:00–${hh(hour + 1)}:00<br>${parts}` +
    `<br><i>from: ${esc(devs)}</i>` + (where ? `<br><i>where: ${esc(where)}</i>` : "")
}

/** "date|hour" key of one hour. */
export const cellKey = (date: string, hour: number) => `${date}|${hour}`

/** What the pie has picked, to light up on the heatmap: an activity, or one of its sub-activities. */
export type Highlight = { activity: string; sub?: { category: string; color: string } }

export const FADED_ALPHA = 0.15 // every hour that isn't highlighted
export const SHADE_ALPHAS = [0.4, 0.6, 0.8, 1] // a sub-activity's minutes in the hour: 1–15, 16–30, 31–45, 46–60

/** Which of the 4 shades an hour gets for this many minutes (0 = lightest … 3 = darkest). */
export const quarter = (minutes: number) => Math.min(3, Math.max(0, Math.ceil(minutes / 15) - 1))

/** The highlight for the activity (and short sub-activity name) picked in the pie; null when it isn't in the data. */
export function highlightFor(rows: SummaryRow[], activity: string | null, sub: string | null): Highlight | null {
  if (!activity) return null
  const mine = rows.filter((r) => (r.activity ?? r.category) === activity)
  if (!mine.length) return null
  const row = sub ? mine.find((r) => shortName(r.category) === sub) : undefined
  return row ? { activity, sub: { category: row.category, color: row.color } } : { activity }
}

/** "#rrggbb" (or "#rgb") with an opacity; other color strings are returned as they are. */
export function withAlpha(color: string, alpha: number): string {
  if (alpha >= 1) return color
  let hex = color.replace("#", "")
  if (hex.length === 3) hex = [...hex].map((ch) => ch + ch).join("")
  if (!/^[0-9a-f]{6}$/i.test(hex)) return color
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return `rgba(${r},${g},${b},${alpha})`
}

/** The color of one hour (null = no data). Highlighting an activity keeps its hours (the ones where it's the main
 * activity) in full color and fades the rest; highlighting a sub-activity colors every hour with any of its minutes
 * in its own color, in 4 shades by minutes, and fades the rest. */
export function cellFill(c: HeatCell | undefined, hl: Highlight | null): string | null {
  if (!c) return null
  const base = c.color ?? UNCLASSIFIED_COLOR
  if (!hl) return base
  if (hl.sub) {
    const min = c.minutes[hl.sub.category] ?? 0
    return min > 0 ? withAlpha(hl.sub.color, SHADE_ALPHAS[quarter(min)]) : withAlpha(base, FADED_ALPHA)
  }
  return c.category === hl.activity ? base : withAlpha(base, FADED_ALPHA)
}

/** SVG path of a rounded rectangle (plot coordinates). */
export function rounded(x0: number, y0: number, x1: number, y1: number, rx: number, ry: number): string {
  return `M${x0 + rx},${y0} L${x1 - rx},${y0} Q${x1},${y0} ${x1},${y0 + ry} L${x1},${y1 - ry} Q${x1},${y1} ${x1 - rx},${y1} ` +
    `L${x0 + rx},${y1} Q${x0},${y1} ${x0},${y1 - ry} L${x0},${y0 + ry} Q${x0},${y0} ${x0 + rx},${y0} Z`
}

/** Show every date label on short ranges, fewer on long ones. */
export function tickStep(nDays: number, narrow: boolean): number {
  if (nDays <= (narrow ? 8 : 16)) return 1
  return nDays <= (narrow ? 16 : 31) ? 2 : 7
}
