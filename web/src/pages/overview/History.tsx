/** Calendar + frequency for the category picked in the pie (?activity=) or its breakdown (?sub=), over the whole
 * history. A day is "done" by the category's own rule (at least / at most N minutes), set in the calendar header
 * and saved on the server; the frequency chart uses the same rule. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api"
import { useIsDark, useIsNarrow } from "@/lib/device"
import { useCalendar, type CalendarData, type SummaryRow } from "@/lib/queries"
import { fmtDate, fmtHours } from "@/lib/time"
import { cn } from "@/lib/utils"
import {
  calendarWeeks, frequency, isDone, level, mix, monthLabels, pickedCategory, shades, textOn, type Threshold,
} from "./calendarModel"

const PAGE_BG = { light: "#ffffff", dark: "#121417" } // --background in index.css: done days blend into it
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const HEAD = 18 // month-label row
const FREQ_HEAD = 30 // month + year
const GAP = 3
const SAVE_AFTER_MS = 600

export function History({ rows }: { rows: SummaryRow[] }) {
  const [params] = useSearchParams()
  const activity = params.get("activity"), sub = params.get("sub")
  const pick = useMemo(() => pickedCategory(rows, activity, sub), [rows, activity, sub])
  const q = useCalendar(pick?.id)
  const data = q.data && q.data.category_id === pick?.id ? q.data : undefined
  const th = useThreshold(pick?.id, data)
  const dark = useIsDark()
  const card = dark ? PAGE_BG.dark : PAGE_BG.light
  const ready = pick && data && th.value

  const body = (hint: string, grid: (d: CalendarData, t: Threshold) => ReactNode) =>
    !pick ? <Hint>{hint}</Hint>
      : !ready ? <Skeleton className="h-[250px] w-full" />
        : !data.first_day ? <Hint>Nothing tracked yet.</Hint>
          : grid(data, th.value!)

  return (
    <>
      <section aria-labelledby="cal-title" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="cal-title" className="text-lg font-semibold">
            Calendar{pick && <span className="font-normal text-muted-foreground"> · {pick.heading}</span>}
          </h2>
          {pick && (
            <div className="flex items-center gap-3">
              {data?.stale && <span className="text-xs text-muted-foreground">Updating…</span>}
              <ThresholdControl th={th} disabled={!data} />
            </div>
          )}
        </div>
        {body("Select an activity in the pie to see its calendar.", (d, t) => (
          <CalendarGrid data={d} th={t} color={pick!.color} card={card} />
        ))}
      </section>
      <section aria-labelledby="freq-title" className="space-y-2">
        <h2 id="freq-title" className="text-lg font-semibold">
          Frequency{pick && <span className="font-normal text-muted-foreground"> · {pick.heading}</span>}
        </h2>
        {body("Select an activity in the pie to see its frequency.", (d, t) => (
          <FrequencyGrid data={d} th={t} color={pick!.color} card={card} />
        ))}
      </section>
    </>
  )
}

function Hint({ children }: { children: ReactNode }) {
  return (
    <p className="flex h-24 items-center justify-center rounded-lg border border-dashed px-4 text-center text-sm text-muted-foreground">
      {children}
    </p>
  )
}

// ---- the "done" rule: what you type shows at once; it's saved a moment after you stop typing
type Op = Threshold["op"]

const parse = (text: string): number | null | undefined => { // undefined = not a valid number
  if (text.trim() === "") return null
  const n = Number(text)
  return Number.isFinite(n) && n >= 0 && n <= 1440 ? n : undefined
}

function useThreshold(id: number | undefined, data: CalendarData | undefined) {
  const qc = useQueryClient()
  const [draft, setDraft] = useState<{ id: number; op: Op; text: string } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const server = data?.threshold
  const cur = draft && draft.id === id ? draft
    : server && id !== undefined ? { id, op: server.op, text: server.minutes === null ? "" : String(server.minutes) } : null
  const parsed = cur ? parse(cur.text) : undefined
  const value: Threshold | null = cur
    ? { op: cur.op, minutes: parsed !== undefined ? parsed : server?.minutes ?? null }
    : null

  function change(op: Op, text: string) {
    if (id === undefined) return
    if (op === "<=" && text.trim() === "") text = "0" // "at most" with no number = at most 0 min
    setDraft({ id, op, text })
    window.clearTimeout(timer.current)
    const minutes = parse(text)
    if (minutes === undefined) return // not a number between 0 and 1440: not saved
    timer.current = window.setTimeout(async () => {
      try {
        const saved = await api.put<Threshold>(`/calendar/${id}/threshold`, { op, minutes })
        qc.setQueryData<CalendarData>(["calendar", id], (old) => (old ? { ...old, threshold: saved } : old))
      } catch (e) {
        toast.error(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`)
      }
    }, SAVE_AFTER_MS)
  }

  return { value, op: cur?.op ?? ">=", text: cur?.text ?? "", invalid: !!cur && parsed === undefined, change }
}

function ThresholdControl({ th, disabled }: { th: ReturnType<typeof useThreshold>; disabled: boolean }) {
  const opBtn = (op: Op, sign: string, name: string) => (
    <button
      type="button" aria-pressed={th.op === op} aria-label={name} title={name} disabled={disabled}
      onClick={() => th.change(op, th.text)}
      className={cn(
        "h-8 w-8 text-base leading-none transition-colors disabled:opacity-50",
        th.op === op ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted",
      )}
    >{sign}</button>
  )
  return (
    <div className="flex items-center gap-2 text-sm">
      <span id="th-label">Done at</span>
      <div role="group" aria-labelledby="th-label" className="flex overflow-hidden rounded-md border">
        {opBtn(">=", "≥", "at least")}
        {opBtn("<=", "≤", "at most")}
      </div>
      <input
        type="number" inputMode="numeric" min={0} max={1440} step={1} disabled={disabled}
        aria-label="Minutes" aria-invalid={th.invalid}
        placeholder={th.op === ">=" ? "any" : "0"} value={th.text}
        onChange={(e) => th.change(th.op, e.target.value)}
        className="h-8 w-16 rounded-md border border-input bg-background px-2 text-right tabular-nums aria-invalid:border-destructive"
      />
      <span>min</span>
    </div>
  )
}

// ---- shared bits of the two grids
const duration = (m: number) => (m < 60 ? `${Math.round(m)} min` : `${fmtHours(m / 60)} h`)

/** Scrolls to the newest end (right) when the grid first shows and when the category changes. */
function useScrollToEnd(deps: unknown[]) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollLeft = ref.current.scrollWidth
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return ref
}

