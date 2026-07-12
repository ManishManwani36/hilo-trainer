// Campaign — the progressive-challenge ladder (SPEC Addendum A5).
// Pure TS: level table, localStorage progress, and per-level evaluators that
// are state machines over the TrainingEvent stream. No React, no DOM.
//
// Type-only imports below: the events/settings modules are built by sibling
// v2 agents and may not exist yet. `import type` is erased at runtime, so this
// module (and its tests) never actually depend on their runtime.

import type { TrainingEvent } from './events.ts'
import type { DeckCount } from './settings.ts'

// ---- Level table ----------------------------------------------------------

export interface Level {
  id: string
  n: number
  title: string
  brief: string
  mode: 'card-values' | 'countdown' | 'true-count' | 'play'
  config?: { decks?: DeckCount; speed?: 'tap' | 'slow' | 'medium' | 'fast' }
  goal: string // human-readable goal line shown in the HUD
}

export const LEVELS: Level[] = [
  {
    id: 'values-20',
    n: 1,
    title: 'Card Values',
    brief: 'Warm up your eyes. Tag 20 cards +1 / 0 / −1 and keep nine in ten right.',
    mode: 'card-values',
    goal: '20 answers at ≥ 90%',
  },
  {
    id: 'values-speed',
    n: 2,
    title: 'Speed Values',
    brief: 'Now with a clock. 30 cards, still 90%, but under a second and a half each.',
    mode: 'card-values',
    goal: '30 answers · ≥ 90% · ≤ 1.5s avg',
  },
  {
    id: 'countdown-tap',
    n: 3,
    title: 'Deck Countdown',
    brief: 'One deck, one hidden card. Tap through all 51 and name the running count.',
    mode: 'countdown',
    config: { speed: 'tap' },
    goal: 'Finish with the correct count',
  },
  {
    id: 'countdown-90',
    n: 4,
    title: 'Beat the Clock',
    brief: 'Same deck, now racing. Land the correct count inside ninety seconds.',
    mode: 'countdown',
    goal: 'Correct count in ≤ 90s',
  },
  {
    id: 'tc-10',
    n: 5,
    title: 'True Count Streak',
    brief: 'Divide and truncate. Ten true counts in a row — one miss and the streak dies.',
    mode: 'true-count',
    goal: '10 true counts in a row',
  },
  {
    id: 'play-1-deck',
    n: 6,
    title: 'First Table',
    brief: 'Real hands, single deck. Nail three count checks with no peeking.',
    mode: 'play',
    config: { decks: 1 },
    goal: '3 count checks · no peeks',
  },
  {
    id: 'play-strategy',
    n: 7,
    title: 'By the Book',
    brief: 'Two decks, ten hands. Every decision straight out of the basic-strategy chart.',
    mode: 'play',
    config: { decks: 2 },
    goal: '10 hands · 100% by the book',
  },
  {
    id: 'countdown-60',
    n: 8,
    title: 'Faster Countdown',
    brief: 'The deck again — sixty seconds this time.',
    mode: 'countdown',
    goal: 'Correct count in ≤ 60s',
  },
  {
    id: 'play-6-deck',
    n: 9,
    title: 'Vegas Shoe',
    brief: 'Six decks. Five count checks, blind — no training wheels.',
    mode: 'play',
    config: { decks: 6 },
    goal: '5 count checks · no peeks',
  },
  {
    id: 'boss',
    n: 10,
    title: 'The Whale',
    brief:
      'Twenty hands in a six-deck shoe. 95% by the book, every count check correct, zero peeks. Clear this and you are a counter.',
    mode: 'play',
    config: { decks: 6 },
    goal: '20 hands · ≥ 95% book · every check · no peeks',
  },
]

// ---- Persistence (SPEC A6) ------------------------------------------------

const KEY = 'truecount:campaign:v1'

export interface CampaignProgress {
  completed: string[]
  stars?: Record<string, number> // best stars per level id (1–3); absent pre-stars
}

