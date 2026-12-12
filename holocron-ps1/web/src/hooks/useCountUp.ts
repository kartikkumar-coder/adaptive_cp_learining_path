import { useEffect, useRef, useState } from 'react'

/**
 * Smoothly animates a numeric value toward `target` using requestAnimationFrame.
 * Respects `prefers-reduced-motion` by snapping immediately when enabled.
 */
export function useCountUp(target: number | null, durationMs = 420): number | null {
  const [display, setDisplay] = useState<number | null>(target)
  const prevRef = useRef<number | null>(target)

  useEffect(() => {
    if (target === null || !Number.isFinite(target)) {
      prevRef.current = target
      setDisplay(target)
      return
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    if (prefersReduced) {
      prevRef.current = target
      setDisplay(target)
      return
    }

    const from = prevRef.current ?? 0
    if (from === target) {
      setDisplay(target)
      return
    }

    let rafId = 0
    const start = performance.now()

    const tick = (now: number) => {
      const elapsed = now - start
      const t = Math.min(1, elapsed / durationMs)
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - t, 3)
      const current = Math.round(from + (target - from) * eased)
      setDisplay(current)
      if (t < 1) {
        rafId = requestAnimationFrame(tick)
      } else {
        prevRef.current = target
      }
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [target, durationMs])

  return display
}
