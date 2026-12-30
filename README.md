# Animal Vote

A 3D map of a made-up Thai general election, where every party is an animal. See which party leads each province, open a province to see who won each constituency, and find out who could form a government.

**Live site: https://peerapatkunkid.github.io/animal-vote/**

![The map of Thailand coloured by winning party, with the party standings on the left and a grid of regions at the bottom right](docs/screenshot.png)

> The parties, candidates and votes are fictional and randomly generated. Party colours are borrowed from real Thai parties, but this site has no connection to them and does not show real results. The page itself is in Thai.

## What you can do

- **Explore the map.** All 77 provinces and 400 constituencies, coloured by province or by constituency. Click a province to zoom in, then a constituency to see every candidate's votes.
- **Compare regions.** A grid shows the leading party in each of six regions. Click one to spotlight it on the map.
- **Find the closest races.** The 15 seats won by the fewest votes, nationwide or in one region.
- **Build a coalition.** Pick parties and see whether they pass 251 of the 500 seats.
- **Replay election night.** Votes arrive over about 40 seconds and leads change hands along the way.
- **Share a view.** Every province and constituency has its own link, such as `#/50/3`.

It works on phones, tablets and desktops, and has a light and a dark theme.

## Built with

- [React](https://react.dev) and [TypeScript](https://www.typescriptlang.org)
- [Three.js](https://threejs.org) with custom GLSL shaders for the map
- [Vite](https://vite.dev) for development and builds, [Vitest](https://vitest.dev) for tests
- [TopoJSON](https://github.com/topojson/topojson) for the borders, prepared with [mapshaper](https://github.com/mbloch/mapshaper)
- Plain CSS, and the [Anuphan](https://fonts.google.com/specimen/Anuphan) typeface
- GitHub Actions and GitHub Pages for hosting

There is no backend: the results are a static JSON file.

## How the map stays fast

- All 400 constituencies are drawn in three draw calls. Their colours and heights sit in one small texture, so hovering, selecting and animating never rebuild geometry.
- Frames are drawn only while something changes. An idle map does no work.
- Hovering and tapping read one pixel from an ID buffer instead of raycasting.
- The original 74 MB of border data is simplified to about 55 KB (gzipped).
- The 3D code loads separately. Without WebGL, the lists still work.

## Run it locally

Needs Node.js 22.12 or newer.

```bash
npm install
npm run dev       # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm run build` | Type-checks and builds the site into `dist/` |
| `npm run preview` | Serves `dist/` locally |
| `npm test` | Runs the tests for the data, map geometry and live count |
| `npm run data:mock` | Regenerates the fictional results. Set `SEED` for a different outcome |
| `npm run data:map` | Rebuilds the borders. Downloads the 74 MB source once |

## Where things are

| Path | Contents |
| --- | --- |
| `src/map/` | The 3D scene, shaders and map geometry |
| `src/data/` | Loading results, counting seats, the simulated live count |
| `src/ui/` | Panels, region grid and animal icons |
| `scripts/` | Generators for the borders and the fictional results |
| `public/mock/results.json` | The results the site shows |

To show other results, set `VITE_RESULTS_URL` to an endpoint that returns the same shape as `results.json` (`ResultsPayload` in `src/data/types.ts`), and update the preload link in `index.html`. During a count, send `counted` (0 to 1) for each constituency and the page switches to "leading" wording.

## Credits

Constituency borders come from [KittapatR/Thai-ECT-election-map](https://github.com/KittapatR/Thai-ECT-election-map) by Kittapat Ratanaphupha, under the MIT license (see `public/licenses.txt`). They are simplified and not suitable for legal reference.
