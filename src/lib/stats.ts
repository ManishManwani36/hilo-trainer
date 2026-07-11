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

// ---- per-field validation (SPEC A6: schema-shape check on every read) ----
// A blind spread over defaults lets a wrong-typed field (e.g. a stringified
// number from external corruption) survive into arithmetic like `+= 1`. Every
// numeric field is checked with Number.isFinite and falls back individually,
// mirroring the per-field guards in settings.ts / campaign.ts.

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function numOrNull(value: unknown, fallback: number | null): number | null {
  if (value === null) return null
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function mergeCardValues(base: CardValuesStats, raw: unknown): CardValuesStats {
  if (raw === null || typeof raw !== 'object') return base
  const p = raw as Partial<Record<keyof CardValuesStats, unknown>>
  return {
    attempts: num(p.attempts, base.attempts),
    correct: num(p.correct, base.correct),
    bestStreak: num(p.bestStreak, base.bestStreak),
    totalResponseMs: num(p.totalResponseMs, base.totalResponseMs),
  }
}

function mergeCountdown(base: CountdownStats, raw: unknown): CountdownStats {
  if (raw === null || typeof raw !== 'object') return base
  const p = raw as Partial<Record<keyof CountdownStats, unknown>>
  return {
    runs: num(p.runs, base.runs),
    correct: num(p.correct, base.correct),
    bestTimeMs: numOrNull(p.bestTimeMs, base.bestTimeMs),
  }
}

function mergeTrueCount(base: TrueCountStats, raw: unknown): TrueCountStats {
  if (raw === null || typeof raw !== 'object') return base
  const p = raw as Partial<Record<keyof TrueCountStats, unknown>>
  return {
    attempts: num(p.attempts, base.attempts),
    correct: num(p.correct, base.correct),
    bestStreak: num(p.bestStreak, base.bestStreak),
  }
}

function mergePlay(base: PlayStats, raw: unknown): PlayStats {
  if (raw === null || typeof raw !== 'object') return base
  const p = raw as Partial<Record<keyof PlayStats, unknown>>
  return {
    hands: num(p.hands, base.hands),
    countChecks: num(p.countChecks, base.countChecks),
    countChecksCorrect: num(p.countChecksCorrect, base.countChecksCorrect),
    strategyDecisions: num(p.strategyDecisions, base.strategyDecisions),
    strategyCorrect: num(p.strategyCorrect, base.strategyCorrect),
    peeks: num(p.peeks, base.peeks),
    bankrollDelta: num(p.bankrollDelta, base.bankrollDelta),
  }
}

export function loadStats(): Stats {
  if (typeof localStorage === 'undefined') return defaultStats()
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultStats()
    const parsed = JSON.parse(raw) as Partial<Record<keyof Stats, unknown>>
    // Merge over defaults, field by field, so a corrupt/wrong-typed value
    // never survives into a counter (SPEC A6 schema-shape check).
    const base = defaultStats()
    return {
      cardValues: mergeCardValues(base.cardValues, parsed.cardValues),
      countdown: mergeCountdown(base.countdown, parsed.countdown),
      trueCount: mergeTrueCount(base.trueCount, parsed.trueCount),
      play: mergePlay(base.play, parsed.play),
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
