import mapUrl from './map.topo.json?url'
import type { MapTopology, ResultsPayload } from './types'

const RESULTS_URL = import.meta.env.VITE_RESULTS_URL ?? `${import.meta.env.BASE_URL}mock/results.json`

async function json<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return res.json() as Promise<T>
}

export interface AppData {
  topology: MapTopology
  payload: ResultsPayload
}

export async function loadData(): Promise<AppData> {
  const [topology, payload] = await Promise.all([
    json<MapTopology>(mapUrl),
    json<ResultsPayload>(RESULTS_URL),
  ])
  return { topology, payload }
}
