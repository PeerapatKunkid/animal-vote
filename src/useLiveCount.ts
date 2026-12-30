import { useCallback, useEffect, useState } from 'react'

const DURATION_MS = 40_000
const TICK_MS = 300

interface LiveState {
  /** Position in the simulated count, 0..1. */
  t: number
  playing: boolean
}

export interface LiveCount {
  /** Null when showing the final result. */
  state: LiveState | null
  start(): void
  toggle(): void
  stop(): void
}

export function useLiveCount(): LiveCount {
  const [state, setState] = useState<LiveState | null>(null)
  const playing = state?.playing ?? false

  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    const timer = setInterval(() => {
      const now = performance.now()
      // Capped, so a background tab resumes where it was instead of jumping ahead.
      const step = Math.min(now - last, TICK_MS * 2) / DURATION_MS
      last = now
      setState((s) => (s && s.t + step < 1 ? { ...s, t: s.t + step } : null))
    }, TICK_MS)
    return () => clearInterval(timer)
  }, [playing])

  return {
    state,
    start: useCallback(() => setState({ t: 0, playing: true }), []),
    toggle: useCallback(() => setState((s) => s && { ...s, playing: !s.playing }), []),
    stop: useCallback(() => setState(null), []),
  }
}
