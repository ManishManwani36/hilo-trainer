// Reward engine (SPEC Addendum B2–B6) — honest gamification over the training
// event stream. Pure TS, observer-only per B1: it subscribes to events.ts,
// computes XP / streak / celebration tiers, and persists to localStorage
// `truecount:rewards:v1` (A6 rules, see rewards-store.ts). No game imports —
// nothing in this module can reach the deck, the shuffle, or an outcome.

import { subscribe, type TrainingEvent } from './events.ts'
import {
  HISTORY_MAX,
  emptyByCategory,
  readState,
  persistState,
  type Category,
  type DailyEntry,
  type RewardsState,
} from './rewards-store.ts'

export type { DailyEntry, RewardsState } from './rewards-store.ts'

export interface Celebration {
  tier: 1 | 2 | 3
  title: string
  detail?: string
  flavor: number
}

// countCheck payload extension (SPEC B2) — Task 1 adds these optional fields
// to events.ts; this intersection compiles both before and after it lands.
type CountCheckEvent = Extract<TrainingEvent, { type: 'countCheck' }> & {
  decks?: number
  decksRemaining?: number
  trueCount?: number
}

const FREEZE_CAP = 2
const DAY_TICK_ATTEMPTS = 30
const STREAK_MILESTONES = [7, 30, 100]
const DRILL_STREAK_MILESTONES = [10, 25, 50]

// ---- Date math -------------------------------------------------------------