/** Keep only well-formed star entries (1 | 2 | 3); anything else is dropped. */
function sanitizeStars(raw: unknown): Record<string, number> | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const clean: Record<string, number> = {}
  for (const [id, v] of Object.entries(raw)) {
    if (v === 1 || v === 2 || v === 3) clean[id] = v
  }
  return Object.keys(clean).length > 0 ? clean : null
}

/**
 * Read campaign progress. Missing / corrupt / unavailable storage → empty
 * progress, never throws. Non-string entries in `completed` are dropped, and
 * a legacy `{completed:[…]}` blob without `stars` loads fine (grandfathered
 * levels simply have no star record).
 */
export function loadCampaign(): CampaignProgress {
  if (typeof localStorage === 'undefined') return { completed: [] }
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { completed: [] }
    const parsed = JSON.parse(raw) as Partial<CampaignProgress>
    const completed = Array.isArray(parsed.completed)
      ? parsed.completed.filter((id): id is string => typeof id === 'string')
      : []
    const stars = sanitizeStars(parsed.stars)
    return stars ? { completed, stars } : { completed }
  } catch {
    return { completed: [] }
  }
}

/**
 * Mark a level complete. Idempotent — completing an already-completed level is
 * a no-op (no duplicate id, no redundant write). Silent on quota/unavailable.
 */
export function completeLevel(id: string): void {
  const progress = loadCampaign()
  if (progress.completed.includes(id)) return
  progress.completed.push(id)
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(KEY, JSON.stringify(progress))
  } catch {
    // storage full / disabled — progress just isn't persisted this session.
  }
}

/**
 * Record a star rating for a level — max-merge (stars only ever improve) and
 * persist. Out-of-range values are ignored; equal-or-worse ratings are a
 * no-op (no redundant write). Silent on quota/unavailable storage.
 */
export function recordStars(id: string, stars: number): void {
  if (stars !== 1 && stars !== 2 && stars !== 3) return
  const progress = loadCampaign()
  if ((progress.stars?.[id] ?? 0) >= stars) return
  progress.stars = { ...progress.stars, [id]: stars }
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(KEY, JSON.stringify(progress))
  } catch {
    // storage full / disabled — the star just isn't persisted this session.
  }
}

/** Best stars earned for a level. Unknown / grandfathered (pre-star) ids → 0. */
export function bestStars(id: string): 0 | 1 | 2 | 3 {
  const s = loadCampaign().stars?.[id]
  return s === 1 || s === 2 || s === 3 ? s : 0
}

// ---- Evaluators -----------------------------------------------------------

export type EvaluatorState = 'active' | 'passed' | 'failed'

export interface EvaluatorStatus {
  state: EvaluatorState
  progress: string // short human string, e.g. "12/20 · 95%"
}

/** Star rating + human stat rows for the results card (SPEC B7). */
export interface LevelResult {
  stars: 1 | 2 | 3
  lines: string[] // e.g. "Accuracy 19/20 · 95%"
}

export interface Evaluator {
  onEvent(e: TrainingEvent): void
  status(): EvaluatorStatus
  /** Non-null only once state === 'passed'; 1★ is always the pass bar itself. */
  result(): LevelResult | null
  reset(): void
}

/** One star bar for card-values levels — both thresholds inclusive. */
interface AccuracyBar {
  acc: number // accuracy fraction floor
  avgMs: number | null // average-response cap; null = untimed
}

/**
 * Card-values levels. `target` answers must be reached; then pass iff accuracy
 * ≥ 90% (and, when `maxAvgMs` is set, average response time ≤ that). Reaching
 * `target` below the floor is an *attempt-fail* — retry via reset(). Stars
 * (SPEC B7): a passed run is graded against `starBars` — 3★ / 2★ need BOTH
 * the accuracy and (when set) the speed bar; anything less is the 1★ pass.
 */
