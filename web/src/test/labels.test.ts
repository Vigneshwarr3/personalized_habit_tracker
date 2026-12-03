import { describe, expect, it } from "vitest"
import { labelBox, layoutLabels } from "@/pages/overview/activity"

type S = { name: string; hours: number }
const overlap = (a: number[], b: number[]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
const touchesPie = (b: number[], R: number) => Math.hypot(Math.max(b[0], 0, -b[2]), Math.max(b[1], 0, -b[3])) < R

function problems(slices: S[], R: number, compact: boolean): string[] {
  const spots = [...layoutLabels(slices, R, compact).entries()]
  const out: string[] = []
  const outside = spots.filter(([, s]) => s.kind === "outside")
  for (const [n, s] of outside) if (touchesPie(labelBox(s), R)) out.push(`${n} touches the pie`)
  for (let i = 0; i < spots.length; i++)
    for (let j = i + 1; j < spots.length; j++)
      if ((spots[i][1].kind === "outside" || spots[j][1].kind === "outside") && overlap(labelBox(spots[i][1]), labelBox(spots[j][1])))
        out.push(`${spots[i][0]} overlaps ${spots[j][0]}`)
  return out
}

// your activities (hours, last 7 days) and the Everyday activities breakdown, as seen on the live site
const activities: S[] = [["Sleep", 45], ["Everyday activities", 23.75], ["Project", 16], ["Unproductive", 12.5], ["Work", 11.5],
  ["Watching", 11], ["Friends/Family", 8.5], ["Learning", 6], ["Career", 2.5], ["Exercise", 1], ["Travel", 0.75]]
  .map(([name, hours]) => ({ name: name as string, hours: hours as number }))
const everyday: S[] = [["Commute", 7.25], ["Shopping", 4.75], ["Cooking", 4.5], ["Chores", 3], ["Eating", 3], ["Bank/Hospital/Others", 1.25]]
  .map(([name, hours]) => ({ name: name as string, hours: hours as number }))

describe("pie labels never overlap", () => {
  for (const [R, compact, where] of [[120, true, "phone"], [109, true, "small phone"], [150, false, "desktop"], [89, false, "1024 px"]] as const) {
    it(`your data: ${where}`, () => {
      expect(problems(activities, R, compact)).toEqual([])
      expect(problems(everyday, R, compact)).toEqual([])
    })
  }
  it("200 random pies (phone and desktop)", () => {
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const names = ["Sleep", "Everyday activities", "Project", "Unproductive", "Work", "Watching", "Friends/Family", "Learning",
      "Career", "Exercise", "Travel", "Bank/Hospital/Others", "Random YT videos", "Movies & series"]
    const bad: string[] = []
    for (let t = 0; t < 200; t++) {
      const n = 2 + Math.floor(rnd() * 11)
      const slices = names.slice(0, n).map((name) => ({ name, hours: rnd() < 0.4 ? rnd() * 2 : rnd() * 30 }))
        .sort((a, b) => b.hours - a.hours)
      for (const [R, compact] of [[120, true], [150, false]] as const) bad.push(...problems(slices, R, compact).map((p) => `#${t} R${R}: ${p}`))
    }
    expect(bad.slice(0, 5)).toEqual([])
  })
  it("a moved label's line follows it", () => {
    const spots = layoutLabels(activities, 120, true)
    for (const s of spots.values()) if (s.kind === "outside") {
      const end = s.path![2], b = labelBox(s)
      expect(end[1]).toBeGreaterThanOrEqual(b[1] - 1)
      expect(end[1]).toBeLessThanOrEqual(b[3] + 1)
    }
  })
})
