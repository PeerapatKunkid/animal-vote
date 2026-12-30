import { useCallback, useEffect, useState } from 'react'

const KEY = 'theme'

/** index.html sets data-theme before first paint; this keeps it in step afterwards. */
export function useTheme(): [boolean, () => void] {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    const sea = getComputedStyle(document.documentElement).getPropertyValue('--sea').trim()
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', sea)
  }, [dark])

  const toggle = useCallback(() => {
    setDark((d) => {
      try {
        localStorage.setItem(KEY, d ? 'light' : 'dark')
      } catch {
        // Storage can be blocked; the choice then lasts for this visit only.
      }
      return !d
    })
  }, [])
  return [dark, toggle]
}
