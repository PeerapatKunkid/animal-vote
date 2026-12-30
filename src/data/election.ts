import { partiesFor } from './parties'
import { REGIONS } from './regions'
import type {
  Candidate,
  Election,
  MapTopology,
  Province,
  Region,
  RegionId,
  ResultsPayload,
  Seat,
} from './types'

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)

/** Index of the highest value, or null when all are zero; ties go to the higher `tiebreak`. */
function leaderOf(values: number[], tiebreak: number[]): number | null {
  let best = 0
  for (let i = 1; i < values.length; i++) {
    if (values[i] > values[best] || (values[i] === values[best] && tiebreak[i] > tiebreak[best])) {
      best = i
    }
  }
  return values[best] > 0 ? best : null
}

/** Largest remainder: whole quotas first, then the biggest fractions take what is left. */
export function shareSeats(votes: number[], seats: number): number[] {
  const total = sum(votes)
  if (!total) return votes.map(() => 0)
  const exact = votes.map((v) => (v * seats) / total)
  const out = exact.map(Math.floor)
  const byRemainder = exact.map((_, i) => i).sort((a, b) => exact[b] - out[b] - (exact[a] - out[a]))
  for (const i of byRemainder.slice(0, seats - sum(out))) out[i]++
  return out
}

export function buildElection(
  topology: MapTopology,
  payload: ResultsPayload,
  dark = false,
): Election {
  const palette = partiesFor(dark)
  const parties = payload.parties.map((id) => palette[id])
  const zeros = () => parties.map(() => 0)

  const listVotes = zeros()
  const seats = topology.objects.c.geometries.map((geometry, index): Seat => {
    const { p, n, area } = geometry.properties
    const result = payload.results[`${p}-${n}`]
    if (!result) throw new Error(`Missing result for ${p}-${n}`)
    const candidates = result.votes
      .map((votes, party): Candidate => ({ party, votes, name: result.names[party] }))
      .sort((a, b) => b.votes - a.votes)
    const total = sum(result.votes)
    result.list.forEach((v, i) => (listVotes[i] += v))
    return {
      index,
      province: p,
      no: n,
      area,
      eligible: result.eligible,
      total,
      candidates,
      winner: total ? candidates[0].party : null,
      counted: result.counted ?? 1,
      margin: total ? (candidates[0].votes - candidates[1].votes) / total : 0,
    }
  })

  /** Seats won in a group of constituencies, and who is ahead there. */
  const tally = (own: Seat[]) => {
    const wins = zeros()
    const votes = zeros()
    for (const seat of own) {
      if (seat.winner !== null) wins[seat.winner]++
      for (const c of seat.candidates) votes[c.party] += c.votes
    }
    return { wins, leader: leaderOf(wins, votes) }
  }

  const provinces = topology.provinces.map((meta): Province => {
    const own = seats.filter((s) => s.province === meta.code)
    const { wins, leader } = tally(own)
    const tied = leader !== null && wins.filter((w) => w === wins[leader]).length > 1
    return { ...meta, seats: own, wins, leader, tied }
  })
  const regions = REGIONS.map((meta): Region => {
    const own = provinces.filter((p) => p.region === meta.id).flatMap((p) => p.seats)
    return { ...meta, seats: own.length, ...tally(own) }
  })

  const { wins } = tally(seats)
  const listSeats = shareSeats(listVotes, payload.listSeats)
  return {
    mock: payload.mock,
    parties,
    seats,
    provinces,
    byCode: new Map(provinces.map((p) => [p.code, p])),
    regions,
    wins,
    listSeats,
    members: wins.map((w, i) => w + listSeats[i]),
    size: seats.length + payload.listSeats,
    counted: sum(seats.map((s) => s.counted)) / seats.length,
  }
}

/** Party indexes that have at least one win, most wins first. */
export const ranked = (wins: number[]) =>
  wins
    .map((_, i) => i)
    .filter((i) => wins[i] > 0)
    .sort((a, b) => wins[b] - wins[a])

export const leadVotes = (seat: Seat) => seat.candidates[0].votes - seat.candidates[1].votes

/** Seats won by the fewest votes, tightest first. */
export const closestSeats = (election: Election, region: RegionId | null, limit: number) =>
  election.seats
    .filter(
      (s) =>
        s.winner !== null &&
        (region === null || election.byCode.get(s.province)!.region === region),
    )
    .sort((a, b) => leadVotes(a) - leadVotes(b))
    .slice(0, limit)

export const majorityOf = (election: Election) => Math.floor(election.size / 2) + 1
