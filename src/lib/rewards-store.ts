// Persistence + state shape for the reward engine (SPEC B2, A6 storage rules).
// Extracted from rewards.ts: contract types, defaults, the corrupt-safe merge
// loader, and the silent-no-op writer. No game imports, no engine logic.

// ---- Contract types (SPEC B2) ----------------------------------------------

export interface RewardsState {
  xp: number
  streak: { current: number; best: number; freezes: number; lastTick: string | null } // 'YYYY-MM-DD' local
  dailyHistory: DailyEntry[] // rolling 30, newest last
  pbs: { countdownBestSeconds: number | null; cardValueBestAvgMs: number | null }
  seenRanks: string[]
  /** Last date ('YYYY-MM-DD' local) the daily-complete bonus was paid — gates the +20/T2 to once per day (B1.4). */
  lastDailyComplete: string | null
}

export interface DailyEntry {
  date: string
  attempts: number
  correct: number
  xp: number
  byCategory: Record<
    'cardValues' | 'trueCount' | 'countChecks' | 'strategy',
    { attempts: number; correct: number }
  >
  bestMoment: string | null
}

const KEY = 'truecount:rewards:v1'
export const HISTORY_MAX = 30

export const CATEGORIES = ['cardValues', 'trueCount', 'countChecks', 'strategy'] as const
export type Category = (typeof CATEGORIES)[number]

// ---- Defaults + persistence (SPEC A6) --------------------------------------

export function emptyByCategory(): DailyEntry['byCategory'] {
  return {
    cardValues: { attempts: 0, correct: 0 },
    trueCount: { attempts: 0, correct: 0 },
    countChecks: { attempts: 0, correct: 0 },
    strategy: { attempts: 0, correct: 0 },
  }
}

export function defaultState(): RewardsState {
  return {
    xp: 0,
    streak: { current: 0, best: 0, freezes: 0, lastTick: null },
    dailyHistory: [],
    pbs: { countdownBestSeconds: null, cardValueBestAvgMs: null },
    seenRanks: [],
    lastDailyComplete: null,
  }
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Shape-check one stored daily entry; malformed → null (dropped on load). */
function sanitizeEntry(raw: unknown): DailyEntry | null {
  if (raw === null || typeof raw !== 'object') return null
  const p = raw as Record<string, unknown>
  if (typeof p.date !== 'string') return null
  const byCategory = emptyByCategory()
  if (p.byCategory !== null && typeof p.byCategory === 'object') {
    const rawBy = p.byCategory as Record<string, unknown>
    for (const c of CATEGORIES) {
      const rc = rawBy[c]
      if (rc !== null && typeof rc === 'object') {
        const cell = rc as Record<string, unknown>
        byCategory[c] = { attempts: num(cell.attempts) ?? 0, correct: num(cell.correct) ?? 0 }
      }
    }
  }
  return {
    date: p.date,
    attempts: num(p.attempts) ?? 0,
    correct: num(p.correct) ?? 0,
    xp: num(p.xp) ?? 0,
    byCategory,
    bestMoment: typeof p.bestMoment === 'string' ? p.bestMoment : null,
  }
}

/** Merge a raw (possibly corrupt/partial) payload over defaults, field by field. */
function mergeOverDefaults(raw: unknown): RewardsState {
  const base = defaultState()
  if (raw === null || typeof raw !== 'object') return base
  const p = raw as Record<string, unknown>

  base.xp = num(p.xp) ?? base.xp
  if (p.streak !== null && typeof p.streak === 'object') {
    const s = p.streak as Record<string, unknown>
    base.streak.current = num(s.current) ?? base.streak.current
    base.streak.best = num(s.best) ?? base.streak.best
    base.streak.freezes = num(s.freezes) ?? base.streak.freezes
    if (typeof s.lastTick === 'string') base.streak.lastTick = s.lastTick
  }
  if (Array.isArray(p.dailyHistory)) {
    base.dailyHistory = p.dailyHistory
      .map(sanitizeEntry)
      .filter((e): e is DailyEntry => e !== null)
      .slice(-HISTORY_MAX)
  }
  if (p.pbs !== null && typeof p.pbs === 'object') {
    const pb = p.pbs as Record<string, unknown>
    base.pbs.countdownBestSeconds = num(pb.countdownBestSeconds)
    base.pbs.cardValueBestAvgMs = num(pb.cardValueBestAvgMs)
  }
  if (Array.isArray(p.seenRanks)) {
    base.seenRanks = p.seenRanks.filter((r): r is string => typeof r === 'string')
  }
  if (typeof p.lastDailyComplete === 'string') base.lastDailyComplete = p.lastDailyComplete
  return base
}

export function readState(): RewardsState {
  if (typeof localStorage === 'undefined') return defaultState()
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultState()
    return mergeOverDefaults(JSON.parse(raw))
  } catch {
    return defaultState()
  }
}

export function persistState(state: RewardsState): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // storage full / disabled — state just isn't persisted this session.
  }
}