/** Local calendar date as 'YYYY-MM-DD'. Exported for tests and UI. */
export function localDateStr(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Whole days from `a` to `b` ('YYYY-MM-DD'). UTC-anchored — DST cannot skew it. */
function daysBetween(a: string, b: string): number {
  const utc = (s: string) => {
    const [y, m, d] = s.split('-').map(Number)
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((utc(b) - utc(a)) / 86_400_000)
}

// ---- Engine state ----------------------------------------------------------

let state: RewardsState = readState()

// Transient, deliberately not persisted:
// - rolling correct-streak per answer event type (drill milestones);
// - the tier behind today's bestMoment (a persisted bestMoment of unknown
//   tier counts as T1, so only a bigger moment replaces it after reload).
let drillStreaks: Partial<Record<TrainingEvent['type'], number>> = {}
let bestTier: { date: string; tier: number } = { date: '', tier: 0 }

const changeListeners = new Set<() => void>()
const celebrationListeners = new Set<(c: Celebration) => void>()

function notifyChange(): void {
  for (const fn of changeListeners) {
    try {
      fn()
    } catch (err) {
      console.error('[rewards] change listener threw', err)
    }
  }
}

/** Persist + swap the snapshot ref (useSyncExternalStore-safe) + notify. */
function commit(): void {
  persistState(state)
  state = { ...state }
  notifyChange()
}

/** Re-read persisted state and reset transient trackers. Used at boot and by tests. */
export function loadRewards(): RewardsState {
  state = readState()
  drillStreaks = {}
  bestTier = { date: '', tier: 0 }
  notifyChange()
  return state
}

export function getSnapshot(): RewardsState {
  return state
}

export function subscribeChanges(fn: () => void): () => void {
  changeListeners.add(fn)
  return () => {
    changeListeners.delete(fn)
  }
}

export function subscribeCelebrations(fn: (c: Celebration) => void): () => void {
  celebrationListeners.add(fn)
  return () => {
    celebrationListeners.delete(fn)
  }
}

// ---- Ranks (SPEC B3, verbatim thresholds) -----------------------------------

const RANKS = [
  { name: 'Tourist', at: 0 },
  { name: 'Pit Rookie', at: 150 },
  { name: 'Grinder', at: 400 },
  { name: 'Spotter', at: 900 },
  { name: 'Back-Counter', at: 1800 },
  { name: 'Gorilla', at: 3200 },
  { name: 'Big Player', at: 5500 },
  { name: 'Card Shark', at: 9000 },
  { name: 'High Roller', at: 14000 },
  { name: 'Blacklisted', at: 21000 },
] as const

/** `at` = the current rank's own threshold — progress bars normalize from it. */
export function rankFor(xp: number): { name: string; n: number; at: number; nextAt: number | null } {
  let i = 0
  for (let k = 1; k < RANKS.length; k++) if (xp >= RANKS[k].at) i = k
  const next = RANKS[i + 1]
  return { name: RANKS[i].name, n: i + 1, at: RANKS[i].at, nextAt: next ? next.at : null }
}

// ---- Celebrations (SPEC B4) --------------------------------------------------

/** Random visual flavor 0–3. Affects palette/copy variant only — never the tier (B1.2). */
const flavor = () => Math.floor(Math.random() * 4)

function celebrate(c: Celebration): void {
  // bestMoment: keep the highest-tier celebration title of the day.
  const today = localDateStr()
  const entry = state.dailyHistory[state.dailyHistory.length - 1]
  if (entry && entry.date === today) {
    const held = bestTier.date === today ? bestTier.tier : entry.bestMoment !== null ? 1 : 0
    if (c.tier > held) {
      entry.bestMoment = c.title
      bestTier = { date: today, tier: c.tier }
    }
  }
  for (const fn of celebrationListeners) {
    try {
      fn(c)
    } catch (err) {
      console.error('[rewards] celebration listener threw', err)
    }
  }
}

// ---- XP pricing (SPEC B3, verbatim) ------------------------------------------

/** Penetration = 1 − decksRemaining/decks, or null when the payload lacks depth. */
function penetration(cc: CountCheckEvent): number | null {
  return cc.decks && cc.decksRemaining != null ? 1 - cc.decksRemaining / cc.decks : null
}

function xpFor(e: TrainingEvent): number {
  switch (e.type) {
    case 'cardValueAnswer':
      return e.correct ? 1 : 0
    case 'strategyDecision':
      return e.followedBook ? 1 : 0
    case 'trueCountAnswer':
      return e.correct ? 3 : 0
    case 'countCheck': {
      const cc = e as CountCheckEvent
      if (!cc.correct) return 0
      const pen = penetration(cc)
      return 8 + (pen !== null && pen > 0.5 ? 4 : 0)
    }
    case 'countdownFinish':
      return e.correct ? 15 + (e.speed === 'medium' ? 5 : e.speed === 'fast' ? 10 : 0) : 0
    default:
      return 0
  }
}

/** Add XP and fire a rank-up (T2, once per rank via seenRanks) when a threshold is crossed. */
function addXp(n: number): void {
  state.xp += n
  const landed = rankFor(state.xp).name
  for (const r of RANKS) {
    if (state.xp >= r.at && !state.seenRanks.includes(r.name)) {
      state.seenRanks.push(r.name)
      // Celebrate only the rank actually landed on — a multi-threshold jump
      // records the skipped ranks silently instead of spamming T2s.
      if (r.name === landed && r.at > 0) {
        celebrate({ tier: 2, title: `Rank up — ${r.name}`, flavor: flavor() })
      }
    }
  }
}

// ---- Daily history -----------------------------------------------------------

function ensureToday(today: string): DailyEntry {
  // Search the whole history, not just the tail: a repeated local calendar date
  // (westward travel, clock set back) must reuse its existing entry — a
  // duplicate-date entry would shadow buildRecap's find() and double-count in
  // the trailing-7 baseline. Reused entries move to the end (newest last).
  const idx = state.dailyHistory.findIndex((e) => e.date === today)
  if (idx !== -1) {
    const entry = state.dailyHistory[idx]
    if (idx !== state.dailyHistory.length - 1) {
      state.dailyHistory.splice(idx, 1)
      state.dailyHistory.push(entry)
    }
    return entry
  }
  const entry: DailyEntry = {
    date: today,
    attempts: 0,
    correct: 0,
    xp: 0,
    byCategory: emptyByCategory(),
    bestMoment: null,
  }
  state.dailyHistory.push(entry)
  if (state.dailyHistory.length > HISTORY_MAX) {
    state.dailyHistory.splice(0, state.dailyHistory.length - HISTORY_MAX)
  }
  return entry
}

/** Answer events land in a recap category; everything else (countdown, hands, peeks) doesn't. */
function categoryOf(e: TrainingEvent): Category | null {
  switch (e.type) {
    case 'cardValueAnswer':
      return 'cardValues'
    case 'trueCountAnswer':
      return 'trueCount'
    case 'countCheck':
      return 'countChecks'
    case 'strategyDecision':
      return 'strategy'
    default:
      return null
  }
}

function isCorrect(e: TrainingEvent): boolean {
  return e.type === 'strategyDecision' ? e.followedBook : 'correct' in e && e.correct === true
}

// ---- Streak tick (SPEC B5) -----------------------------------------------------

/**
 * Advance the streak to `today`. Same-day re-tick is a no-op. A gap auto-consumes
 * banked freezes (one per missed day); a gap larger than the bank resets current
 * to 1 — best is preserved and the unspent bank survives (no double punishment,
 * B1.3). Every 7th consecutive day banks a freeze (cap 2). Milestones 7/30/100 → T3.
 */
function tick(s: RewardsState, today: string): void {
  const st = s.streak
  if (st.lastTick === today) return
  if (st.lastTick === null) {
    st.current = 1
  } else {
    const gap = daysBetween(st.lastTick, today)
    if (gap <= 0) return // clock went backwards — leave the streak alone
    if (gap === 1) {
      st.current += 1
    } else {
      const missed = gap - 1
      if (missed <= st.freezes) {
        st.freezes -= missed
        st.current += 1
      } else {
        st.current = 1
      }
    }
  }
  st.lastTick = today
  st.best = Math.max(st.best, st.current)
  if (st.current % 7 === 0) st.freezes = Math.min(FREEZE_CAP, st.freezes + 1)
  if (STREAK_MILESTONES.includes(st.current)) {
    celebrate({ tier: 3, title: `${st.current}-day streak`, flavor: flavor() })
  }
}

/** The internal day tick, exported for date-math tests. Mutates the given state only. */
export function tickDayForTest(state: RewardsState, today: string): void {
  tick(state, today)
}

// ---- Per-event celebrations (SPEC B4) ------------------------------------------

const fmtTc = (n: number) => (n > 0 ? `+${n}` : String(n))
const fmtDecks = (d: number) => {
  const r = Math.round(d * 10) / 10
  return `${r} ${r === 1 ? 'deck' : 'decks'}`
}

function celebrationsFor(e: TrainingEvent): void {
  if (e.type === 'countCheck') {
    const cc = e as CountCheckEvent
    if (cc.correct) {
      const pen = penetration(cc)
      const tcMag = Math.abs(cc.trueCount ?? 0)
      if (pen !== null && pen >= 0.75 && tcMag >= 3) {
        celebrate({
          tier: 3,
          title: 'Deep-shoe read',
          detail: `Nailed TC ${fmtTc(cc.trueCount ?? 0)} with ${fmtDecks(cc.decksRemaining ?? 0)} left`,
          flavor: flavor(),
        })
      } else if ((pen !== null && pen > 0.5) || tcMag >= 2) {
        celebrate({ tier: 2, title: 'Sharp count check', flavor: flavor() })
      } else {
        // Missing-field payloads (old emitters) land here — never throw, lowest branch.
        celebrate({ tier: 1, title: 'Count check ✓', flavor: flavor() })
      }
    }
  } else if (e.type === 'countdownFinish' && e.correct) {
    const pb = state.pbs.countdownBestSeconds
    if (pb !== null && e.seconds < pb) {
      celebrate({
        tier: 3,
        title: 'Countdown PB',
        detail: `${Math.round(e.seconds)}s — all-time best`,
        flavor: flavor(),
      })
    } else if (e.speed === 'fast') {
      celebrate({ tier: 2, title: 'Fast countdown cleared', flavor: flavor() })
    }
    // First correct finish sets the baseline silently; only beating it jackpots.
    if (pb === null || e.seconds < pb) state.pbs.countdownBestSeconds = e.seconds
  }

  // Rolling correct-streak per answer type — resets on a miss, T1 at 10/25/50.
  const cat = categoryOf(e)
  if (cat !== null) {
    if (isCorrect(e)) {
      const n = (drillStreaks[e.type] ?? 0) + 1
      drillStreaks[e.type] = n
      if (DRILL_STREAK_MILESTONES.includes(n)) {
        celebrate({ tier: 1, title: `${n} in a row`, flavor: flavor() })
      }
    } else {
      drillStreaks[e.type] = 0
    }
  }
}

// ---- Event pump + public actions -----------------------------------------------

function handleEvent(e: TrainingEvent): void {
  const cat = categoryOf(e)
  const xp = xpFor(e)
  if (cat === null && xp === 0) return // peek / handSettled / shoeShuffled / failed countdown
  const today = localDateStr()
  const entry = ensureToday(today)
  if (cat !== null) {
    entry.attempts++
    entry.byCategory[cat].attempts++
    if (isCorrect(e)) {
      entry.correct++
      entry.byCategory[cat].correct++
    }
  }
  if (xp > 0) {
    entry.xp += xp
    addXp(xp)
  }
  celebrationsFor(e)
  // Hybrid day credit (B5): the 30th answer attempt of the day ticks it —
  // attempts, not correctness; showing up is practice.
  if (entry.attempts >= DAY_TICK_ATTEMPTS) tick(state, today)
  commit()
}

/** Subscribe the engine to the training-event stream. Returns teardown (StrictMode-safe). */
export function startRewards(): () => void {
  return subscribe(handleEvent)
}

/**
 * DailyScreen calls this at recipe end: +20 XP, ticks the day, T2 celebration.
 * The bonus and celebration pay once per calendar day (`lastDailyComplete`) —
 * the Daily is re-enterable all day and its segments advance on attempts, so
 * an ungated +20 would be XP for volume without correctness (B1.4, mirrors
 * B7's replay rule: repeat runs pay nothing, real per-event correctness still does).
 */
export function completeDaily(): void {
  const today = localDateStr()
  const entry = ensureToday(today)
  const firstToday = state.lastDailyComplete !== today
  if (firstToday) {
    state.lastDailyComplete = today
    entry.xp += 20
    addXp(20)
  }
  tick(state, today)
  if (firstToday) {
    celebrate({ tier: 2, title: 'Daily complete', flavor: flavor() })
  }
  commit()
}

/**
 * Record a Daily warm-up's average card-value response time. Min-merged into
 * `pbs.cardValueBestAvgMs` — the recap's speed-delta baseline (B6). DailyScreen
 * calls this AFTER building the recap, so a new best compares against the
 * previous best instead of itself (no fake ±0.0s baseline).
 */
export function recordCardValueAvg(avgMs: number): void {
  if (!Number.isFinite(avgMs) || avgMs <= 0) return
  const pb = state.pbs.cardValueBestAvgMs
  if (pb !== null && avgMs >= pb) return
  state.pbs.cardValueBestAvgMs = avgMs
  commit()
}

/**
 * Campaign pass hook (B7): first pass pays 25 (boss 100), plus 15 per star above
 * the previous best — repeat passes at the same or lower stars pay nothing.
 * 3★ or the boss jackpots (T3); any other pass is a T2. Ticks the day.
 */
export function levelPassed(
  id: string,
  r: { stars: 1 | 2 | 3; prevStars: 0 | 1 | 2 | 3; firstPass: boolean },
): void {
  const today = localDateStr()
  const entry = ensureToday(today)
  const earned = (r.firstPass ? (id === 'boss' ? 100 : 25) : 0) + 15 * Math.max(0, r.stars - r.prevStars)
  if (earned > 0) {
    entry.xp += earned
    addXp(earned)
  }
  celebrate({
    tier: r.stars === 3 || id === 'boss' ? 3 : 2,
    title: id === 'boss' ? 'The Whale — beaten' : 'Level cleared',
    detail: `${'★'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)}`,
    flavor: flavor(),
  })
  tick(state, today)
  commit()
}
