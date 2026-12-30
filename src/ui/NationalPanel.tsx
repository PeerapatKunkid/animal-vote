import { useMemo, useState } from 'react'
import { closestSeats, leadVotes, majorityOf } from '../data/election'
import { regionName } from '../data/regions'
import type { Election, Seat } from '../data/types'
import { number } from './format'
import { PartyIcon } from './PartyIcon'
import { RegionGrid, type RegionGridProps } from './RegionGrid'
import { SeatBar } from './SeatBar'

export type Tab = 'parties' | 'provinces' | 'close' | 'coalition'

const TABS: { id: Tab; name: string }[] = [
  { id: 'parties', name: 'พรรค' },
  { id: 'provinces', name: 'จังหวัด' },
  { id: 'close', name: 'สูสี' },
  { id: 'coalition', name: 'จับขั้ว' },
]

const CLOSE_LIMIT = 15

interface Props extends RegionGridProps {
  election: Election
  tab: Tab
  onTab(tab: Tab): void
  party: number | null
  onParty(party: number | null): void
  coalition: number[]
  onCoalition(parties: number[]): void
  onProvince(code: number): void
  onSeat(seat: Seat): void
}

export function NationalPanel({
  election,
  tab,
  onTab,
  party,
  onParty,
  coalition,
  onCoalition,
  region,
  onRegion,
  onProvince,
  onSeat,
}: Props) {
  const { parties, members, size } = election
  const order = useMemo(
    () => parties.map((_, i) => i).sort((a, b) => members[b] - members[a]),
    [parties, members],
  )
  const lead = members[order[0]]
  const first = lead > 0 ? parties[order[0]] : null

  return (
    <>
      <section className="hero" aria-label="พรรคอันดับหนึ่ง">
        <PartyIcon party={first} size={60} />
        <div>
          <p>
            {!first
              ? 'รอผลคะแนนแรก'
              : `พรรค${first.name}${election.counted < 1 ? 'นำอยู่' : 'ได้มากที่สุด'}`}
          </p>
          <p className="hero-figure">
            {lead} <small>จาก {size} ที่นั่ง</small>
          </p>
        </div>
      </section>
      <SeatBar parties={parties} wins={members} total={size} majority={majorityOf(election)} />

      <div className="panel-regions">
        <RegionGrid election={election} region={region} onRegion={onRegion} />
      </div>

      <div className="segmented wide" role="group" aria-label="ดูผลตาม">
        {TABS.map((t) => (
          <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => onTab(t.id)}>
            {t.name}
          </button>
        ))}
      </div>

      {tab === 'parties' && (
        <PartyList election={election} order={order} party={party} onParty={onParty} />
      )}
      {tab === 'provinces' && <ProvinceList election={election} onProvince={onProvince} />}
      {tab === 'close' && <CloseList election={election} region={region} onSeat={onSeat} />}
      {tab === 'coalition' && (
        <Coalition
          election={election}
          order={order}
          coalition={coalition}
          onCoalition={onCoalition}
        />
      )}

      <p className="credits">
        {election.mock && 'พรรค ผู้สมัคร และคะแนนเป็นข้อมูลจำลองทั้งหมด ไม่ใช่ผลเลือกตั้งจริง '}
        ขอบเขตเขตเลือกตั้งโดย <a href={`${import.meta.env.BASE_URL}licenses.txt`}>Kittapat Ratanaphupha (MIT)</a>
      </p>
    </>
  )
}

