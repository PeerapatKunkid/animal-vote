import type { Election, RegionId } from '../data/types'
import { PartyIcon } from './PartyIcon'
import { SeatBar } from './SeatBar'

export interface RegionGridProps {
  election: Election
  region: RegionId | null
  onRegion(region: RegionId | null): void
}

/** Leading party per region. Pressing a cell spotlights that region on the map. */
export function RegionGrid({ election, region, onRegion }: RegionGridProps) {
  return (
    <ul className="region-grid" aria-label="พรรคที่ได้มากที่สุดในแต่ละภาค">
      {election.regions.map((r) => {
        const party = r.leader === null ? null : election.parties[r.leader]
        return (
          <li key={r.id}>
            <button
              type="button"
              aria-pressed={region === r.id}
              onClick={() => onRegion(region === r.id ? null : r.id)}
            >
              <span className="region-name">{r.name}</span>
              <span className="region-leader">
                <PartyIcon party={party} size={26} />
                <span>
                  <strong>{party ? party.name : 'รอผล'}</strong>
                  <span>
                    {r.leader === null ? 0 : r.wins[r.leader]}/{r.seats} ที่นั่ง
                  </span>
                </span>
              </span>
              <SeatBar parties={election.parties} wins={r.wins} total={r.seats} thin />
            </button>
          </li>
        )
      })}
    </ul>
  )
}
