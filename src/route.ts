import { useCallback, useSyncExternalStore } from 'react'

export interface Route {
  province: number | null
  seat: number | null
}

/** `#/50` is a province, `#/50/3` a constituency in it. Shareable, and Back works. */
export function parseRoute(hash: string): Route {
  const match = /^#\/(\d+)(?:\/(\d+))?$/.exec(hash)
  return {
    province: match ? Number(match[1]) : null,
    seat: match?.[2] ? Number(match[2]) : null,
  }
}

export const formatRoute = ({ province, seat }: Route) =>
  province === null ? '#/' : seat === null ? `#/${province}` : `#/${province}/${seat}`

const subscribe = (notify: () => void) => {
  addEventListener('hashchange', notify)
  return () => removeEventListener('hashchange', notify)
}

export function useRoute(): [Route, (next: Route) => void] {
  const hash = useSyncExternalStore(subscribe, () => location.hash)
  const go = useCallback((next: Route) => {
    location.hash = formatRoute(next)
  }, [])
  return [parseRoute(hash), go]
}