function cardValuesEvaluator(
  target: number,
  maxAvgMs: number | null,
  starBars: { two: AccuracyBar; three: AccuracyBar },
): Evaluator {
  let answers = 0
  let correct = 0
  let totalMs = 0
  let state: EvaluatorState = 'active'

  return {
    onEvent(e) {
      if (state !== 'active') return
      if (e.type !== 'cardValueAnswer') return
      answers++
      if (e.correct) correct++
      totalMs += e.ms
      if (answers >= target) {
        const accuracyOk = correct / answers >= 0.9
        const speedOk = maxAvgMs === null || totalMs / answers <= maxAvgMs
        state = accuracyOk && speedOk ? 'passed' : 'failed'
      }
    },
    status() {
      const acc = answers === 0 ? 0 : Math.round((correct / answers) * 100)
      let progress = `${answers}/${target} · ${acc}%`
      if (maxAvgMs !== null && answers > 0) {
        progress += ` · ${(totalMs / answers / 1000).toFixed(1)}s`
      }
      return { state, progress }
    },
    result() {
      if (state !== 'passed') return null
      const accuracy = correct / answers
      const avg = totalMs / answers
      const meets = (bar: AccuracyBar) => accuracy >= bar.acc && (bar.avgMs === null || avg <= bar.avgMs)
      const stars = meets(starBars.three) ? 3 : meets(starBars.two) ? 2 : 1
      const lines = [`Accuracy ${correct}/${answers} · ${Math.round(accuracy * 100)}%`]
      if (maxAvgMs !== null) lines.push(`Avg speed ${(avg / 1000).toFixed(1)}s`)
      return { stars, lines }
    },
    reset() {
      answers = 0
      correct = 0
      totalMs = 0
      state = 'active'
    },
  }
}

/**
 * Countdown levels. A single `countdownFinish` decides the attempt: a miscount
 * fails, and (when `maxSeconds` is set) finishing over the limit fails. Both are
 * attempt-fails. Stars (SPEC B7): a passed finish is graded on time alone —
 * `starBars` seconds caps, inclusive (finishing exactly on the cap earns it).
 */
function countdownEvaluator(
  maxSeconds: number | null,
  starBars: { two: number; three: number },
): Evaluator {
  let state: EvaluatorState = 'active'
  let seconds: number | null = null
  let miscount = false

  return {
    onEvent(e) {
      if (state !== 'active') return
      if (e.type !== 'countdownFinish') return
      seconds = e.seconds
      if (!e.correct) {
        miscount = true
        state = 'failed'
      } else if (maxSeconds !== null && e.seconds > maxSeconds) {
        state = 'failed'
      } else {
        state = 'passed'
      }
    },
    status() {
      let progress: string
      if (state === 'active') progress = 'Counting…'
      else if (state === 'passed') progress = `✓ ${Math.round(seconds ?? 0)}s`
      else progress = miscount ? '✗ miscount' : `✗ ${Math.round(seconds ?? 0)}s`
      return { state, progress }
    },
    result() {
      if (state !== 'passed' || seconds === null) return null
      const stars = seconds <= starBars.three ? 3 : seconds <= starBars.two ? 2 : 1
      return { stars, lines: [`Time ${Math.round(seconds)}s`] }
    },
    reset() {
      state = 'active'
      seconds = null
      miscount = false
    },
  }
}

/**
 * True-count streak (tc-10). `target` correct in a row passes; a wrong answer
 * is a *streak-reset*, not a level fail — the evaluator never reaches 'failed'.
 * Stars (SPEC B7): graded on total misses across the attempt — 0 misses 3★,
 * ≤ 2 misses 2★, more 1★.
 */
function tcStreakEvaluator(target: number): Evaluator {
  let streak = 0
  let misses = 0
  let state: EvaluatorState = 'active'

  return {
    onEvent(e) {
      if (state !== 'active') return
      if (e.type !== 'trueCountAnswer') return
      if (e.correct) {
        streak++
        if (streak >= target) state = 'passed'
      } else {
        streak = 0 // streak-reset — the level stays active
        misses++
      }
    },
    status() {
      return { state, progress: `${streak}/${target} streak` }
    },
    result() {
      if (state !== 'passed') return null
      const stars = misses === 0 ? 3 : misses <= 2 ? 2 : 1
      return { stars, lines: [`Streak ${target} in a row`, `Misses ${misses}`] }
    },
    reset() {
      streak = 0
      misses = 0
      state = 'active'
    },
  }
}

