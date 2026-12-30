// Generates public/mock/results.json: deterministic, entirely fictional results.
// Party strength is a handful of random "home bases" blurred over the map, so
// neighbouring constituencies lean alike without copying any real election.
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const PARTIES = ['cat', 'whale', 'frog', 'lion', 'rabbit', 'owl', 'elephant']
const POPULARITY = [1.12, 1.08, 1.0, 0.98, 0.95, 0.9, 0.86]
const BASES_PER_PARTY = 5
const LIST_SEATS = 100
// Some parties are liked nationwide but rarely win a constituency, and the reverse.
const LIST_APPEAL = [1.05, 0.7, 0.62, 1.35, 1.1, 1.15, 1.4]

const SURNAMES = {
  cat: ['อุ้งเท้านุ่ม', 'หนวดยาว', 'นอนกลางวัน', 'ปีนตู้เย็น', 'ทาสเยอะ'],
  whale: ['พ่นน้ำ', 'ดำลึก', 'หางใหญ่', 'คลื่นสงบ', 'ร้องเพลงไกล'],
  frog: ['กระโดดสูง', 'บัวบาน', 'ฝนพรำ', 'ลิ้นไว', 'ริมบึง'],
  lion: ['แผงคอทอง', 'คำรามเบา', 'ทุ่งกว้าง', 'ตื่นสาย', 'เงาไม้'],
  rabbit: ['หูตั้ง', 'แครอทหวาน', 'ขนปุย', 'โพรงอุ่น', 'วิ่งไว'],
  owl: ['ตาโต', 'นอนดึก', 'ปีกเงียบ', 'กิ่งสูง', 'หันรอบทิศ'],
  elephant: ['งวงยาว', 'ความจำดี', 'กล้วยหอม', 'หูพัดลม', 'เดินช้า'],
}
const FIRST_NAMES = (
  'โมจิ ถั่วแดง ข้าวปั้น ชาเย็น บัวลอย ขนุน มะลิ ลูกชุบ ทองม้วน เฉาก๊วย ปุยฝ้าย ไข่มุก ' +
  'มะยม กะทิ ข้าวตัง สาคู ขนมครก ลำไย มันม่วง น้ำตาล ใบเตย งาดำ โกโก้ คุกกี้ เต้าหู้ ' +
  'ลูกตาล มะพร้าว แตงไทย ฟักทอง ข้าวโพด เผือก วุ้นกะทิ'
).split(' ')

const SEED = Number(process.env.SEED ?? 48)
const generator = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const rnd = generator(SEED)
// The second ballot draws from its own sequence, so it can change without touching the first.
const listRnd = generator(SEED + 1000)
const pick = (list) => list[Math.floor(rnd() * list.length)]

// A frozen copy of the seat positions: redrawing the map must not change who won.
const seats = JSON.parse(readFileSync('scripts/mock-seats.json', 'utf8'))

// Bases sit on real anchors, which keeps them on land and denser where seats are.
const bases = PARTIES.map(() =>
  Array.from({ length: BASES_PER_PARTY }, () => ({
    at: pick(seats).at,
    reach: 45_000 + rnd() * 110_000,
    pull: 0.7 + rnd() * 0.8,
  })),
)

const results = {}
for (const { p, n, at } of seats) {
  const strength = PARTIES.map((_, i) => {
    let s = 0.32
    for (const b of bases[i]) {
      const d = Math.hypot(at[0] - b.at[0], at[1] - b.at[1]) / b.reach
      s += b.pull * Math.exp(-d * d)
    }
    return (s * POPULARITY[i] * (0.62 + rnd() * 0.76)) ** 1.5
  })
  const total = strength.reduce((a, b) => a + b)
  const eligible = 118_000 + Math.floor(rnd() * 34_000)
  const valid = Math.round(eligible * (0.66 + rnd() * 0.16))
  const votes = strength.map((s) => Math.round((valid * s) / total))
  const listStrength = votes.map((v, i) => v ** 0.8 * LIST_APPEAL[i] * (0.85 + listRnd() * 0.3))
  const listTotal = listStrength.reduce((a, b) => a + b)
  const listValid = Math.round(valid * (0.97 + listRnd() * 0.03))
  results[`${p}-${n}`] = {
    eligible,
    votes,
    list: listStrength.map((s) => Math.round((listValid * s) / listTotal)),
    names: PARTIES.map((id) => `${pick(FIRST_NAMES)} ${pick(SURNAMES[id])}`),
  }
}

const json = JSON.stringify({ mock: true, listSeats: LIST_SEATS, parties: PARTIES, results })
writeFileSync('public/mock/results.json', json)
const wins = PARTIES.map(() => 0)
for (const r of Object.values(results)) wins[r.votes.indexOf(Math.max(...r.votes))]++
console.log(Object.fromEntries(PARTIES.map((p, i) => [p, wins[i]])))
console.log(`${(json.length / 1024) | 0} KB, ${(gzipSync(json).length / 1024) | 0} KB gzip`)
