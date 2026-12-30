import type { Election, RegionId } from '../data/types'

export type ColorBy = 'province' | 'seat'

export interface MapView {
  province: number | null
  /** Constituency number inside `province`. */
  seat: number | null
  colorBy: ColorBy
  /** Party indexes to spotlight; empty shows every party. */
  parties: number[]
  /** Region to spotlight, or null. */
  region: RegionId | null
  dark: boolean
  /** Seat index under the pointer, or null. */
  hover: number | null
}

/** Floats per seat: r, g, b, height, inner border opacity, emphasis, 0, 0. */
export const STRIDE = 8

const WHITE: Rgb = [1, 1, 1]
/** `muted`: seats out of focus or not counted yet. `fade`: what unselected seats recede into. */
const TONES = {
  light: { muted: hexToRgb('#d3dbde'), fade: WHITE },
  dark: { muted: hexToRgb('#2c383d'), fade: hexToRgb('#0f1618') },
}
/** One level for the whole country: stepped provinces hid each other and doubled every border. */
const BASE_HEIGHT = 1.6
const HOVER_LIFT = 0.9
const MUTED_HEIGHT = 0.25

type Rgb = [number, number, number]

export function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]

/**
 * What every seat should look like for a given view.
 * `reach` is the on-map size of the selected province, so relief suits small and large ones.
 */
export function computeSeatState(election: Election, view: MapView, reach: number): Float32Array {
  const colors = election.parties.map((p) => hexToRgb(p.color))
  const { muted, fade } = view.dark ? TONES.dark : TONES.light
  const out = new Float32Array(election.seats.length * STRIDE)
  const hovered = view.hover === null ? null : election.seats[view.hover]

  for (const seat of election.seats) {
    const province = election.byCode.get(seat.province)!
    const selected = view.province === seat.province
    const focused = view.province !== null
    const bySeat = selected || (!focused && (view.colorBy === 'seat' || view.parties.length > 0))
    const party = bySeat ? seat.winner : province.leader

    let color = party === null ? muted : colors[party]
    let height = BASE_HEIGHT
    let inner = bySeat ? 0.45 : 0
    let emphasis = 0

    if (focused && !selected) {
      color = muted
      height = MUTED_HEIGHT
    } else if (selected) {
      height = MUTED_HEIGHT + reach * (0.02 + 0.14 * seat.margin)
      inner = 1
      if (view.seat === seat.no) {
        height += reach * 0.03
        emphasis = 1
      } else if (view.seat !== null) {
        color = mix(color, fade, 0.4)
      }
    } else if (
      (view.parties.length > 0 && !(seat.winner !== null && view.parties.includes(seat.winner))) ||
      (view.region !== null && province.region !== view.region)
    ) {
      color = muted
    }

    if (hovered) {
      const hit = selected ? hovered.index === seat.index : hovered.province === seat.province
      if (hit) color = mix(color, WHITE, 0.22)
      if (hit && !focused) height += HOVER_LIFT
    }

    out.set([...color, height, inner, emphasis, 0, 0], seat.index * STRIDE)
  }
  return out
}
