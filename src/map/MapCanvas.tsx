import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Election, MapTopology, Seat } from '../data/types'
import { PartyIcon } from '../ui/PartyIcon'
import { percent } from '../ui/format'
import {
  buildMapGeometry,
  labelPoint,
  mergeBounds,
  type LabelPoint,
  type MapGeometry,
} from './geometry'
import { MapScene } from './MapScene'
import { computeSeatState, type ColorBy, type MapView } from './view'

interface Props {
  topology: MapTopology
  election: Election
  view: Omit<MapView, 'hover'>
  onPick(seat: number | null): void
  onColorBy(mode: ColorBy): void
  onTheme(): void
}

interface LabelSpec {
  key: string
  seat: number
  x: number
  z: number
  span: number | null
  rise: number | null
  party: number
  text: string
  /** Seat labels are pills; province labels are an icon with the name below. */
  pill: boolean
  priority: number
}

export default function MapCanvas({ topology, election, view, onPick, onColorBy, onTheme }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const labelLayer = useRef<HTMLDivElement>(null)
  const tooltip = useRef<HTMLDivElement>(null)
  const scene = useRef<MapScene | null>(null)
  const pick = useRef(onPick)
  const [hover, setHover] = useState<number | null>(null)
  const [sceneError, setSceneError] = useState<Error | null>(null)
  if (sceneError) throw sceneError

  const geometry = useMemo(() => buildMapGeometry(topology), [topology])
  const sites = useMemo(() => provinceSites(topology, geometry), [topology, geometry])
  // From the map, not the election: a live count must not re-aim the camera on every update.
  const provinceSeats = view.province === null ? null : sites.get(view.province)!.seats

  useEffect(() => {
    pick.current = onPick
  }, [onPick])

  const moveTooltip = useCallback((x: number, y: number) => {
    const el = tooltip.current
    const box = container.current
    if (!el || !box) return
    const left = Math.min(Math.max(x - el.offsetWidth / 2, 8), box.clientWidth - el.offsetWidth - 8)
    const above = y - el.offsetHeight - 18
    el.style.transform = `translate(${left}px, ${above < 8 ? y + 22 : above}px)`
  }, [])

  useLayoutEffect(() => {
    try {
      const instance = new MapScene(container.current!, geometry, {
        onPick: (seat) => pick.current(seat),
        onHover: (seat, x, y) => {
          setHover(seat)
          if (seat !== null) moveTooltip(x, y)
          container.current!.style.cursor = seat === null ? '' : 'pointer'
        },
      })
      scene.current = instance
      return () => {
        instance.dispose()
        scene.current = null
      }
    } catch (error) {
      // No WebGL 2: hand over to the error boundary, the lists still work.
      setSceneError(error as Error)
    }
  }, [geometry, moveTooltip])

  useLayoutEffect(() => {
    scene.current?.setTheme(view.dark)
  }, [geometry, view.dark])

  useLayoutEffect(() => {
    const box = provinceSeats && mergeBounds(provinceSeats.map((i) => geometry.bounds[i]))
    const reach = box ? Math.max(box.maxX - box.minX, box.maxZ - box.minZ) : 0
    scene.current?.setState(computeSeatState(election, { ...view, hover }, reach))
  }, [election, geometry, view, hover, provinceSeats])

  useLayoutEffect(() => {
    scene.current?.focusOn(provinceSeats)
  }, [geometry, provinceSeats])

  const labels = useMemo(() => labelsFor(election, geometry, sites, view), [election, geometry, sites, view])
  // Positions only depend on which labels exist, so new vote counts skip the layout work.
  const labelKey = labels.map((l) => `${l.key}:${l.priority}`).join()
  useLayoutEffect(() => {
    const elements = labelLayer.current!.children
    scene.current?.setLabels(
      labels.map((l, i) => ({
        element: elements[i] as HTMLElement,
        seat: l.seat,
        x: l.x,
        z: l.z,
        span: l.span,
        rise: l.rise,
        priority: l.priority,
      })),
    )
  }, [geometry, labelKey])

  const hovered = hover === null ? null : election.seats[hover]
  const inProvince = view.province !== null

  return (
    <div className="map" ref={container}>
      <div className="map-labels" ref={labelLayer} aria-hidden="true">
        {labels.map((l) => (
          <span key={l.key} className={l.pill ? 'map-label pill' : 'map-label'}>
            <PartyIcon party={election.parties[l.party]} size={18} />
            <span>{l.text}</span>
          </span>
        ))}
      </div>

      <div className="tooltip" ref={tooltip} hidden={!hovered} aria-hidden="true">
        {hovered && <TooltipBody election={election} seat={hovered} detail={hovered.province === view.province} />}
      </div>

      <div className="map-controls">
        {!inProvince && (
          <div className="segmented" role="group" aria-label="ระบายสีแผนที่ตาม">
            {(['province', 'seat'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={view.colorBy === mode}
                onClick={() => onColorBy(mode)}
              >
                {mode === 'province' ? 'รายจังหวัด' : 'รายเขต'}
              </button>
            ))}
          </div>
        )}
        <div className="zoom" role="group" aria-label="มุมมองแผนที่">
          <button type="button" aria-label="ซูมเข้า" onClick={() => scene.current?.zoom(0.7)}>
            <Glyph d="M5 12h14M12 5v14" />
          </button>
          <button type="button" aria-label="ซูมออก" onClick={() => scene.current?.zoom(1.4)}>
            <Glyph d="M5 12h14" />
          </button>
          <button
            type="button"
            className="always"
            aria-label="จัดแผนที่ให้พอดี"
            onClick={() => scene.current?.focusOn(provinceSeats)}
          >
            <Glyph d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
          </button>
          <button
            type="button"
            className="always"
            aria-label={view.dark ? 'ใช้ธีมสว่าง' : 'ใช้ธีมมืด'}
            onClick={onTheme}
          >
            <Glyph
              d={
                view.dark
                  ? 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5'
                  : 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z'
              }
            />
          </button>
        </div>
      </div>

      {inProvince && <p className="map-note">เขตยิ่งสูง ยิ่งชนะขาด</p>}
    </div>
  )
}

