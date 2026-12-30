import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildElection, closestSeats, leadVotes, majorityOf, shareSeats } from '../src/data/election'
import { payloadAt } from '../src/data/live'
import type { MapTopology, ResultsPayload } from '../src/data/types'
import { buildMapGeometry, labelPoint, mergeBounds } from '../src/map/geometry'
import { computeSeatState, hexToRgb, STRIDE, type MapView } from '../src/map/view'
import { formatRoute, parseRoute } from '../src/route'

const read = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T
const topology = read<MapTopology>('src/data/map.topo.json')
const payload = read<ResultsPayload>('public/mock/results.json')
const election = buildElection(topology, payload)
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)

describe('election', () => {
  it('covers 400 seats in 77 provinces, each counted once', () => {
    expect(election.seats).toHaveLength(400)
    expect(election.provinces).toHaveLength(77)
    expect(sum(election.wins)).toBe(400)
    expect(sum(election.provinces.map((p) => p.seats.length))).toBe(400)
    expect(election.byCode.get(10)!.seats).toHaveLength(33)
  })

  it('fills a 500-seat house from both ballots', () => {
    expect(sum(election.listSeats)).toBe(100)
    expect(sum(election.members)).toBe(500)
    expect(majorityOf(election)).toBe(251)
  })

  it('shares list seats by largest remainder', () => {
    expect(shareSeats([470, 160, 158, 120, 61, 31], 10)).toEqual([5, 2, 1, 1, 1, 0])
    expect(shareSeats([0, 0], 10)).toEqual([0, 0])
  })

  it('splits every seat into exactly one of six regions', () => {
    expect(election.regions).toHaveLength(6)
    expect(sum(election.regions.map((r) => r.seats))).toBe(400)
    for (const r of election.regions) {
      expect(sum(r.wins)).toBe(r.seats)
      expect(r.wins[r.leader!]).toBe(Math.max(...r.wins))
    }
    election.parties.forEach((_, i) => {
      expect(sum(election.regions.map((r) => r.wins[i]))).toBe(election.wins[i])
    })
  })

  it('lists the tightest seats first, within a region when asked', () => {
    const all = closestSeats(election, null, 15)
    expect(all).toHaveLength(15)
    const smallest = Math.min(...election.seats.map(leadVotes))
    expect(leadVotes(all[0])).toBe(smallest)
    all.slice(1).forEach((s, i) => expect(leadVotes(s)).toBeGreaterThanOrEqual(leadVotes(all[i])))
    for (const s of closestSeats(election, 'East', 15)) {
      expect(election.byCode.get(s.province)!.region).toBe('East')
    }
  })

  it('numbers constituencies 1..n without gaps', () => {
    for (const p of election.provinces) {
      expect(p.seats.map((s) => s.no)).toEqual(p.seats.map((_, i) => i + 1))
    }
  })

  it('never reports more valid votes than eligible voters', () => {
    for (const s of election.seats) {
      expect(s.total).toBeLessThanOrEqual(s.eligible)
      expect(s.candidates[0].votes).toBeGreaterThanOrEqual(s.candidates[1].votes)
    }
  })

  it('breaks a seat tie by total votes', () => {
    const mini = structuredClone(topology)
    mini.objects.c.geometries = mini.objects.c.geometries.filter((g) => g.properties.p === 18)
    mini.provinces = mini.provinces.filter((p) => p.code === 18)
    const row = (votes: number[]) => ({ eligible: 1000, votes, list: votes, names: ['a', 'b'] })
    const e = buildElection(mini, {
      mock: true,
      listSeats: 2,
      parties: ['cat', 'whale'],
      results: { '18-1': row([60, 40]), '18-2': row([10, 90]) },
    })
    expect(e.provinces[0]).toMatchObject({ wins: [1, 1], leader: 1, tied: true })
  })
})

