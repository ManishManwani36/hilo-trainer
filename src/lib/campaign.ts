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
}

/**
 * Read campaign progress. Missing / corrupt / unavailable storage → empty
 * progress, never throws. Non-string entries in `completed` are dropped.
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
    return { completed }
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

// ---- Evaluators -----------------------------------------------------------

export type EvaluatorState = 'active' | 'passed' | 'failed'

export interface EvaluatorStatus {
  state: EvaluatorState
  progress: string // short human string, e.g. "12/20 · 95%"
}

export interface Evaluator {
  onEvent(e: TrainingEvent): void
  status(): EvaluatorStatus
  reset(): void
}

/**
 * Card-values levels. `target` answers must be reached; then pass iff accuracy
 * ≥ 90% (and, when `maxAvgMs` is set, average response time ≤ that). Reaching
 * `target` below the floor is an *attempt-fail* — retry via reset().
 */
function cardValuesEvaluator(target: number, maxAvgMs: number | null): Evaluator {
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
 * attempt-fails.
 */
function countdownEvaluator(maxSeconds: number | null): Evaluator {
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
 */
function tcStreakEvaluator(target: number): Evaluator {
  let streak = 0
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
      }
    },
    status() {
      return { state, progress: `${streak}/${target} streak` }
    },
    reset() {
      streak = 0
      state = 'active'
    },
  }
}

/**
 * Play levels judged on count checks (play-1-deck, play-6-deck). Accumulate
 * `requiredChecks` *correct* count checks to pass. A peek is an attempt-fail.
 * Incorrect checks simply don't advance — these levels need N correct, not a
 * clean sheet (contrast the boss, which requires every check correct).
 */
function playChecksEvaluator(requiredChecks: number): Evaluator {
  let correctChecks = 0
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
      }
    },
    status() {
      const progress =
        state === 'failed' && peeked ? '✗ peeked' : `${correctChecks}/${requiredChecks} checks`
      return { state, progress }
    },
    reset() {
      correctChecks = 0
      peeked = false
      state = 'active'
    },
  }
}

/**
 * play-strategy: 10 hands, 100% by the book. A single off-book decision is an
 * immediate attempt-fail; passing requires reaching 10 settled hands clean.
 */
function playStrategyEvaluator(): Evaluator {
  let hands = 0
  let offBook = false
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
      }
    },
    status() {
      const progress = state === 'failed' && offBook ? '✗ off-book' : `${hands}/10 hands`
      return { state, progress }
    },
    reset() {
      hands = 0
      offBook = false
      state = 'active'
    },
  }
}

/**
 * boss: 20 hands, ≥ 95% book decisions, every count check correct, no peeks.
 * Peeks and wrong count checks are immediate attempt-fails. The book-accuracy
 * floor is an *accuracy floor after N* — evaluated once 20 hands settle.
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
    reset() {},
  }
}

export function createEvaluator(level: Level): Evaluator {
  switch (level.id) {
    case 'values-20':
      return cardValuesEvaluator(20, null)
    case 'values-speed':
      return cardValuesEvaluator(30, 1500)
    case 'countdown-tap':
      return countdownEvaluator(null)
    case 'countdown-90':
      return countdownEvaluator(90)
    case 'tc-10':
      return tcStreakEvaluator(10)
    case 'play-1-deck':
      return playChecksEvaluator(3)
    case 'play-strategy':
      return playStrategyEvaluator()
    case 'countdown-60':
      return countdownEvaluator(60)
    case 'play-6-deck':
      return playChecksEvaluator(5)
    case 'boss':
      return bossEvaluator()
    default:
      return inertEvaluator()
  }
}
