import type { HeatCell, SummaryRow } from "@/lib/queries"

export type Item = { name: string; color: string; hours: number }

/** Group sub-activity rows by their activity, biggest first. */
export function groupByActivity(rows: SummaryRow[]) {
  const acts = new Map<string, { color: string; hours: number; subs: Item[] }>()
  for (const r of rows) {
    const key = r.activity ?? r.category
    const a = acts.get(key) ?? { color: r.activity_color ?? r.color, hours: 0, subs: [] }
    a.hours += r.hours
    a.subs.push({ name: r.category.split(" › ").slice(-1)[0], color: r.color, hours: r.hours })
    acts.set(key, a)
  }
  const main: Item[] = [...acts.entries()].sort((a, b) => b[1].hours - a[1].hours)
    .map(([name, a]) => ({ name, color: a.color, hours: Math.round(a.hours * 100) / 100 }))
  return { acts, main }
}

/** Days in the selected range that have any tracked time (the heatmap only has cells for hours with data). */
export const daysTracked = (cells: HeatCell[]) => new Set(cells.map((c) => c.date)).size

/** Average hours per tracked day (null when nothing was tracked). */
export const perDay = (hours: number, days: number) => (days > 0 ? hours / days : null)

/** The biggest three sub-activities. */
export const top3 = (subs: Item[]) => [...subs].sort((a, b) => b.hours - a.hours).slice(0, 3)

/** Slices smaller than this get no label (their details are still in the tooltip). */
export const MIN_LABEL_SHARE = 0.03

/** Split one over-long word in two with a hyphen, after a vowel near its middle ("Unproductive" -> "Unpro-", "ductive"). */
function splitWord(word: string): string[] {
  const cuts = [...word].map((ch, i) => (/[aeiouy]/i.test(ch) ? i + 1 : -1)).filter((i) => i > 1 && i < word.length - 1)
  const mid = word.length / 2
  const cut = cuts.length ? cuts.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a)) : Math.ceil(mid)
  return [word.slice(0, cut) + "-", word.slice(cut)]
}

/** Split a name into lines of at most `max` characters, at spaces ("Everyday activities" -> 2 lines).
 * `compact` (narrow screens): also break after "/" and split words that are still too long. */
export function wrapName(name: string, max = 12, compact = false): string[] {
  let words = name.split(" ")
  if (compact) {
    words = words.flatMap((w) => (w.length > max && w.includes("/") ? w.split(/(?<=\/)/) : [w]))
    words = words.flatMap((w) => (w.replace(/\/$/, "").length > max ? splitWord(w) : [w])) // a trailing "/" is narrow
  }
  const lines: string[] = []
  for (const word of words) {
    const last = lines[lines.length - 1]
    const joinable = last !== undefined && !last.endsWith("-") && !last.endsWith("/")
    if (joinable && (last + " " + word).length <= max) lines[lines.length - 1] = last + " " + word
    else lines.push(word)
  }
  return lines
}

export const CHAR_W = 6.6, CHAR_W_SMALL = 6.05, LINE_H = 14 // 12 px / 11 px Inter, roughly

/** Does a label (name lines + percent line) fit inside its slice? Measured along the arc where it's drawn. */
export function fitsInside(lines: string[], share: number, outerRadius: number, charW = CHAR_W): boolean {
  if (share >= 0.5) return true
  const width = Math.max(...lines.map((l) => l.length), 4) * charW
  const height = (lines.length + 1) * LINE_H
  const r = outerRadius * 0.6
  const arc = 2 * Math.PI * r * share
  return arc >= width * 1.05 && height <= outerRadius * 0.8
}

/** Dark or light text, whichever reads better on the slice color. */
export function textOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return "#111111"
  const n = parseInt(m[1], 16)
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return lum > 0.179 ? "#111111" : "#ffffff" // the point where black and white text have equal contrast
}

/** Pie radius for a chart area: room for outside labels on both sides, never taller than the area,
 * at most 150 px (a ~300 px pie) so it doesn't overpower the page. */
export function pieRadius(width: number, height: number, compact = false): number {
  // phones (compact labels: smaller text that wraps) need only ~70 px per side for labels: ~240 px pie on a Pixel 7a
  const labelRoom = compact ? 70 : 100
  return Math.round(Math.max(60, Math.min(width / 2 - labelRoom, height / 2 - 30, 150)))
}

/** Where every slice's label goes, worked out for all slices together so outside labels never overlap each other.
 * Coordinates are relative to the pie's center (y grows downward, like the SVG). Slices start at 12 o'clock and go
 * clockwise, the same way the chart draws them. compact (phones): smaller outside text that wraps at 8 characters. */
