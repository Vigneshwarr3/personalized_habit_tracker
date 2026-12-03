/** Hours per day for the activity picked in the pie (bold: its total; thin: each sub-category), or only the
 * sub-category picked in the breakdown. Optional straight best-fit line over the total (or the picked sub-category). */
import { useMemo, useState } from "react"
import { useSearchParams } from "react-router"
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts"
import { ChartContainer } from "@/components/ui/chart"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import type { HeatCell, SummaryRow } from "@/lib/queries"
import { fmtDate, fmtHours } from "@/lib/time"
import { bestFit, trendFor, type TrendLine } from "./trendModel"

const FIT_KEY = "ht.trendLine" // remembered on this device

function loadFit(): boolean {
  try { return window.localStorage.getItem(FIT_KEY) !== "off" } catch { return true }
}

export function Trend({ cells, dates, rows }: { cells: HeatCell[]; dates: string[]; rows: SummaryRow[] }) {
  const [params] = useSearchParams()
  const [fit, setFit] = useState(loadFit)
  const activity = params.get("activity")
  const known = activity !== null && rows.some((r) => (r.activity ?? r.category) === activity)
  const sub = known ? params.get("sub") : null

  const toggle = (on: boolean) => {
    setFit(on)
    try { window.localStorage.setItem(FIT_KEY, on ? "on" : "off") } catch { /* private mode: not remembered */ }
  }

  const t = useMemo(() => (known ? trendFor(cells, dates, rows, activity!, sub) : null), [known, cells, dates, rows, activity, sub])
  const data = useMemo(() => {
    if (!t) return []
    const main = t.lines.find((l) => l.total)!
    const line = bestFit(t.points.map((p) => p.values[main.key]))
    return t.points.map((p, i) => ({ date: p.date, end: p.end, ...p.values, __fit: Math.max(0, line[i]) }))
  }, [t])

  const day = (d: string) => fmtDate(d, { month: "short", day: "numeric" })
  const heading = t && (sub ? `${activity} › ${sub}` : activity)

  return (
    <section aria-labelledby="trend-title" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="trend-title" className="text-lg font-semibold">
          Trend{heading && <span className="font-normal text-muted-foreground"> · {heading}{t.weekly ? " · per week" : ""}</span>}
        </h2>
        {t && (
          <div className="flex items-center gap-2">
            <Switch id="trend-fit" checked={fit} onCheckedChange={toggle} />
            <Label htmlFor="trend-fit">Trend line</Label>
          </div>
        )}
      </div>
      {!t ? (
        <p className="flex h-24 items-center justify-center rounded-lg border border-dashed px-4 text-center text-sm text-muted-foreground">
          Select an activity in the pie to see its trend.
        </p>
      ) : (
        <ChartContainer config={{}} role="img" aria-label={`Line chart of ${heading} hours per ${t.weekly ? "week" : "day"}.`}
          className="aspect-auto h-[280px] w-full sm:h-[320px]">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="date" tickFormatter={day} tickLine={false} axisLine={false} minTickGap={24} tickMargin={8} />
            <YAxis tickLine={false} axisLine={false} width={44} allowDecimals={false} tickFormatter={(h: number) => `${h} h`} />
            <Tooltip isAnimationActive={false} cursor={{ stroke: "var(--border)" }}
              content={({ active, payload }) => active && payload?.length ? (
                <Details lines={t.lines} row={payload[0].payload as Record<string, number | string>} weekly={t.weekly} />
              ) : null} />
            {[...t.lines].reverse().map((l) => ( // total drawn last, on top
              <Line key={l.key} dataKey={l.key} name={l.name} stroke={l.color} type="monotone" isAnimationActive={false}
                strokeWidth={l.total ? 3 : 1.5} dot={data.length <= 31 && l.total ? { r: 2.5 } : false} activeDot={{ r: 4 }} />
            ))}
            {fit && data.length > 1 && (
              <Line dataKey="__fit" stroke="var(--foreground)" strokeOpacity={0.45} strokeWidth={1.5} strokeDasharray="6 4"
                dot={false} activeDot={false} type="linear" isAnimationActive={false} tooltipType="none" />
            )}
          </LineChart>
        </ChartContainer>
      )}
    </section>
  )
}

function Details({ lines, row, weekly }: { lines: TrendLine[]; row: Record<string, number | string>; weekly: boolean }) {
  const d = String(row.date), end = String(row.end)
  const when = weekly
    ? `${fmtDate(d, { month: "short", day: "numeric" })} – ${fmtDate(end, { month: "short", day: "numeric" })}`
    : fmtDate(d, { weekday: "short", month: "short", day: "numeric" })
  return (
    <div className="min-w-40 space-y-1 rounded-lg border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md">
      <p className="font-semibold">{when}</p>
      <ul>
        {lines.map((l) => (
          <li key={l.key} className="flex items-center gap-2 tabular-nums">
            <span aria-hidden className="size-2.5 flex-none rounded-[3px]" style={{ background: l.color }} />
            <span className={l.total ? "truncate font-medium" : "truncate"}>{l.name}</span>
            <span className="ml-auto flex-none pl-3">{fmtHours(Number(row[l.key]))} h</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
