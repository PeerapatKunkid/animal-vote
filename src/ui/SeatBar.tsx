import type { Party } from '../data/types'
import { ranked } from '../data/election'

/** One whole split by seats won. The numbers are always repeated in a list nearby. */
export function SeatBar({
  parties,
  wins,
  majority,
  total = wins.reduce((a, b) => a + b, 0),
  thin = false,
}: {
  parties: Party[]
  wins: number[]
  majority?: number
  /** Seats the full width stands for, when `wins` covers only part of them. */
  total?: number
  thin?: boolean
}) {
  const order = ranked(wins)
  const rest = total - wins.reduce((a, b) => a + b, 0)
  return (
    <div className={thin ? 'seat-bar thin' : 'seat-bar'}>
      <div
        className="seat-bar-track"
        role="img"
        aria-label={order.map((i) => `${parties[i].name} ${wins[i]} ที่นั่ง`).join(', ') || 'ยังไม่มีที่นั่ง'}
      >
        {order.map((i) => (
          <span
            key={i}
            style={{ flexGrow: wins[i], background: parties[i].color }}
            title={`${parties[i].name} ${wins[i]} ที่นั่ง`}
          />
        ))}
        {rest > 0 && <span className="seat-bar-rest" style={{ flexGrow: rest }} />}
      </div>
      {majority !== undefined && (
        <span className="seat-bar-majority" style={{ left: `${(majority / total) * 100}%` }}>
          เกินครึ่ง {majority}
        </span>
      )}
    </div>
  )
}
