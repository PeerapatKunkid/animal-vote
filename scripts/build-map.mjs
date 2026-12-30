// Builds src/data/map.topo.json from the 2026 constituency shapefile (MIT, KittapatR/Thai-ECT-election-map).
// The 74 MB source is cached in .cache/ect69 and never shipped to the browser.
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { gzipSync } from 'node:zlib'
import mapshaper from 'mapshaper'

const CACHE = '.cache/ect69'
const REPO =
  'https://raw.githubusercontent.com/KittapatR/Thai-ECT-election-map/main/ECT%20Constituencies/2569'
const OUT = 'src/data/map.topo.json'

const sources = {
  'c69.shp': `${REPO}/ShapeFile/2569_Election_Constituencies.shp`,
  'c69.dbf': `${REPO}/ShapeFile/2569_Election_Constituencies.dbf`,
  'c69.shx': `${REPO}/ShapeFile/2569_Election_Constituencies.shx`,
  'c69.prj': `${REPO}/ShapeFile/2569_Election_Constituencies.prj`,
  'const.csv': `${REPO}/const_dataset.csv`,
}

mkdirSync(CACHE, { recursive: true })
await Promise.all(
  Object.entries(sources).map(async ([name, url]) => {
    const file = `${CACHE}/${name}`
    if (existsSync(file)) return
    const res = await fetch(url)
    if (!res.ok) throw new Error(`${res.status} ${url}`)
    await pipeline(Readable.fromWeb(res.body), createWriteStream(file))
  }),
)

const provinces = JSON.parse(readFileSync('scripts/provinces.json', 'utf8'))
const codeByName = new Map(provinces.map((p) => [p.th, p.code]))

// Human-readable list of districts for each constituency.
const FULL_NAMES = { ป้อมปราบศัต: 'ป้อมปราบศัตรูพ่าย' }
const areas = new Map()
for (const line of readFileSync(`${CACHE}/const.csv`, 'utf8').trim().split(/\r?\n/).slice(1)) {
  const [province, no, rawDistrict, , flag] = line.split(',').map((s) => s.trim())
  const key = `${codeByName.get(province)}-${Number(no)}`
  if (!areas.has(key)) areas.set(key, new Map())
  if (!rawDistrict) continue
  const district = FULL_NAMES[rawDistrict] ?? rawDistrict
  areas.get(key).set(district, areas.get(key).get(district) || flag !== '')
}
const areaText = (key) => {
  const list = areas.get(key)
  if (!list) throw new Error(`No area rows for ${key}`)
  if (list.size === 0) return 'ทั้งจังหวัด'
  return [...list].map(([d, partial]) => (partial ? `${d} (บางส่วน)` : d)).join(', ')
}

// Greater Bangkok has tiny constituencies, so it keeps finer borders than the rest.
const FINE = ['กรุงเทพมหานคร']
const MEDIUM = ['นนทบุรี', 'สมุทรปราการ', 'ปทุมธานี', 'สมุทรสาคร', 'ภูเก็ต']
const interval = `${JSON.stringify(FINE)}.includes(P_name) ? 160 : ${JSON.stringify(MEDIUM)}.includes(P_name) ? 400 : 1500`

await mapshaper.runCommands(
  [
    `-i ${CACHE}/c69.shp encoding=utf8 snap snap-interval=0.0005`,
    '-clean gap-fill-area=3km2 sliver-control=1',
    '-proj webmercator',
    `-simplify variable weighted keep-shapes interval='${interval}'`,
    '-clean',
    '-filter-islands min-area=4km2',
    '-rename-layers c',
    '-o .cache/map.json format=topojson quantization=20000',
  ].join(' '),
)
await mapshaper.runCommands('-i .cache/map.json -points inner -o .cache/anchors.json format=geojson')

const topo = JSON.parse(readFileSync('.cache/map.json', 'utf8'))
const anchors = new Map(
  JSON.parse(readFileSync('.cache/anchors.json', 'utf8')).features.map((f) => [
    `${f.properties.P_name}-${f.properties.CONS_no}`,
    f.geometry.coordinates.map(Math.round),
  ]),
)

const layer = topo.objects.c
layer.geometries = layer.geometries
  .map((g) => {
    const { P_name, CONS_no } = g.properties
    const p = codeByName.get(P_name)
    if (!p) throw new Error(`Unknown province ${P_name}`)
    const at = anchors.get(`${P_name}-${CONS_no}`)
    if (!at) throw new Error(`No anchor for ${P_name} ${CONS_no}`)
    return { ...g, properties: { p, n: CONS_no, at, area: areaText(`${p}-${CONS_no}`) } }
  })
  .sort((a, b) => a.properties.p - b.properties.p || a.properties.n - b.properties.n)

if (layer.geometries.length !== 400) throw new Error(`Expected 400, got ${layer.geometries.length}`)
topo.provinces = provinces
const json = JSON.stringify(topo)
writeFileSync(OUT, json)
console.log(`${OUT}: ${(json.length / 1024) | 0} KB, ${(gzipSync(json).length / 1024) | 0} KB gzip`)