/**
 * Play levels judged on count checks (play-1-deck, play-6-deck). Accumulate
 * `requiredChecks` *correct* count checks to pass. A peek is an attempt-fail.
 * Incorrect checks simply don't advance — these levels need N correct, not a
 * clean sheet (contrast the boss, which requires every check correct).
 * Stars (SPEC B7): graded on book accuracy over the run's strategy decisions
 * (`bookBars` fractions, inclusive). A run with zero decisions is vacuously
 * perfect — mirrors the boss's book floor.
 */
function playChecksEvaluator(
  requiredChecks: number,
  bookBars: { two: number; three: number },
): Evaluator {
  let correctChecks = 0
  let bookFollowed = 0
  let bookTotal = 0
  let peeked = false
  let state: EvaluatorState = 'active'

  return {
    onEvent(e) {
      if (state !== 'active') return
      if (e.type === 'peek') {
        peeked = true
        state = 'failed'
      } else if (e.type === 'countCheck' && e.correct) {
        correctChecks++
        if (correctChecks >= requiredChecks) state = 'passed'
      } else if (e.type === 'strategyDecision') {
        bookTotal++
        if (e.followedBook) bookFollowed++
      }
    },
    status() {
      const progress =
        state === 'failed' && peeked ? '✗ peeked' : `${correctChecks}/${requiredChecks} checks`
      return { state, progress }
    },
    result() {
      if (state !== 'passed') return null
      const book = bookTotal === 0 ? 1 : bookFollowed / bookTotal
      const stars = book >= bookBars.three ? 3 : book >= bookBars.two ? 2 : 1
      const bookLabel = bookTotal === 0 ? '—' : `${Math.round(book * 100)}%`
      return {
        stars,
        lines: [`Count checks ${correctChecks}/${requiredChecks}`, `Book ${bookLabel}`],
      }
    },
    reset() {
      correctChecks = 0
      bookFollowed = 0
      bookTotal = 0
      peeked = false
      state = 'active'
    },
  }
}

/**
 * play-strategy: 10 hands, 100% by the book. A single off-book decision is an
 * immediate attempt-fail; passing requires reaching 10 settled hands clean.
 * Stars (SPEC B7): peeks and count checks never affect passing here — they
 * only grade the run. No peeks → 2★; no peeks AND every count check correct
 * (vacuously true when none happened) → 3★.
 */
function playStrategyEvaluator(): Evaluator {
  let hands = 0
  let offBook = false
  let peeks = 0
  let checksCorrect = 0
  let checksTotal = 0
  let state: EvaluatorState = 'active'

  return {
    onEvent(e) {
      if (state !== 'active') return
      if (e.type === 'strategyDecision') {
        if (!e.followedBook) {
          offBook = true
          state = 'failed'
        }
      } else if (e.type === 'handSettled') {
        hands++
        if (hands >= 10) state = 'passed'
      } else if (e.type === 'peek') {
        peeks++ // star grading only — a peek does not fail this level
      } else if (e.type === 'countCheck') {
        checksTotal++
        if (e.correct) checksCorrect++
      }
    },
    status() {
      const progress = state === 'failed' && offBook ? '✗ off-book' : `${hands}/10 hands`
      return { state, progress }
    },
    result() {
      if (state !== 'passed') return null
      const noPeeks = peeks === 0
      const allChecks = checksCorrect === checksTotal // vacuously true at 0 checks
      const stars = noPeeks && allChecks ? 3 : noPeeks ? 2 : 1
      return {
        stars,
        lines: [
          `Hands ${hands}/10`,
          `Peeks ${peeks}`,
          checksTotal === 0 ? 'Count checks —' : `Count checks ${checksCorrect}/${checksTotal}`,
        ],
      }
    },
    reset() {
      hands = 0
      offBook = false
      peeks = 0
      checksCorrect = 0
      checksTotal = 0
      state = 'active'
    },
  }
}

