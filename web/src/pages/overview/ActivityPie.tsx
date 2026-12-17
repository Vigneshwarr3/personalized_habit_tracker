/** Hours per activity. Each slice is labelled with its name and share (outside, with a line, when it doesn't fit).
 * Hover a slice (phone: tap) for its total, average per tracked day and top 3 sub-activities; click it (phone: tap it
 * again) to swap the pie for that activity's full breakdown. */
import { useMemo, type ReactNode } from "react"
import { useLocation, useNavigate, useSearchParams } from "react-router"
import { Cell, Pie, PieChart, Tooltip, type PieLabelRenderProps } from "recharts"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ChartContainer } from "@/components/ui/chart"
import { useIsNarrow, useIsTouch, useSize } from "@/lib/device"
import type { SummaryRow } from "@/lib/queries"
import { fmtHours } from "@/lib/time"
import { groupByActivity, layoutLabels, perDay, pieRadius, textOn, top3, type Item, type LabelSpot } from "./activity"

/** A slice with what its tooltip shows. */
interface Slice extends Item { avg: number | null; top?: Item[] }

const pctOf = (h: number, total: number) => `${Math.round((100 * h) / (total || 1))}%`

function Details({ s, total, extra }: { s: Slice; total: number; extra?: string }) {
  return (
    <div className="min-w-44 space-y-1 rounded-lg border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md">
      <p className="flex items-center gap-2 font-semibold">
        <span aria-hidden className="size-2.5 flex-none rounded-[3px]" style={{ background: s.color }} />
        <span className="truncate">{s.name}</span>
        {extra && <span className="ml-auto flex-none text-xs font-normal text-muted-foreground">{extra}</span>}
      </p>
      <p className="tabular-nums">{fmtHours(s.hours)} h in total · {pctOf(s.hours, total)}</p>
      <p className="tabular-nums">{s.avg === null ? "—" : `${fmtHours(s.avg)} h`} per day on average</p>
      {s.top && s.top.length > 0 && (
        <div className="pt-1">
          <p className="text-xs text-muted-foreground">Top sub-activities</p>
          <ul>
            {s.top.map((t) => (
              <li key={t.name} className="flex justify-between gap-3 tabular-nums">
                <span className="truncate">{t.name}</span><span className="flex-none">{fmtHours(t.hours)} h</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** Draws the labels laid out by layoutLabels (all slices together, so they never overlap each other or the pie). */
function makeLabel(spots: Map<string, LabelSpot>) {
  return function SliceLabel(p: PieLabelRenderProps) {
    const s = p.payload as Slice
    const spot = spots.get(s.name)
    if (!spot) return null // tiny slice: details on hover/tap only
    const cx = Number(p.cx), cy = Number(p.cy)
    const x = cx + spot.x
    const tspans = spot.lines.map((l, i) => (
      <tspan key={i} x={x} dy={i ? spot.lh : 0} fontWeight={i === spot.lines.length - 1 ? 600 : 400}>{l}</tspan>
    ))
    if (spot.kind === "inside") {
      return <text x={x} y={cy + spot.top} textAnchor="middle" dominantBaseline="central" fontSize={spot.font}
        fill={textOn(s.color)} pointerEvents="none">{tspans}</text>
    }
    const d = spot.path!.map(([px, py], i) => `${i ? "L" : "M"}${cx + px},${cy + py}`).join(" ")
    return (
      <g pointerEvents="none">{/* taps go through labels to the slice */}
        <path d={d} stroke={s.color} strokeWidth={1.5} fill="none" />
        <text x={x} y={cy + spot.top} textAnchor={spot.anchor} dominantBaseline="central" fontSize={spot.font}
          className="fill-foreground">{tspans}</text>
      </g>
    )
  }
}

/** The pie with a header row on top. Both views (activities, breakdown) use this same frame, so the pie sits in
 * exactly the same place: on wide screens the area is as tall as the heatmap and the pie is centered in it. */
function PieView({ slices, title, onPick, selected, onSelect, showLegend, header, armed = null, onArm }: {
  slices: Slice[]; title: string; onPick?: (name: string) => void; showLegend: boolean; header: ReactNode
  /** phone, activities view: the slice tapped once (its details show below; the heatmap highlights it) */
  armed?: string | null; onArm?: (name: string | null) => void
  /** breakdown: the sub-category whose trend is shown alone (click/tap it again to show all) */
  selected?: string | null; onSelect?: (name: string | null) => void
}) {
  const touch = useIsTouch(), compact = useIsNarrow() // phones: compact labels, bigger pie
  const [area, size] = useSize<HTMLDivElement>() // the chart's own box (below the header row on phones)
  const total = slices.reduce((t, s) => t + s.hours, 0)
  const R = pieRadius(size.width, size.height, compact)
  const label = useMemo(() => makeLabel(layoutLabels(slices, R, compact)), [slices, R, compact])

  const tap = (name: string) => {
    if (onSelect) return onSelect(selected === name ? null : name)
    if (!touch) return onPick?.(name)
    if (armed === name && onPick) { onArm?.(null); onPick(name) } else onArm?.(name)
  }
  const focus = onSelect ? (selected ?? null) : touch ? armed : null // the highlighted slice (others dimmed)
  const armedSlice = touch ? slices.find((s) => s.name === focus) : undefined

  return (
    <div>
      <div className="relative h-[400px] sm:h-[440px] lg:h-[600px]">
      {/* same height in both views; on wide screens it overlays the top of the area so the pie stays centered */}
      <div className="flex h-9 items-center gap-2 lg:absolute lg:inset-x-0 lg:top-0 lg:z-10">{header}</div>
      <div ref={area} className="h-[calc(100%-2.25rem)] lg:h-full">
      <ChartContainer config={{}} role="img" aria-label={title}
        className="aspect-auto h-full w-full [&_.recharts-surface]:overflow-visible">
        <PieChart margin={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          {!touch && (
            <Tooltip cursor={false} isAnimationActive={false}
              content={({ active, payload }) => (active && payload?.[0] ? <Details s={payload[0].payload as Slice} total={total} /> : null)} />
          )}
          <Pie data={slices} dataKey="hours" nameKey="name" outerRadius={R} startAngle={90} endAngle={-270}
            stroke="var(--background)" strokeWidth={slices.length > 1 ? 2 : 0} // one slice: no seam line
            labelLine={false} label={label} isAnimationActive={false}
            onClick={(d) => tap((d as unknown as Slice).name)} className={onPick || onSelect || touch ? "cursor-pointer" : undefined}>
            {slices.map((s) => (
              <Cell key={s.name} fill={s.color} opacity={focus && focus !== s.name ? 0.5 : 1} />
            ))}
          </Pie>
        </PieChart>
      </ChartContainer>
      </div>
      </div>
      {touch && (
        // phones: always this size in both views, so opening/closing the breakdown never changes the page's length
        // (a changing length made the phone scroll and the pie jump on screen)
        <div className="mt-1 h-[178px] overflow-hidden" aria-live="polite">
          {armedSlice ? <Details s={armedSlice} total={total} extra={onPick ? "tap again: breakdown" : onSelect ? "tap again: all" : undefined} /> : (
            <p className="flex h-full items-center justify-center rounded-lg border border-dashed px-4 text-center text-sm text-muted-foreground">
              {onPick ? "Tap a slice for its details, tap it again for its breakdown."
                : "Tap a slice for its details and its own trend."}
            </p>
          )}
        </div>
      )}
      {showLegend && (
        <ul className="mt-2 space-y-1 text-sm">
          {slices.map((s) => {
            const text = `${fmtHours(s.hours)} Hours of ${s.name}, ${pctOf(s.hours, total)}`
            const swatch = <span aria-hidden className="size-[11px] flex-none rounded-[3px]" style={{ background: s.color }} />
            return (
              <li key={s.name}>
                {onPick ? (
                  <button type="button" onClick={() => onPick(s.name)}
                    className="flex min-h-8 w-full items-center gap-2 rounded-md px-1 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                    {swatch}{text}
                  </button>
                ) : <span className="flex min-h-7 items-center gap-2 px-1">{swatch}{text}</span>}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export function ActivityPie({ rows, days, showLegend, armed, onArm }: {
  rows: SummaryRow[]; days: number; showLegend: boolean
  /** phone: the activity tapped once (kept by the page so the heatmap can highlight it too) */
  armed: string | null; onArm: (name: string | null) => void
}) {
  // the open breakdown lives in the address (?activity=…), so Back (browser or phone) closes it first
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const touch = useIsTouch()
  const { acts, main } = useMemo(() => groupByActivity(rows), [rows])
  if (!rows.length) return <p className="rounded-lg border bg-muted px-4 py-3 text-sm">No classified time in this range yet.</p>

  const open = (name: string) => {
    onArm(null)
    const next = new URLSearchParams(params)
    next.set("activity", name)
    next.delete("sub")
    setParams(next, { state: { fromPie: true } })
  }
  const close = () => {
    if ((location.state as { fromPie?: boolean } | null)?.fromPie) return navigate(-1) // undo our own step
    const next = new URLSearchParams(params)
    next.delete("activity")
    next.delete("sub")
    setParams(next, { replace: true })
  }
  // the sub-category shown alone in the trend; replaces the address (same history step, so Back still closes)
  const selectSub = (name: string | null) => {
    const next = new URLSearchParams(params)
    if (name) next.set("sub", name)
    else next.delete("sub")
    setParams(next, { replace: true, state: location.state })
  }

  const pick = params.get("activity")
  const sel = pick && acts.has(pick) ? pick : null
  if (sel) {
    const a = acts.get(sel)!
    const subs: Slice[] = [...a.subs].sort((x, y) => y.hours - x.hours).map((s) => ({ ...s, avg: perDay(s.hours, days) }))
    const sub = params.get("sub")
    return (
      <div className="space-y-2">
        <PieView key={sel} slices={subs} showLegend={showLegend} title={`Pie chart of ${sel} by sub-activity.`}
          selected={sub && subs.some((s) => s.name === sub) ? sub : null} onSelect={selectSub}
          header={<>
            <Button variant="outline" className="h-9" onClick={close}><ArrowLeft aria-hidden /> All activities</Button>
            <p className="font-semibold">{sel} · {fmtHours(a.hours)} h</p>
          </>} />
        {!touch && <p className="text-sm text-muted-foreground">Click a slice to see only its trend; click it again to see all.</p>}
      </div>
    )
  }
  const slices: Slice[] = main.map((m) => ({ ...m, avg: perDay(m.hours, days), top: top3(acts.get(m.name)!.subs) }))
  return (
    <div className="space-y-2">
      <PieView slices={slices} onPick={open} showLegend={showLegend} title="Pie chart of hours per activity." header={null}
        armed={armed} onArm={onArm} />
      {!touch && <p className="text-sm text-muted-foreground">Hover a slice for its details; click it for its breakdown.</p>}
    </div>
  )
}
