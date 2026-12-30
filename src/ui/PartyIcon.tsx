import { memo, type ReactNode } from 'react'
import type { Party, PartyId } from '../data/types'

const INK = '#1c2427'
const eyes = (y: number, dx = 5, r = 1.9, fill = INK) => (
  <>
    <circle cx={20 - dx} cy={y} r={r} fill={fill} />
    <circle cx={20 + dx} cy={y} r={r} fill={fill} />
  </>
)

/** Flat faces on a 40 x 40 grid. Each species is recognisable from its outline alone. */
const FACES: Record<PartyId, (color: string) => ReactNode> = {
  cat: (c) => (
    <>
      <path d="M6 5.5q0-2 1.8-1l8 5q4.2-1 8.4 0l8-5q1.8-1 1.8 1V22c0 8-6 13.5-14 13.5S6 30 6 22z" fill={c} />
      {eyes(20)}
      <path d="M18 25h4l-2 2.2z" fill={INK} />
    </>
  ),
  whale: (c) => (
    <>
      <path d="M3 22c0-7 6-11 13-11 8 0 12 5 13 10 2-1 3-3 3-5-3 0-5-2-5-6 3 0 5 1 6.5 3 1-2 3-3 5.5-3 0 4-1 6-3.5 6.5C35 26 29 33 17 33 8 33 3 28 3 22z" fill={c} />
      <path d="M4.5 26.5Q12 30 22 26.5 18 33 12 32.5 6.5 31 4.5 26.5z" fill="#fff" opacity=".85" />
      <circle cx="11" cy="21" r="1.9" fill="#fff" />
    </>
  ),
  frog: (c) => (
    <>
      <circle cx="11" cy="12" r="6.5" fill={c} />
      <circle cx="29" cy="12" r="6.5" fill={c} />
      <ellipse cx="20" cy="23" rx="16.5" ry="12" fill={c} />
      <circle cx="11" cy="12" r="3.7" fill="#fff" />
      <circle cx="29" cy="12" r="3.7" fill="#fff" />
      {eyes(12, 9)}
      <path d="M12 25q8 5.5 16 0" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  lion: (c) => (
    <>
      {Array.from({ length: 10 }, (_, i) => (
        <circle
          key={i}
          cx={20 + 12.5 * Math.cos((i * Math.PI) / 5)}
          cy={20 + 12.5 * Math.sin((i * Math.PI) / 5)}
          r="5.5"
          fill={c}
        />
      ))}
      <circle cx="20" cy="20" r="13" fill={c} />
      <circle cx="20" cy="21" r="9.5" fill="#fff" opacity=".88" />
      {eyes(19, 4)}
      <path d="M17.5 23.5h5L20 26.5z" fill={INK} />
    </>
  ),
  rabbit: (c) => (
    <>
      <ellipse cx="13.5" cy="10" rx="4.2" ry="9.5" fill={c} transform="rotate(-8 13.5 10)" />
      <ellipse cx="26.5" cy="10" rx="4.2" ry="9.5" fill={c} transform="rotate(8 26.5 10)" />
      <ellipse cx="20" cy="26" rx="13" ry="11.5" fill={c} />
      {eyes(24, 5, 1.9, '#fff')}
      <path d="M18.2 28h3.6L20 30z" fill="#fff" />
    </>
  ),
  owl: (c) => (
    <>
      <path d="M5 4q7 4 15 4t15-4v18c0 9-6 14-15 14S5 31 5 22z" fill={c} />
      <circle cx="13" cy="18" r="6.2" fill="#fff" />
      <circle cx="27" cy="18" r="6.2" fill="#fff" />
      {eyes(18, 7, 2.6)}
      <path d="M17.5 23h5L20 28z" fill="#fff" />
    </>
  ),
  elephant: (c) => (
    <>
      <ellipse cx="8.5" cy="17" rx="7.5" ry="10" fill={c} />
      <ellipse cx="31.5" cy="17" rx="7.5" ry="10" fill={c} />
      <path d="M9.5 16C9.5 9 14 5 20 5s10.5 4 10.5 11c0 6-3 8-6 9.5V33q0 4-4.5 4t-4.5-4v-7.5c-3-1.5-6-3.5-6-9.5z" fill={c} stroke="#fff" strokeWidth="1.5" />
      {eyes(16)}
    </>
  ),
}

export const PartyIcon = memo(function PartyIcon({ party, size = 24 }: { party: Party | null; size?: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true" className="party-icon">
      {party ? FACES[party.id](party.color) : <circle cx="20" cy="20" r="15" className="no-result" />}
    </svg>
  )
})
