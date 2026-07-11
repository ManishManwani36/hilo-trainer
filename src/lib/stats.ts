// Typed localStorage stats. Single key, single source (SPEC §2 / §71).
// Raw counters only — screens derive accuracy / averages so nothing goes stale.

const KEY = 'truecount:stats:v1'

export interface CardValuesStats {
  attempts: number
  correct: number
  bestStreak: number
  totalResponseMs: number
}

export interface CountdownStats {
  runs: number
  correct: number
  bestTimeMs: number | null // fastest *correct* run
}

export interface TrueCountStats {
  attempts: number
  correct: number
  bestStreak: number
}

export interface PlayStats {
  hands: number
  countChecks: number
  countChecksCorrect: number
  strategyDecisions: number
  strategyCorrect: number
  peeks: number
  bankrollDelta: number // cumulative chips won/lost across all sessions
}

export interface Stats {
  cardValues: CardValuesStats
  countdown: CountdownStats
  trueCount: TrueCountStats
  play: PlayStats
}

export function defaultStats(): Stats {
  return {
    cardValues: { attempts: 0, correct: 0, bestStreak: 0, totalResponseMs: 0 },
    countdown: { runs: 0, correct: 0, bestTimeMs: null },
    trueCount: { attempts: 0, correct: 0, bestStreak: 0 },
    play: {
      hands: 0,
      countChecks: 0,
      countChecksCorrect: 0,
      strategyDecisions: 0,
      strategyCorrect: 0,
      peeks: 0,
      bankrollDelta: 0,
    },
  }
}

export function loadStats(): Stats {
  if (typeof localStorage === 'undefined') return defaultStats()
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultStats()
    const parsed = JSON.parse(raw) as Partial<Stats>
    // Merge over defaults so an older/partial payload never throws in the UI.
    const base = defaultStats()
    return {
      cardValues: { ...base.cardValues, ...parsed.cardValues },
      countdown: { ...base.countdown, ...parsed.countdown },
      trueCount: { ...base.trueCount, ...parsed.trueCount },
      play: { ...base.play, ...parsed.play },
    }
  } catch {
    return defaultStats()
  }
}

export function saveStats(stats: Stats): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(KEY, JSON.stringify(stats))
  } catch {
    // storage full / disabled — training still works, just isn't persisted.
  }
}

/** Read → mutate → persist → return the new snapshot. */
export function updateStats(mutate: (s: Stats) => void): Stats {
  const next = loadStats()
  mutate(next)
  saveStats(next)
  return next
}

export function resetStats(): Stats {
  const fresh = defaultStats()
  saveStats(fresh)
  return fresh
}

// ---- derived helpers (pure) ----

export function pct(correct: number, attempts: number): number {
  return attempts === 0 ? 0 : Math.round((correct / attempts) * 100)
}

export function avgMs(totalMs: number, attempts: number): number {
  return attempts === 0 ? 0 : Math.round(totalMs / attempts)
}
