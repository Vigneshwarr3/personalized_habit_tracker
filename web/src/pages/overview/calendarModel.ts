/** Calendar + frequency for the category picked in the pie: which days were "done", how dark each one is,
 * and the week / month grids. Minutes per day come from the server (whole history, up to yesterday; only
 * days with any tracked data are listed). */
import type { SummaryRow } from "@/lib/queries"
import { addDays } from "@/lib/time"
import { shortName } from "./trendModel"

export interface Threshold { op: ">=" | "<="; minutes: number | null }

/** The category picked in the pie (?activity=) or in its breakdown (?sub=). */
export interface Picked { id: number; heading: string; color: string }

export function pickedCategory(rows: SummaryRow[], activity: string | null, sub: string | null): Picked | null {
  if (activity === null) return null
  const mine = rows.filter((r) => (r.activity ?? r.category) === activity)
  if (!mine.length) return null
  const r = sub ? mine.find((x) => shortName(x.category) === sub) : undefined
  if (r) return { id: r.category_id, heading: `${activity} › ${sub}`, color: r.color }
  return { id: mine[0].activity_id ?? mine[0].category_id, heading: activity, color: mine[0].activity_color ?? mine[0].color }
}

/** Done: "at least N" needs some time and at least N minutes (no number = any time);
 * "at most N" needs a day with data and at most N minutes (no number = 0). No data = not done. */
export function isDone(minutes: number | undefined, th: Threshold): boolean {
  if (minutes === undefined) return false
  if (th.op === ">=") return minutes > 0 && minutes >= (th.minutes ?? 0)
  return minutes <= (th.minutes ?? 0)
}

export const MIN_SHADE = 0.25 // the lightest done day is still clearly colored

/** How dark each done day is (MIN_SHADE..1), against the category's busiest done day.
 * "At least": more minutes = darker. "At most": fewer minutes = darker. */
export function shades(days: Record<string, number>, th: Threshold): Map<string, number> {
  const done = Object.entries(days).filter(([, m]) => isDone(m, th))
  const max = Math.max(0, ...done.map(([, m]) => m))
  const out = new Map<string, number>()
  for (const [d, m] of done) {
    const share = max > 0 ? m / max : th.op === ">=" ? 1 : 0
    out.set(d, MIN_SHADE + (1 - MIN_SHADE) * (th.op === ">=" ? share : 1 - share))
  }
  return out
}

/** 0 = Sunday ... 6 = Saturday */
export function weekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** Week columns (Sunday first) from the week of `first` to the week of `today`. Days outside first..today are null. */
export function calendarWeeks(first: string, today: string): (string | null)[][] {
  const weeks: (string | null)[][] = []
  for (let s = addDays(first, -weekday(first)); s <= today; s = addDays(s, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => {
      const d = addDays(s, i)
      return d < first || d > today ? null : d
    }))
  }
  return weeks
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** Month names over the week columns: on the column holding the 1st, plus the very first column (if the next
 * label isn't right next to it). The first label and January also show the year. */
export function monthLabels(weeks: (string | null)[][]): { col: number; text: string }[] {
  const at: { col: number; date: string }[] = []
  weeks.forEach((w, col) => {
    const first = w.find((d) => d?.endsWith("-01"))
    if (first) at.push({ col, date: first })
  })
  const start = weeks[0]?.find((d) => d !== null)
  if (start && at[0]?.col !== 0 && (at.length === 0 || at[0].col >= 3)) at.unshift({ col: 0, date: start })
  return at.map((l, i) => ({ col: l.col, text: label(l.date, i === 0 || l.date.slice(5, 7) === "01") }))
}

function label(date: string, year: boolean): string {
  const m = MONTHS[Number(date.slice(5, 7)) - 1]
  return year ? `${m} ${date.slice(0, 4)}` : m
}

export interface FreqCell { done: number; of: number } // "of" = that weekday's finished days in the month
export interface FreqMonth { month: string; name: string; year: string | null; cells: FreqCell[] } // cells[0] = Sunday; year on the first month and January

/** Per month (oldest first) and weekday: how many of that weekday's days were done. Only finished days count:
 * from the first tracked day up to yesterday (today isn't over). */
export function frequency(days: Record<string, number>, th: Threshold, first: string, today: string): FreqMonth[] {
  const months: FreqMonth[] = []
  for (let d = first; d <= today; d = addDays(d, 1)) {
    const key = d.slice(0, 7)
    if (months[months.length - 1]?.month !== key) {
      months.push({
        month: key, name: MONTHS[Number(key.slice(5)) - 1], year: key.endsWith("-01") || months.length === 0 ? key.slice(0, 4) : null,
        cells: Array.from({ length: 7 }, () => ({ done: 0, of: 0 })),
      })
    }
    if (d === today) continue
    const c = months[months.length - 1].cells[weekday(d)]
    c.of += 1
    if (isDone(days[d], th)) c.done += 1
  }
  return months
}

/** uhabits-style color step for a share 0..1: 0 = grey, 1-2 = blends, 3 = the full color. */
export const level = (share: number) => Math.min(3, Math.round(3 * share))

// ---- colors
function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "")
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h.slice(0, 6)
  const n = parseInt(full, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** `a` blended over `b`: share 1 = a, 0 = b. */
export function mix(a: string, b: string, share: number): string {
  const [x, y] = [rgb(a), rgb(b)]
  return "#" + x.map((v, i) => Math.round(v * share + y[i] * (1 - share)).toString(16).padStart(2, "0")).join("")
}

/** Dark or light text, whichever reads better on `bg`. */
export function textOn(bg: string): string {
  const lin = rgb(bg).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const lum = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
  return lum > 0.4 ? "#1d2127" : "#ffffff"
}
