/** Hour-by-day heatmap. The activity (or sub-activity) picked in the pie is highlighted: everything else fades. */
import { useMemo } from "react"
import type { Data, Layout, Shape } from "plotly.js"
import { Plot } from "@/components/Plot"
import { useIsDark, useIsNarrow } from "@/lib/device"
import type { Dashboard, HeatCell } from "@/lib/queries"
import { fmtDate } from "@/lib/time"
import { cellFill, cellKey, hoverText, presentCategories, rounded, tickStep, type Highlight } from "./heatmapModel"
import { shortName } from "./trendModel"

const MAX_ROUNDED_DAYS = 45 // beyond this, plain squares (hundreds of rounded shapes get slow)
const HOURS = Array.from({ length: 24 }, (_, i) => i)

export function Heatmap({ data, today, showLegend, highlight }: {
  data: Dashboard; today: string; showLegend: boolean; highlight: Highlight | null
}) {
  const narrow = useIsNarrow()
  const dark = useIsDark()
  const { dates, heatmap: cells } = data
  const present = useMemo(() => presentCategories(cells), [cells])

  const { traces, layout } = useMemo(() => {
    const EMPTY = dark ? "rgba(255,255,255,0.05)" : "rgba(20,24,30,0.045)"
    const TODAY_BG = dark ? "rgba(255,255,255,0.07)" : "rgba(20,24,30,0.06)"
    const INK = dark ? "#e6e8eb" : "#1d2127"
    const n = dates.length
    const col = new Map(dates.map((d, i) => [d, i]))
    const byCell = new Map<string, HeatCell>()
    for (const c of cells) if (col.has(c.date)) byCell.set(cellKey(c.date, c.hour), c)

    const traces: Data[] = []
    const shapes: Partial<Shape>[] = []
    if (n <= MAX_ROUNDED_DAYS) {
      const t = col.get(today)
      if (t !== undefined) shapes.push({ type: "path", path: rounded(t - 0.5, -0.6, t + 0.5, 23.6, 0.15, 0.4),
        fillcolor: TODAY_BG, line: { width: 0 }, layer: "below" })
      for (const h of HOURS) for (let j = 0; j < n; j++) {
        shapes.push({ type: "path", path: rounded(j - 0.42, h - 0.38, j + 0.42, h + 0.38, 0.1, 0.18),
          fillcolor: cellFill(byCell.get(cellKey(dates[j], h)), highlight) ?? EMPTY, layer: "below", line: { width: 0 } })
      }
    } else { // long ranges: plain colored squares, one color step per distinct cell color
      const fills = HOURS.map((h) => dates.map((d) => cellFill(byCell.get(cellKey(d, h)), highlight)))
      const colors = [...new Set(fills.flat().filter((f): f is string => f !== null))]
      const index = new Map(colors.map((f, i) => [f, i]))
      const k = Math.max(1, colors.length)
      const scale: [number, string][] = colors.flatMap((f, i) => [[i / k, f], [(i + 1) / k, f]] as [number, string][])
      traces.push({
        type: "heatmap", x: dates.map((_, j) => j), y: HOURS, zmin: 0, zmax: k, showscale: false, xgap: 2, ygap: 2,
        hoverinfo: "skip", colorscale: scale.length ? scale : undefined,
        z: fills.map((row) => row.map((f) => (f === null ? null : index.get(f)! + 0.5))),
      } as Data)
    }

    // an invisible point on every hour: its details on hover (phone: tap)
    const xs: number[] = [], ys: number[] = [], hover: string[] = []
    for (const h of HOURS) for (let j = 0; j < n; j++) {
      xs.push(j); ys.push(h)
      hover.push(hoverText(dates[j], h, byCell.get(cellKey(dates[j], h))))
    }
    traces.push({
      type: "scatter", mode: "markers", x: xs, y: ys, hovertext: hover,
      hovertemplate: "%{hovertext}<extra></extra>",
      marker: { symbol: "square", size: narrow ? 12 : 18, color: "rgba(0,0,0,0)" },
    } as Data)

    const step = tickStep(n, narrow)
    const ticks = dates.map((_, j) => j).filter((j) => j % step === 0)
    const labels = ticks.map((j) => {
      const lab = n <= 16 ? `${fmtDate(dates[j], { weekday: "short" })}<br>${dates[j].slice(8)}` : dates[j].slice(8)
      return dates[j] === today ? `<b>${lab}</b>` : lab
    })
    const layout = {
      margin: { l: 4, r: 4, t: 4, b: 4 },
      font: { family: "Inter Variable, system-ui, sans-serif", color: INK, size: 12 },
      xaxis: { side: "top", tickvals: ticks, ticktext: labels, range: [-0.55, n - 0.45], showgrid: false,
        zeroline: false, fixedrange: true, automargin: true },
      yaxis: { tickvals: HOURS, ticktext: HOURS.map((h) => `${String(h).padStart(2, "0")}:00`),
        range: [23.6, -0.6], showgrid: false, zeroline: false, fixedrange: true, automargin: true },
      shapes,
      plot_bgcolor: "rgba(0,0,0,0)", paper_bgcolor: "rgba(0,0,0,0)", showlegend: false,
      hoverlabel: { bgcolor: dark ? "#1c1f24" : "#ffffff", bordercolor: dark ? "#2b2f36" : "#e2e5e9",
        font: { color: INK, family: "Inter Variable, system-ui, sans-serif" } },
      dragmode: false, hovermode: "closest",
    } as Partial<Layout>
    return { traces, layout }
  }, [cells, dates, highlight, today, dark, narrow])

  return (
    <div>
      <Plot
        data={traces} layout={layout} height={narrow ? 560 : 600}
        ariaLabel={`Heatmap of your hours by day from ${dates[0]} to ${dates[dates.length - 1]}; each hour is colored by its category.` +
          (highlight ? ` Highlighted: ${highlight.activity}${highlight.sub ? " › " + shortName(highlight.sub.category) : ""}.` : "")}
      />
      {showLegend && present.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-sm" aria-label="Categories in view">
          {present.map(([name, color]) => (
            <li key={name} className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-3 rounded-[4px]" style={{ background: color }} />{name}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