function TooltipBody({ election, seat, detail }: { election: Election; seat: Seat; detail: boolean }) {
  const province = election.byCode.get(seat.province)!
  const leader = detail ? seat.winner : province.leader
  const title = detail ? `เขต ${seat.no}` : province.th
  if (leader === null) {
    return (
      <span>
        <strong>{title}</strong>
        <span>รอผลคะแนน</span>
      </span>
    )
  }
  return (
    <>
      <PartyIcon party={election.parties[leader]} size={28} />
      <span>
        <strong>{title}</strong>
        <span>
          {election.parties[leader].name}{' '}
          {detail
            ? percent(seat.candidates[0].votes / seat.total)
            : `${province.wins[leader]} จาก ${province.seats.length} ที่นั่ง`}
        </span>
      </span>
    </>
  )
}

function Glyph({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

interface ProvinceSite extends LabelPoint {
  /** Seat indexes, in the order of the map file. */
  seats: number[]
  area: number
}

/** Everything about a province that comes from the map alone. */
function provinceSites(topology: MapTopology, geometry: MapGeometry): Map<number, ProvinceSite> {
  const groups = new Map<number, number[]>()
  topology.objects.c.geometries.forEach((g, i) => {
    const own = groups.get(g.properties.p)
    if (own) own.push(i)
    else groups.set(g.properties.p, [i])
  })
  return new Map(
    [...groups].map(([code, seats]) => {
      const box = mergeBounds(seats.map((i) => geometry.bounds[i]))
      const area = (box.maxX - box.minX) * (box.maxZ - box.minZ)
      return [code, { ...labelPoint(geometry, seats), seats, area }]
    }),
  )
}

function labelsFor(
  election: Election,
  geometry: MapGeometry,
  sites: Map<number, ProvinceSite>,
  view: Omit<MapView, 'hover'>,
): LabelSpec[] {
  if (view.province !== null) {
    return election.byCode.get(view.province)!.seats.flatMap((s) =>
      s.winner === null
        ? []
        : {
            key: `s${s.index}`,
            seat: s.index,
            x: geometry.anchors[s.index * 2],
            z: geometry.anchors[s.index * 2 + 1],
            span: null,
            rise: null,
            party: s.winner,
            text: String(s.no),
            pill: true,
            priority: s.no === view.seat ? 1000 : -s.no,
          },
    )
  }
  // By-constituency colouring already shows the detail; icons would claim one winner.
  if (view.colorBy === 'seat' || view.parties.length > 0) return []
  return election.provinces.flatMap((p) => {
    if (p.leader === null || (view.region !== null && p.region !== view.region)) return []
    const { x, z, span, rise, seats, area } = sites.get(p.code)!
    return {
      key: `p${p.code}`,
      seat: seats[0],
      x,
      z,
      span,
      rise,
      party: p.leader,
      text: p.th,
      pill: false,
      priority: area,
    }
  })
}
