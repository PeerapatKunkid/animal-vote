import type { MultiPolygon, Polygon, Topology } from 'topojson-specification'

export type PartyId = 'cat' | 'whale' | 'frog' | 'lion' | 'rabbit' | 'owl' | 'elephant'

export interface Party {
  id: PartyId
  name: string
  color: string
}

/** Shape of public/mock/results.json. A real API only has to return this. */
export interface ResultsPayload {
  mock: boolean
  /** Seats shared out nationwide by party-list votes. */
  listSeats: number
  parties: PartyId[]
  /** Keyed by `${provinceCode}-${constituencyNo}`. */
  results: Record<string, SeatResult>
}

/** Every list follows the payload's `parties` order. */
export interface SeatResult {
  eligible: number
  /** Constituency ballot. */
  votes: number[]
  /** Party-list ballot. */
  list: number[]
  names: string[]
  /** Share of ballots counted so far (0..1). Leave out once counting is complete. */
  counted?: number
}

export interface SeatProps {
  p: number
  n: number
  at: [number, number]
  area: string
}

export type RegionId = 'North' | 'Northeast' | 'West' | 'Central' | 'East' | 'South'

export interface ProvinceMeta {
  code: number
  th: string
  en: string
  region: RegionId
}

type SeatShape = (Polygon<SeatProps> | MultiPolygon<SeatProps>) & { properties: SeatProps }

export type MapTopology = Topology<{
  c: { type: 'GeometryCollection'; geometries: SeatShape[] }
}> & {
  provinces: ProvinceMeta[]
}

export interface Candidate {
  party: number
  name: string
  votes: number
}

export interface Seat {
  /** Position in the topology, shared with the GPU state texture. */
  index: number
  province: number
  no: number
  area: string
  eligible: number
  total: number
  /** Sorted by votes, highest first. */
  candidates: Candidate[]
  /** Party in front, or null before the first ballots are in. */
  winner: number | null
  /** Share of ballots counted (0..1). */
  counted: number
  /** Lead over second place, as a share of valid votes (0..1). */
  margin: number
}

export interface Province extends ProvinceMeta {
  seats: Seat[]
  /** Seats won per party index. */
  wins: number[]
  leader: number | null
  /** True when seats are level and total votes decided the leader. */
  tied: boolean
}

export interface Region {
  id: RegionId
  name: string
  seats: number
  /** Seats won per party index. */
  wins: number[]
  /** Most seats; total votes decide a tie. Null before any result. */
  leader: number | null
}

export interface Election {
  mock: boolean
  parties: Party[]
  seats: Seat[]
  provinces: Province[]
  byCode: Map<number, Province>
  regions: Region[]
  /** Constituency seats per party. */
  wins: number[]
  /** Party-list seats per party. */
  listSeats: number[]
  /** Both kinds of seats per party. */
  members: number[]
  /** Size of the house. */
  size: number
  /** Share of the count that is in (0..1). */
  counted: number
}
