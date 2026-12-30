import type { RegionId } from './types'

/** Display order: roughly north to south, so the grid mirrors the map. */
export const REGIONS: { id: RegionId; name: string }[] = [
  { id: 'North', name: 'ภาคเหนือ' },
  { id: 'Northeast', name: 'ภาคอีสาน' },
  { id: 'West', name: 'ภาคตะวันตก' },
  { id: 'Central', name: 'ภาคกลาง' },
  { id: 'East', name: 'ภาคตะวันออก' },
  { id: 'South', name: 'ภาคใต้' },
]

export const regionName = (id: RegionId) => REGIONS.find((r) => r.id === id)!.name