function PartyList({
  election,
  order,
  party,
  onParty,
}: Pick<Props, 'election' | 'party' | 'onParty'> & { order: number[] }) {
  return (
    <>
      <p className="hint">
        {party === null
          ? 'แตะพรรคเพื่อดูเฉพาะเขตที่ชนะบนแผนที่'
          : `แผนที่แสดงเฉพาะเขตที่พรรค${election.parties[party].name}ชนะ`}
      </p>
      <ul className="rows">
        {order.map((i) => {
          const p = election.parties[i]
          return (
            <li key={p.id}>
              <button
                type="button"
                className="row"
                aria-pressed={party === i}
                data-dim={(party !== null && party !== i) || undefined}
                onClick={() => onParty(party === i ? null : i)}
              >
                <PartyIcon party={p} size={34} />
                <span className="row-main">
                  <strong>{p.name}</strong>
                  <span>
                    เขต {election.wins[i]}, บัญชีรายชื่อ {election.listSeats[i]}
                  </span>
                </span>
                <span className="row-figure">{election.members[i]}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function ProvinceList({ election, onProvince }: Pick<Props, 'election' | 'onProvince'>) {
  const [query, setQuery] = useState('')
  const sorted = useMemo(
    () => [...election.provinces].sort((a, b) => a.th.localeCompare(b.th, 'th')),
    [election],
  )
  const q = query.trim().toLowerCase()
  const shown = q ? sorted.filter((p) => p.th.includes(q) || p.en.toLowerCase().includes(q)) : sorted

  return (
    <>
      <input
        type="search"
        className="search"
        placeholder="ค้นหาจังหวัด"
        aria-label="ค้นหาจังหวัด"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {shown.length === 0 && <p className="hint">ไม่พบจังหวัดที่ตรงกับ “{query}”</p>}
      <ul className="rows">
        {shown.map((p) => (
          <li key={p.code}>
            <button type="button" className="row" onClick={() => onProvince(p.code)}>
              <PartyIcon party={p.leader === null ? null : election.parties[p.leader]} size={28} />
              <span className="row-main">
                <strong>{p.th}</strong>
                <SeatBar parties={election.parties} wins={p.wins} total={p.seats.length} thin />
              </span>
              <span className="row-figure small">{number(p.seats.length)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function CloseList({ election, region, onSeat }: Pick<Props, 'election' | 'region' | 'onSeat'>) {
  const seats = useMemo(() => closestSeats(election, region, CLOSE_LIMIT), [election, region])
  const counting = election.counted < 1
  return (
    <>
      <p className="hint">
        {seats.length} เขตที่{counting ? 'นำ' : 'ชนะ'}กันน้อยที่สุด
        {region ? `ใน${regionName(region)}` : 'ในประเทศ'}
      </p>
      <ul className="rows">
        {seats.map((seat) => {
          const [first, second] = seat.candidates.map((c) => election.parties[c.party])
          return (
            <li key={seat.index}>
              <button type="button" className="row" onClick={() => onSeat(seat)}>
                <span className="versus">
                  <PartyIcon party={first} size={30} />
                  <PartyIcon party={second} size={20} />
                </span>
                <span className="row-main">
                  <strong>
                    {election.byCode.get(seat.province)!.th} เขต {seat.no}
                  </strong>
                  <span>
                    {first.name} {seat.counted < 1 ? 'นำ' : 'ชนะ'} {second.name}
                  </span>
                </span>
                <span className="row-figure small">
                  {number(leadVotes(seat))} <small>คะแนน</small>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function Coalition({
  election,
  order,
  coalition,
  onCoalition,
}: Pick<Props, 'election' | 'coalition' | 'onCoalition'> & { order: number[] }) {
  const majority = majorityOf(election)
  const wins = election.members.map((w, i) => (coalition.includes(i) ? w : 0))
  const seats = wins.reduce((a, b) => a + b, 0)
  const toggle = (i: number) =>
    onCoalition(coalition.includes(i) ? coalition.filter((p) => p !== i) : [...coalition, i])

  return (
    <>
      <div className="coalition">
        <p aria-live="polite">
          <strong>{seats} ที่นั่ง</strong>{' '}
          {seats === 0
            ? 'เลือกพรรคที่จะรวมเสียงกัน'
            : seats >= majority
              ? 'เกินครึ่ง ตั้งรัฐบาลได้'
              : `ขาดอีก ${majority - seats} ที่นั่ง`}
        </p>
        <SeatBar
          parties={election.parties}
          wins={wins}
          total={election.size}
          majority={majority}
        />
      </div>
      <ul className="rows">
        {order.map((i) => {
          const p = election.parties[i]
          const picked = coalition.includes(i)
          return (
            <li key={p.id}>
              <button type="button" className="row" aria-pressed={picked} onClick={() => toggle(i)}>
                <span className="tick" aria-hidden="true">
                  {picked && (
                    <svg viewBox="0 0 24 24" width="16" height="16">
                      <path
                        d="M5 12.5l4.5 4.5L19 7.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </span>
                <PartyIcon party={p} size={30} />
                <span className="row-main">
                  <strong>{p.name}</strong>
                </span>
                <span className="row-figure">{election.members[i]}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {coalition.length > 0 && (
        <button type="button" className="text-button" onClick={() => onCoalition([])}>
          ล้างที่เลือก
        </button>
      )}
    </>
  )
}
