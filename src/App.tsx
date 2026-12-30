import { Component, lazy, Suspense, use, useCallback, useMemo, useState, type ReactNode } from 'react'
import { buildElection } from './data/election'
import { payloadAt } from './data/live'
import type { AppData } from './data/load'
import type { RegionId } from './data/types'
import type { ColorBy, MapView } from './map/view'
import { useRoute } from './route'
import { LiveBar } from './ui/LiveBar'
import { NationalPanel, type Tab } from './ui/NationalPanel'
import { ProvincePanel } from './ui/ProvincePanel'
import { RegionGrid } from './ui/RegionGrid'
import { Sheet } from './ui/Sheet'
import { useLiveCount } from './useLiveCount'
import { useTheme } from './useTheme'

// Requested up front, so the 3D code downloads alongside the data instead of after it.
const mapModule = import('./map/MapCanvas')
const MapCanvas = lazy(() => mapModule)

export function App({ data }: { data: Promise<AppData> }) {
  return (
    <Boundary fallback={<LoadError />}>
      <Suspense fallback={<p className="status">กำลังโหลดผลเลือกตั้ง</p>}>
        <Results data={data} />
      </Suspense>
    </Boundary>
  )
}

function Results({ data }: { data: Promise<AppData> }) {
  const { topology, payload } = use(data)
  const [dark, toggleTheme] = useTheme()
  const live = useLiveCount()
  const moment = live.state?.t ?? 1
  const election = useMemo(
    () => buildElection(topology, payloadAt(payload, moment), dark),
    [topology, payload, moment, dark],
  )
  const [route, go] = useRoute()
  const [colorBy, setColorBy] = useState<ColorBy>('province')
  const [party, setParty] = useState<number | null>(null)
  // Kept here so the panel looks the same after a visit to a province.
  const [tab, setTab] = useState<Tab>('parties')
  const [coalition, setCoalition] = useState<number[]>([])
  const [region, setRegion] = useState<RegionId | null>(null)

  // Ignore links to provinces or constituencies that do not exist.
  const province = route.province === null ? undefined : election.byCode.get(route.province)
  const seat = province?.seats.find((s) => s.no === route.seat)
  const provinceCode = province?.code ?? null
  const seatNo = seat?.no ?? null

  const view = useMemo<Omit<MapView, 'hover'>>(
    () => ({
      province: provinceCode,
      seat: seatNo,
      colorBy,
      parties: tab === 'coalition' ? coalition : party === null ? [] : [party],
      region,
      dark,
    }),
    [provinceCode, seatNo, colorBy, tab, coalition, party, region, dark],
  )

  const pick = useCallback(
    (index: number | null) => {
      if (index === null) return
      const hit = election.seats[index]
      if (hit.province !== provinceCode) go({ province: hit.province, seat: null })
      else go({ province: provinceCode, seat: hit.no === seatNo ? null : hit.no })
    },
    [election, provinceCode, seatNo, go],
  )

  return (
    <div className="app">
      <header className="masthead">
        <h1>สภาสัตว์</h1>
        <p>ผลเลือกตั้งจำลอง</p>
      </header>

      <main className="stage">
        <Boundary
          fallback={
            <p className="status">อุปกรณ์นี้แสดงแผนที่ 3 มิติไม่ได้ ดูผลทั้งหมดได้จากรายการพรรคและจังหวัด</p>
          }
        >
          <Suspense fallback={<p className="status">กำลังโหลดแผนที่</p>}>
            <MapCanvas
              topology={topology}
              election={election}
              view={view}
              onPick={pick}
              onColorBy={setColorBy}
              onTheme={toggleTheme}
            />
          </Suspense>
        </Boundary>
        {/* Sits on the empty sea of large screens; NationalPanel shows it on the rest. */}
        {!province && (
          <div className="stage-regions">
            <RegionGrid election={election} region={region} onRegion={setRegion} />
          </div>
        )}
        <div className="stage-live">
          <LiveBar live={live} counted={election.counted} />
        </div>
      </main>

      <Sheet resetKey={provinceCode ?? 'national'}>
        {province ? (
          <ProvincePanel
            key={province.code}
            election={election}
            province={province}
            seatNo={seatNo}
            onSeat={(no) => go({ province: province.code, seat: no })}
            onBack={() => go({ province: null, seat: null })}
          />
        ) : (
          <NationalPanel
            election={election}
            tab={tab}
            onTab={setTab}
            party={party}
            onParty={setParty}
            coalition={coalition}
            onCoalition={setCoalition}
            region={region}
            onRegion={setRegion}
            onProvince={(code) => go({ province: code, seat: null })}
            onSeat={(seat) => go({ province: seat.province, seat: seat.no })}
          />
        )}
      </Sheet>
    </div>
  )
}

function LoadError() {
  return (
    <div className="status">
      <p>โหลดผลเลือกตั้งไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง</p>
      <button type="button" className="button" onClick={() => location.reload()}>
        โหลดใหม่
      </button>
    </div>
  )
}

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