function WeekdayLabels({ rowH, head = HEAD }: { rowH: number; head?: number }) {
  return (
    <div aria-hidden className="sticky left-0 z-10 grid flex-none bg-background pr-1.5 text-[11px] text-muted-foreground"
      style={{ gridTemplateRows: `${head}px repeat(7, ${rowH}px)`, rowGap: GAP }}>
      <span />
      {WEEKDAYS.map((w) => <span key={w} className="flex items-center">{w}</span>)}
    </div>
  )
}

function MonthLabel({ col, text }: { col: number; text: string }) {
  return (
    <span aria-hidden className="relative whitespace-nowrap text-[11px] text-muted-foreground"
      style={{ gridColumn: col + 1, gridRow: 1 }}>{text}</span>
  )
}

// ---- calendar: weeks as columns, Sunday on top, newest week on the right
function CalendarGrid({ data, th, color, card }: { data: CalendarData; th: Threshold; color: string; card: string }) {
  const narrow = useIsNarrow()
  const size = narrow ? 26 : 28
  const weeks = useMemo(() => calendarWeeks(data.first_day!, data.today), [data.first_day, data.today])
  const labels = useMemo(() => monthLabels(weeks), [weeks])
  const shade = useMemo(() => shades(data.days, th), [data.days, th])
  const scroller = useScrollToEnd([weeks.length, data.category_id])
  const wrap = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<{ date: string; x: number; y: number } | null>(null)

  useEffect(() => { // a tap anywhere else closes the details
    if (!tip) return
    const close = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest?.("[data-day]")) setTip(null)
    }
    document.addEventListener("pointerdown", close)
    return () => document.removeEventListener("pointerdown", close)
  }, [tip])

  const show = (date: string, el: HTMLElement) => {
    const a = wrap.current!.getBoundingClientRect(), b = el.getBoundingClientRect()
    const x = Math.min(Math.max(b.left - a.left + b.width / 2, 90), a.width - 90)
    setTip({ date, x, y: b.top - a.top })
  }

  const finished = Object.keys(data.days).length
  const doneCount = shade.size
  const loading = data.stale && finished === 0

  return (
    <div ref={wrap} className="relative">
      <div ref={scroller} className="overflow-x-auto pb-1" onPointerLeave={(e) => e.pointerType === "mouse" && setTip(null)}>
        <div className="flex w-max">
          <WeekdayLabels rowH={size} />
          <div role="img" aria-label={`Calendar of ${data.category}: ${doneCount} done days.`}
            className="grid" style={{ gridTemplateRows: `${HEAD}px repeat(7, ${size}px)`, gridAutoColumns: `${size}px`, gap: GAP }}>
            {labels.map((l) => <MonthLabel key={l.col} {...l} />)}
            {weeks.map((w, col) => w.map((d, wd) => {
              if (!d) return null
              const isToday = d === data.today
              const s = isToday ? undefined : shade.get(d)
              const bg = s !== undefined ? mix(color, card, s) : undefined
              return (
                <div
                  key={d} data-day={d}
                  onPointerEnter={(e) => e.pointerType === "mouse" && show(d, e.currentTarget)}
                  onClick={(e) => (tip?.date === d ? setTip(null) : show(d, e.currentTarget))}
                  className={cn(
                    "flex cursor-default select-none items-center justify-center rounded-[5px] text-[11px] tabular-nums",
                    bg === undefined && "bg-foreground/[0.07] text-muted-foreground",
                    isToday && "ring-1 ring-foreground/50 ring-inset",
                    tip?.date === d && "outline-2 outline-offset-1 outline-foreground/60",
                  )}
                  style={{ gridColumn: col + 1, gridRow: wd + 2, ...(bg ? { background: bg, color: textOn(bg) } : {}) }}
                >
                  {Number(d.slice(8))}
                </div>
              )
            }))}
          </div>
        </div>
      </div>
      {loading && (
        <p className="absolute inset-0 flex items-center justify-center bg-background/70 text-sm text-muted-foreground">
          Loading your full history…
        </p>
      )}
      {th.op === "<=" && <p className="mt-1 text-xs text-muted-foreground">Darker = fewer minutes.</p>}
      {tip && <DayDetails date={tip.date} x={tip.x} y={tip.y} data={data} th={th} />}
    </div>
  )
}

