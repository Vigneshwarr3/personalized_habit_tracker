import { useEffect, useState, useSyncExternalStore } from "react"

/** True inside the Habit Tracker Android app (it adds "HabitTrackerApp/<version>" to its user agent). */
export const inApp = (): boolean => navigator.userAgent.includes("HabitTrackerApp")

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query)
      m.addEventListener("change", cb)
      return () => m.removeEventListener("change", cb)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** Phone-sized screen (layout stacks). */
export const useIsNarrow = () => useMediaQuery("(max-width: 767px)")
/** Touch screen (tap instead of drag on charts). */
export const useIsTouch = () => useMediaQuery("(pointer: coarse)")
export const useIsDark = () => useMediaQuery("(prefers-color-scheme: dark)")

/** Width/height of an element, kept up to date (0 until measured). */
export function useSize<T extends HTMLElement>() {
  const [el, ref] = useState<T | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    if (!el) return
    const ro = new ResizeObserver(([e]) => setSize({ width: Math.floor(e.contentRect.width), height: Math.floor(e.contentRect.height) }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])
  return [ref, size] as const
}