export interface LabelSpot {
  kind: "inside" | "outside"
  lines: string[]        // name lines + the percent line
  font: number; lh: number
  x: number; top: number // x of the text anchor; center of the first line
  anchor: "start" | "end" | "middle"
  path?: [number, number][] // leader line (outside labels)
}

export function layoutLabels(slices: { name: string; hours: number }[], R: number, compact: boolean): Map<string, LabelSpot> {
  const total = slices.reduce((t, s) => t + s.hours, 0) || 1
  const spots = new Map<string, LabelSpot>()
  type Out = { name: string; spot: LabelSpot; box: [number, number, number, number]; above: boolean; dy: number }
  const outside: Out[] = []
  const [gap, elbow, run, pad] = compact ? [2, 10, 6, 3] : [2, 14, 10, 4]
  let start = 90
  for (const s of slices) {
    const sweep = (-360 * s.hours) / total
    const mid = start + sweep / 2
    start += sweep
    const share = s.hours / total
    if (share < MIN_LABEL_SHARE) continue
    const pct = `${Math.round(100 * share)}%`
    const a = (-mid * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a)
    const inside = wrapName(s.name)
    if (fitsInside(inside, share, R)) {
      const lines = [...inside, pct], whole = share > 0.999
      const x = whole ? 0 : R * 0.6 * cos, y = whole ? 0 : R * 0.6 * sin
      spots.set(s.name, { kind: "inside", lines, font: 12, lh: 14, x, top: y - ((lines.length - 1) * 14) / 2, anchor: "middle" })
      continue
    }
    const lines = [...(compact ? wrapName(s.name, 8, true) : inside), pct]
    const font = compact ? 11 : 12, lh = compact ? 13 : 14, charW = compact ? CHAR_W_SMALL : CHAR_W
    const p0: [number, number] = [(R + gap) * cos, (R + gap) * sin], p1: [number, number] = [(R + elbow) * cos, (R + elbow) * sin]
    const right = cos >= 0, x2 = p1[0] + (right ? run : -run), tx = x2 + (right ? pad : -pad)
    // grow away from the pie: above it upward, below it downward, at the sides centered
    const top = sin < -0.5 ? p1[1] - lh / 2 - (lines.length - 1) * lh : sin > 0.5 ? p1[1] + lh / 2 : p1[1] - ((lines.length - 1) * lh) / 2
    const w = Math.max(...lines.map((l) => l.length)) * charW, h = lines.length * lh
    const x0 = right ? tx : tx - w
    outside.push({ name: s.name, above: sin < 0, dy: 0, box: [x0, top - lh / 2, x0 + w, top - lh / 2 + h],
      spot: { kind: "outside", lines, font, lh, x: tx, top, anchor: right ? "start" : "end", path: [p0, p1, [x2, p1[1]]] } })
  }
  // labels that would collide move apart, away from the pie's middle: labels above go up, labels below go down
  for (const above of [true, false]) {
    const group = outside.filter((o) => o.above === above)
      .sort((a, b) => (above ? b.box[3] - a.box[3] : a.box[1] - b.box[1])) // nearest the middle row first
    const placed: Out[] = []
    for (const o of group) {
      for (;;) {
        const hit = placed.find((q) => o.box[0] < q.box[2] + 2 && q.box[0] < o.box[2] + 2 && o.box[1] < q.box[3] + 1 && q.box[1] < o.box[3] + 1)
        if (!hit) break
        const dy = above ? hit.box[1] - 1 - o.box[3] : hit.box[3] + 1 - o.box[1]
        o.box = [o.box[0], o.box[1] + dy, o.box[2], o.box[3] + dy]
        o.dy += dy
      }
      placed.push(o)
    }
  }
  for (const o of outside) {
    const [p0, p1, end] = o.spot.path!
    // a moved label: its line bends to follow it (same distance as the label moved)
    spots.set(o.name, { ...o.spot, top: o.spot.top + o.dy, path: [p0, p1, [end[0], end[1] + o.dy]] })
  }
  return spots
}

/** Box of a placed label (relative to the pie center), for tests. */
export function labelBox(spot: LabelSpot): [number, number, number, number] {
  const w = Math.max(...spot.lines.map((l) => l.length)) * (spot.font === 11 ? CHAR_W_SMALL : CHAR_W)
  const x0 = spot.anchor === "start" ? spot.x : spot.anchor === "end" ? spot.x - w : spot.x - w / 2
  return [x0, spot.top - spot.lh / 2, x0 + w, spot.top - spot.lh / 2 + spot.lines.length * spot.lh]
}