function DayDetails({ date, x, y, data, th }: { date: string; x: number; y: number; data: CalendarData; th: Threshold }) {
  const m = data.days[date]
  const text = date === data.today ? "Today: counted once the day ends"
    : m === undefined ? "No data"
      : `${duration(m)} · ${isDone(m, th) ? "done" : "not done"}`
  return (
    <div role="tooltip" className="pointer-events-none absolute z-20 min-w-40 -translate-x-1/2 -translate-y-full rounded-lg border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md"
      style={{ left: x, top: y - 6 }}>
      <p className="font-semibold">{fmtDate(date, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</p>
      <p className="tabular-nums">{text}</p>
    </div>
  )
}

// ---- frequency: months as columns, Sunday on top; dot size = share of that weekday that was done
function FrequencyGrid({ data, th, color, card }: { data: CalendarData; th: Threshold; color: string; card: string }) {
  const narrow = useIsNarrow()
  const rowH = narrow ? 26 : 28, colW = narrow ? 40 : 44
  const months = useMemo(() => frequency(data.days, th, data.first_day!, data.today), [data.days, th, data.first_day, data.today])
  const scroller = useScrollToEnd([months.length, data.category_id])
  const shadesOf = [mix("#888888", card, 0.35), mix(color, card, 0.4), mix(color, card, 0.7), color]
  const maxD = rowH * 0.6 // uhabits: radius up to 30% of the row

  return (
    <div>
      <div ref={scroller} className="overflow-x-auto pb-1">
        <div className="flex w-max">
          <WeekdayLabels rowH={rowH} head={FREQ_HEAD} />
          <div role="img" aria-label={`Frequency of ${data.category} by weekday and month.`}
            className="grid" style={{ gridTemplateRows: `${FREQ_HEAD}px repeat(7, ${rowH}px)`, gridAutoColumns: `${colW}px`, rowGap: GAP }}>
            {months.map((m, col) => (
              <span key={m.month} aria-hidden className="flex flex-col items-center justify-end text-[11px] leading-tight text-muted-foreground"
                style={{ gridColumn: col + 1, gridRow: 1 }}>
                <span>{m.name}</span>{m.year && <span className="text-[10px]">{m.year}</span>}
              </span>
            ))}
            {months.map((m, col) => m.cells.map((c, wd) => {
              const share = c.of ? c.done / c.of : 0
              return (
                <div key={`${m.month}-${wd}`} className="flex items-center justify-center border-t border-border/60"
                  style={{ gridColumn: col + 1, gridRow: wd + 2 }}>
                  {c.of > 0 && share > 0 && (
                    <span className="rounded-full" style={{ width: maxD * share, height: maxD * share, background: shadesOf[level(share)] }} />
                  )}
                </div>
              )
            }))}
          </div>
        </div>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Dot size = share of that weekday that was done in the month.</p>
    </div>
  )
}
