import type { ResultsPayload } from './types'

/** Ballots arrive in this many batches per constituency, like polling stations reporting in. */
const BATCHES = 40

/** Stable pseudo-random number in 0..1 for a string. */
function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  h = Math.imul(h ^ (h >>> 13), 3266489909)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/**
 * The results as they would look at moment `t` (0..1) of a simulated count.
 * Places start and finish at different times, and early ballots favour some parties,
 * so leads change hands. Votes only ever grow, and t = 1 is exactly the final result.
 */
export function payloadAt(final: ResultsPayload, t: number): ResultsPayload {
  if (t >= 1) return final
  const results = Object.entries(final.results).map(([key, result]) => {
    const start = hash(`${key}s`) * 0.35
    const end = 0.6 + hash(`${key}e`) * 0.4
    const progress = Math.min(1, Math.max(0, (t - start) / (end - start)))
    const counted = Math.floor(progress * BATCHES) / BATCHES
    const partial = (votes: number[], ballot: string) =>
      votes.map((v, i) => Math.round(v * counted ** (0.75 + 0.6 * hash(key + ballot + i))))
    return [
      key,
      { ...result, counted, votes: partial(result.votes, 'c'), list: partial(result.list, 'l') },
    ] as const
  })
  return { ...final, results: Object.fromEntries(results) }
}
