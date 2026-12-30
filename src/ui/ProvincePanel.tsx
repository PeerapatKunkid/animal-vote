import { useEffect, useRef } from 'react'
import type { Election, Province, Seat } from '../data/types'
import { leadVotes, ranked } from '../data/election'
import { regionName } from '../data/regions'
import { number, percent } from './format'
import { PartyIcon } from './PartyIcon'
import { SeatBar } from './SeatBar'

/** Height of the back button that stays pinned to the top of the panel. */
const STICKY_HEADER = 44

interface Props {
  election: Election
  province: Province
  seatNo: number | null
  onSeat(no: number | null): void
  onBack(): void
}

export function ProvincePanel({ election, province, seatNo, onSeat, onBack }: Props) {
  const { parties } = election
  return (
    <>
      <button type="button" className="back" onClick={onBack}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        ทั้งประเทศ
      </button>
      <div className="province-title">
        <h2>{province.th}</h2>
        <p>
          {regionName(province.region)}, {province.seats.length} เขต
        </p>
      </div>

      <SeatBar parties={parties} wins={province.wins} total={province.seats.length} />
      <ul className="legend">
        {ranked(province.wins).map((i) => (
          <li key={i}>
            <PartyIcon party={parties[i]} size={22} />
            {parties[i].name} <strong>{province.wins[i]}</strong>
          </li>
        ))}
      </ul>
      {province.tied && province.leader !== null && (
        <p className="hint">
          ที่นั่งเท่ากัน แผนที่ประเทศใช้สีพรรค{parties[province.leader].name} ซึ่งได้คะแนนรวมมากกว่า
        </p>
      )}

      <ul className="rows seats">
        {province.seats.map((seat) => (
          <SeatRow
            key={seat.no}
            election={election}
            seat={seat}
            open={seat.no === seatNo}
            onToggle={() => onSeat(seat.no === seatNo ? null : seat.no)}
          />
        ))}
      </ul>
    </>
  )
}

function SeatRow({
  election,
  seat,
  open,
  onToggle,
}: {
  election: Election
  seat: Seat
  open: boolean
  onToggle(): void
}) {
  const item = useRef<HTMLLIElement>(null)
  const [top] = seat.candidates
  const party = seat.winner === null ? null : election.parties[seat.winner]
  const counting = seat.counted < 1
  const detailId = `seat-${seat.province}-${seat.no}`

  // Picking a constituency on the map brings its row into view. Scrolls the panel only:
  // scrollIntoView would also shift the page behind the bottom sheet.
  useEffect(() => {
    const panel = item.current?.closest('.sheet-body')
    if (!open || !panel) return
    const row = item.current!.getBoundingClientRect()
    const view = panel.getBoundingClientRect()
    const above = row.top - view.top - STICKY_HEADER
    const below = row.bottom - view.bottom + 12
    if (above < 0 || below > 0) panel.scrollBy(0, above < 0 ? above : Math.min(above, below))
  }, [open])

  return (
    <li ref={item} data-open={open || undefined}>
      <button type="button" className="row" aria-expanded={open} aria-controls={detailId} onClick={onToggle}>
        <PartyIcon party={party} size={34} />
        <span className="row-main">
          <strong>เขต {seat.no}</strong>
          <span>
            {party ? `${party.name}, ${top.name}` : 'รอผลคะแนน'}
          </span>
        </span>
        <span className="row-figure small">{party && percent(top.votes / seat.total)}</span>
      </button>
      {open && (
        <div className="seat-detail" id={detailId}>
          <p className="hint">{seat.area}</p>
          <ol>
            {seat.candidates.map((c) => {
              const p = election.parties[c.party]
              return (
                <li key={c.party}>
                  <PartyIcon party={p} size={20} />
                  <span className="candidate">
                    {c.name} <small>{p.name}</small>
                  </span>
                  <span className="votes">{number(c.votes)}</span>
                  <span className="bar">
                    <span style={{ width: `${(c.votes / (top.votes || 1)) * 100}%`, background: p.color }} />
                  </span>
                </li>
              )
            })}
          </ol>
          <p className="hint">
            {counting && `นับแล้ว ${Math.floor(seat.counted * 100)}%, `}
            {counting ? 'นำห่าง' : 'ชนะห่าง'} {number(leadVotes(seat))} คะแนน, บัตรดี{' '}
            {number(seat.total)} จากผู้มีสิทธิ {number(seat.eligible)} คน
          </p>
        </div>
      )}
    </li>
  )
}
