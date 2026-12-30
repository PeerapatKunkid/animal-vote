import type { Party, PartyId } from './types'

// Colours follow real Thai parties; names, candidates and votes stay fictional.
// Orange, green and red are nudged slightly from the originals (#ff640b, #50c871, #e30613)
// because any two parties can share a border and those were too close to tell apart.
// Checked for all pairs in normal, protan and deutan vision. Re-check before changing one.
const LIGHT: Record<PartyId, Party> = {
  cat: { id: 'cat', name: 'แมวเหมียว', color: '#ff7100' }, // People's Party
  whale: { id: 'whale', name: 'วาฬน้ำลึก', color: '#082680' }, // Bhumjaithai
  frog: { id: 'frog', name: 'กบบัวเขียว', color: '#4bc881' }, // Kla Tham
  lion: { id: 'lion', name: 'สิงโตทอง', color: '#febd00' }, // Economic Party
  rabbit: { id: 'rabbit', name: 'กระต่ายจันทร์', color: '#7d21e0' }, // Thai Sang Thai
  owl: { id: 'owl', name: 'นกฮูกราตรี', color: '#db0018' }, // Pheu Thai
  elephant: { id: 'elephant', name: 'ช้างน้อย', color: '#00a1f1' }, // Democrat
}

// Navy and deep purple vanish on dark surfaces, so those two get a lighter step there.
const DARK: Record<PartyId, Party> = {
  ...LIGHT,
  whale: { ...LIGHT.whale, color: '#1e5ab7' },
  rabbit: { ...LIGHT.rabbit, color: '#963cff' },
}

export const partiesFor = (dark: boolean) => (dark ? DARK : LIGHT)