/**
 * boss: 20 hands, ≥ 95% book decisions, every count check correct, no peeks.
 * Peeks and wrong count checks are immediate attempt-fails. The book-accuracy
 * floor is an *accuracy floor after N* — evaluated once 20 hands settle.
 * Stars (SPEC B7): graded on absolute book errors — 0 errors 3★, 1 error 2★,
 * more (still ≥ 95% overall) 1★.
 */
function bossEvaluator(): Evaluator {
  let hands = 0
  let bookFollowed = 0
  let bookTotal = 0
  let peeked = false
  let badCheck = false
  let state: EvaluatorState = 'active'

  const bookPct = () => (bookTotal === 0 ? 100 : Math.round((bookFollowed / bookTotal) * 100))

  return {
    onEvent(e) {
      if (state !== 'active') return
      switch (e.type) {
        case 'peek':
          peeked = true
          state = 'failed'
          break
        case 'countCheck':
          if (!e.correct) {
            badCheck = true
            state = 'failed'
          }
          break
        case 'strategyDecision':
          bookTotal++
          if (e.followedBook) bookFollowed++
          break
        case 'handSettled':
          hands++
          if (hands >= 20) {
            const bookOk = bookTotal === 0 || bookFollowed / bookTotal >= 0.95
            state = bookOk ? 'passed' : 'failed'
          }
          break
      }
    },
    status() {
      const bookLabel = bookTotal === 0 ? '—' : `${bookPct()}%`
      let progress = `${hands}/20 · ${bookLabel} book`
      if (state === 'failed') {
        if (peeked) progress = '✗ peeked'
        else if (badCheck) progress = '✗ missed check'
        else progress = `✗ ${bookLabel} book`
      }
      return { state, progress }
    },
    result() {
      if (state !== 'passed') return null
      const errors = bookTotal - bookFollowed
      const stars = errors === 0 ? 3 : errors === 1 ? 2 : 1
      return {
        stars,
        lines: [`Hands ${hands}/20`, `Book ${bookFollowed}/${bookTotal} · ${bookPct()}%`],
      }
    },
    reset() {
      hands = 0
      bookFollowed = 0
      bookTotal = 0
      peeked = false
      badCheck = false
      state = 'active'
    },
  }
}

/** Inert fallback for an unknown level id — never passes or fails. */
function inertEvaluator(): Evaluator {
  return {
    onEvent() {},
    status() {
      return { state: 'active', progress: '' }
    },
    result() {
      return null
    },
    reset() {},
  }
}

export function createEvaluator(level: Level): Evaluator {
  switch (level.id) {
    case 'values-20':
      return cardValuesEvaluator(20, null, {
        two: { acc: 0.95, avgMs: null },
        three: { acc: 1, avgMs: null },
      })
    case 'values-speed':
      return cardValuesEvaluator(30, 1500, {
        two: { acc: 0.95, avgMs: 1200 },
        three: { acc: 1, avgMs: 1000 },
      })
    case 'countdown-tap':
      return countdownEvaluator(null, { two: 120, three: 90 })
    case 'countdown-90':
      return countdownEvaluator(90, { two: 75, three: 60 })
    case 'tc-10':
      return tcStreakEvaluator(10)
    case 'play-1-deck':
      return playChecksEvaluator(3, { two: 0.9, three: 1 })
    case 'play-strategy':
      return playStrategyEvaluator()
    case 'countdown-60':
      return countdownEvaluator(60, { two: 50, three: 40 })
    case 'play-6-deck':
      return playChecksEvaluator(5, { two: 0.95, three: 1 })
    case 'boss':
      return bossEvaluator()
    default:
      return inertEvaluator()
  }
}
