import { ShapeUtils, Vector2 } from 'three'
import type { MapTopology } from '../data/types'

/** Web Mercator metres -> world units. The country is about 92 x 170 units. */
const CENTER_X = 11_298_000
const CENTER_Y = 1_477_000
const SCALE = 1e-4

export const toWorld = (x: number, y: number): [number, number] => [
  (x - CENTER_X) * SCALE,
  -(y - CENTER_Y) * SCALE,
]

export interface Bounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface MapGeometry {
  count: number
  /** Top faces: x,z per vertex plus the seat each vertex belongs to. */
  capPositions: Float32Array
  capSeats: Uint16Array
  capIndex: Uint32Array
  /** Border segments, instanced for both walls and outlines: ax,az,bx,bz. */
  segments: Float32Array
  /** seat, kind (1 = province border or coast, 0 = border inside a province). */
  segmentInfo: Uint16Array
  /** Segments of seat i are segmentStart[i] up to segmentStart[i + 1]. */
  segmentStart: Uint32Array
  /** Interior label point per seat: x,z. */
  anchors: Float32Array
  bounds: Bounds[]
  /** Outer rings, used once to paint the ground shadow. */
  outlines: number[][]
}

type Ring = { points: number[]; kinds: number[] }

const emptyBounds = (): Bounds => ({
  minX: Infinity,
  maxX: -Infinity,
  minZ: Infinity,
  maxZ: -Infinity,
})

export function mergeBounds(list: Bounds[]): Bounds {
  const out = emptyBounds()
  for (const b of list) {
    out.minX = Math.min(out.minX, b.minX)
    out.maxX = Math.max(out.maxX, b.maxX)
    out.minZ = Math.min(out.minZ, b.minZ)
    out.maxZ = Math.max(out.maxZ, b.maxZ)
  }
  return out
}

function signedArea(p: number[]): number {
  let area = 0
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    area += p[j] * p[i + 1] - p[i] * p[j + 1]
  }
  return area / 2
}

export interface LabelPoint {
  x: number
  z: number
  /** Uninterrupted width around the point, in world units. */
  span: number
  /** Same, from north to south. */
  rise: number
}

/** Finds the widest horizontal run inside a group of seats, so a name stays within its borders. */
export function labelPoint(g: MapGeometry, seats: number[]): LabelPoint {
  const edges: number[][] = []
  for (const seat of seats) {
    for (let i = g.segmentStart[seat]; i < g.segmentStart[seat + 1]; i++) {
      if (g.segmentInfo[i * 2 + 1] === 1) edges.push([...g.segments.subarray(i * 4, i * 4 + 4)])
    }
  }
  /** Runs of land along one row, as [left, right] pairs. */
  const runsAt = (z: number) => {
    const cuts = edges
      .filter(([, az, , bz]) => az > z !== bz > z)
      .map(([ax, az, bx, bz]) => ax + ((z - az) / (bz - az)) * (bx - ax))
      .sort((p, q) => p - q)
    return cuts.flatMap((x, i) => (i % 2 === 0 && i + 1 < cuts.length ? [[x, cuts[i + 1]]] : []))
  }

  const riseAt = (x: number, z: number) => {
    const gaps = edges
      .filter(([ax, , bx]) => ax > x !== bx > x)
      .map(([ax, az, bx, bz]) => Math.abs(az + ((x - ax) / (bx - ax)) * (bz - az) - z))
    return 2 * Math.min(...gaps)
  }

  const { minZ, maxZ } = mergeBounds(seats.map((i) => g.bounds[i]))
  const rows = 24
  // Prefer rows with enough land above and below for a line of text.
  for (const band of [1.4, 0.6, 0]) {
    let best = { x: 0, z: 0, span: 0 }
    let bestScore = 0
    for (let i = 1; i < rows; i++) {
      const z = minZ + ((maxZ - minZ) * i) / rows
      const [above, below] = [runsAt(z - band), runsAt(z + band)]
      // Near-equal widths should pick the row closest to the middle.
      const centred = 1 - 0.5 * Math.abs((2 * i) / rows - 1)
      for (const [l0, r0] of runsAt(z)) {
        for (const [l1, r1] of above) {
          for (const [l2, r2] of below) {
            const left = Math.max(l0, l1, l2)
            const right = Math.min(r0, r1, r2)
            const score = (right - left) * centred
            if (score > bestScore) {
              bestScore = score
              best = { x: (left + right) / 2, z, span: right - left }
            }
          }
        }
      }
    }
    if (bestScore > 0) return { ...best, rise: riseAt(best.x, best.z) }
  }
  return { x: g.anchors[seats[0] * 2], z: g.anchors[seats[0] * 2 + 1], span: 0, rise: 0 }
}