describe('map geometry', () => {
  const g = buildMapGeometry(topology)

  it('fills every constituency without losing area', () => {
    const cap = new Float64Array(g.count)
    for (let i = 0; i < g.capIndex.length; i += 3) {
      const [a, b, c] = [g.capIndex[i] * 2, g.capIndex[i + 1] * 2, g.capIndex[i + 2] * 2]
      const p = g.capPositions
      cap[g.capSeats[a / 2]] +=
        Math.abs((p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[c] - p[a]) * (p[b + 1] - p[a + 1])) / 2
    }
    const ring = new Float64Array(g.count)
    for (let i = 0; i < g.segments.length; i += 4) {
      const [ax, az, bx, bz] = g.segments.subarray(i, i + 4)
      ring[g.segmentInfo[i / 2]] += (ax * bz - bx * az) / 2
    }
    cap.forEach((area, i) => {
      expect(area).toBeGreaterThan(0)
      expect(Math.abs(area - ring[i]) / area).toBeLessThan(0.01)
    })
  })

  it('keeps every province label inside its own bounds', () => {
    for (const p of election.provinces) {
      const seats = p.seats.map((s) => s.index)
      const { x, z, span } = labelPoint(g, seats)
      const box = mergeBounds(seats.map((i) => g.bounds[i]))
      expect(span, p.en).toBeGreaterThan(0)
      expect(x - span / 2, p.en).toBeGreaterThanOrEqual(box.minX - 0.01)
      expect(x + span / 2, p.en).toBeLessThanOrEqual(box.maxX + 0.01)
      expect(z).toBeGreaterThan(box.minZ)
      expect(z).toBeLessThan(box.maxZ)
    }
  })

  it('stays small enough for phones', () => {
    expect(g.segments.length / 4).toBeLessThan(60_000)
  })
})

const base: MapView = { province: null, seat: null, colorBy: 'province', parties: [], region: null, dark: false, hover: null }
const at = (state: Float32Array, index: number) => state.subarray(index * STRIDE, index * STRIDE + 4)
const rgb = (hex: string) => Float32Array.from(hexToRgb(hex))

describe('map view', () => {

  it('paints a province with its leader and keeps the country level', () => {
    const state = computeSeatState(election, base, 0)
    const bangkok = election.byCode.get(10)!
    for (const s of bangkok.seats) {
      expect(at(state, s.index).slice(0, 3)).toEqual(rgb(election.parties[bangkok.leader!].color))
    }
    expect(new Set(election.seats.map((s) => at(state, s.index)[3])).size).toBe(1)
  })

  it('shows only seats won by the spotlighted parties', () => {
    const state = computeSeatState(election, { ...base, parties: [0, 2] }, 0)
    for (const s of election.seats) {
      const expected = [0, 2].includes(s.winner!) ? election.parties[s.winner!].color : '#d3dbde'
      expect(at(state, s.index).slice(0, 3)).toEqual(rgb(expected))
    }
  })

  it('mutes everything outside a spotlighted region', () => {
    const state = computeSeatState(election, { ...base, region: 'South' }, 0)
    for (const p of election.provinces) {
      const expected = p.region === 'South' ? election.parties[p.leader!].color : '#d3dbde'
      for (const s of p.seats) expect(at(state, s.index).slice(0, 3)).toEqual(rgb(expected))
    }
  })

  it('paints the selected province by seat and mutes the rest', () => {
    const state = computeSeatState(election, { ...base, province: 50 }, 20)
    for (const s of election.seats) {
      const expected = s.province === 50 ? election.parties[s.winner!].color : '#d3dbde'
      expect(at(state, s.index).slice(0, 3)).toEqual(rgb(expected))
    }
  })
})

describe('live count', () => {
  it('starts empty and leaves every seat undecided', () => {
    const start = buildElection(topology, payloadAt(payload, 0))
    expect(start.counted).toBe(0)
    expect(sum(start.members)).toBe(0)
    expect(start.seats.every((s) => s.winner === null)).toBe(true)
    const muted = computeSeatState(start, base, 0)
    expect(at(muted, 0).slice(0, 3)).toEqual(rgb('#d3dbde'))
  })

  it('only ever adds votes and ends on the final result', () => {
    let before = payloadAt(payload, 0)
    for (const t of [0.2, 0.4, 0.6, 0.8, 0.97, 1]) {
      const now = payloadAt(payload, t)
      for (const [key, r] of Object.entries(now.results)) {
        r.votes.forEach((v, i) => {
          expect(v).toBeGreaterThanOrEqual(before.results[key].votes[i])
          expect(v).toBeLessThanOrEqual(payload.results[key].votes[i])
        })
      }
      before = now
    }
    expect(before).toBe(payload)
  })

  it('lets leads change hands on the way', () => {
    const half = buildElection(topology, payloadAt(payload, 0.5))
    const flipped = half.seats.filter((s, i) => s.winner !== null && s.winner !== election.seats[i].winner)
    expect(flipped.length).toBeGreaterThan(5)
  })
})

describe('route', () => {
  it('round-trips', () => {
    for (const hash of ['#/', '#/50', '#/50/3']) expect(formatRoute(parseRoute(hash))).toBe(hash)
    expect(parseRoute('#/abc')).toEqual({ province: null, seat: null })
  })
})