export function buildMapGeometry(topology: MapTopology): MapGeometry {
  const { scale, translate } = topology.transform!
  const arcs = topology.arcs.map((arc) => {
    let x = 0
    let y = 0
    const out: number[] = []
    for (const [dx, dy] of arc) {
      x += dx
      y += dy
      out.push(...toWorld(x * scale[0] + translate[0], y * scale[1] + translate[1]))
    }
    return out
  })

  const geometries = topology.objects.c.geometries
  const polygonsOf = (g: (typeof geometries)[number]): number[][][] =>
    g.type === 'Polygon' ? [g.arcs] : g.arcs

  // An arc used twice by the same province is internal; anything else is a province edge.
  const owners = arcs.map(() => [] as number[])
  for (const g of geometries) {
    for (const ring of polygonsOf(g).flat()) {
      for (const a of ring) owners[a < 0 ? ~a : a].push(g.properties.p)
    }
  }
  const kinds = owners.map((o) => (o.length > 1 && o.every((p) => p === o[0]) ? 0 : 1))

  const readRing = (ids: number[], outer: boolean): Ring => {
    const points: number[] = []
    const ringKinds: number[] = []
    for (const id of ids) {
      const arc = arcs[id < 0 ? ~id : id]
      const n = arc.length / 2
      // The last point of each arc is the first point of the next one.
      for (let k = 0; k < n - 1; k++) {
        const at = (id < 0 ? n - 1 - k : k) * 2
        points.push(arc[at], arc[at + 1])
        ringKinds.push(kinds[id < 0 ? ~id : id])
      }
    }
    // Consistent winding lets the wall shader derive outward normals from a segment.
    if (signedArea(points) > 0 !== outer) {
      const reversed: number[] = []
      for (let i = points.length - 2; i >= 0; i -= 2) reversed.push(points[i], points[i + 1])
      const n = ringKinds.length
      return { points: reversed, kinds: ringKinds.map((_, i) => ringKinds[(2 * n - 2 - i) % n]) }
    }
    return { points, kinds: ringKinds }
  }

  const capPositions: number[] = []
  const capSeats: number[] = []
  const capIndex: number[] = []
  const segments: number[] = []
  const segmentInfo: number[] = []
  const outlines: number[][] = []
  const anchors = new Float32Array(geometries.length * 2)
  const bounds = geometries.map(emptyBounds)
  const segmentStart = new Uint32Array(geometries.length + 1)

  geometries.forEach((g, seat) => {
    anchors.set(toWorld(...g.properties.at), seat * 2)
    const box = bounds[seat]
    for (const polygon of polygonsOf(g)) {
      const rings = polygon.map((ids, i) => readRing(ids, i === 0)).filter((r) => r.kinds.length > 2)
      if (!rings.length) continue
      outlines.push(rings[0].points)

      const base = capPositions.length / 2
      const contours = rings.map(({ points, kinds: ringKinds }) => {
        const contour: Vector2[] = []
        const n = ringKinds.length
        for (let i = 0; i < n; i++) {
          const x = points[i * 2]
          const z = points[i * 2 + 1]
          const j = ((i + 1) % n) * 2
          contour.push(new Vector2(x, z))
          capPositions.push(x, z)
          capSeats.push(seat)
          segments.push(x, z, points[j], points[j + 1])
          segmentInfo.push(seat, ringKinds[i])
          box.minX = Math.min(box.minX, x)
          box.maxX = Math.max(box.maxX, x)
          box.minZ = Math.min(box.minZ, z)
          box.maxZ = Math.max(box.maxZ, z)
        }
        return contour
      })
      for (const face of ShapeUtils.triangulateShape(contours[0], contours.slice(1))) {
        capIndex.push(base + face[0], base + face[1], base + face[2])
      }
    }
    segmentStart[seat + 1] = segments.length / 4
  })

  return {
    count: geometries.length,
    capPositions: new Float32Array(capPositions),
    capSeats: new Uint16Array(capSeats),
    capIndex: new Uint32Array(capIndex),
    segments: new Float32Array(segments),
    segmentInfo: new Uint16Array(segmentInfo),
    segmentStart,
    anchors,
    bounds,
    outlines,
  }
}
