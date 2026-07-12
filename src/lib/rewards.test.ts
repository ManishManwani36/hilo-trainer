import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { emit, type TrainingEvent } from './events.ts'
import {
  loadRewards,
  startRewards,
  completeDaily,
  levelPassed,
  recordCardValueAvg,
  subscribeCelebrations,
  subscribeChanges,
  getSnapshot,
  rankFor,
  localDateStr,
  tickDayForTest,
  type Celebration,
  type RewardsState,
  type DailyEntry,
} from './rewards.ts'
import { buildRecap } from './recap.ts'

const KEY = 'truecount:rewards:v1'

// In-memory localStorage stub — plain object, no jsdom (mirrors campaign.test.ts).
function createMockStorage() {
  const store: Record<string, string> = {}
  return {
    store,
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = value
    },
    removeItem: (key: string) => {
      delete store[key]
    },
    clear: () => {
      for (const k of Object.keys(store)) delete store[k]
    },
  }
}

function installStorage(storage: unknown) {
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    writable: true,
    configurable: true,
  })
}

// ---- synthetic event builders --------------------------------------------

const cv = (correct: boolean, ms = 800): TrainingEvent => ({ type: 'cardValueAnswer', correct, ms })
const cd = (
  correct: boolean,
  seconds: number,
  speed: 'tap' | 'slow' | 'medium' | 'fast' = 'tap',
): TrainingEvent => ({ type: 'countdownFinish', correct, seconds, speed })
const tcAns = (correct: boolean): TrainingEvent => ({ type: 'trueCountAnswer', correct })
// countCheck extension fields are Task 1's addition to events.ts — cast keeps
// this file compiling before and after that lands (SPEC B2 payload contract).
const check = (
  correct: boolean,
  extra: { decks?: number; decksRemaining?: number; trueCount?: number } = {},
): TrainingEvent => ({ type: 'countCheck', correct, ...extra }) as TrainingEvent
const decision = (followedBook: boolean): TrainingEvent => ({ type: 'strategyDecision', followedBook })
const settle = (decks: number): TrainingEvent => ({ type: 'handSettled', outcomes: ['win'], decks })
const peek = (): TrainingEvent => ({ type: 'peek' })

// ---- harness ---------------------------------------------------------------

let storage: ReturnType<typeof createMockStorage>
let cleanups: Array<() => void> = []

function start() {
  cleanups.push(startRewards())
}

function catchCelebrations(): Celebration[] {
  const seen: Celebration[] = []
  cleanups.push(subscribeCelebrations((c) => seen.push(c)))
  return seen
}

function todayEntry(): DailyEntry {
  const h = getSnapshot().dailyHistory
  const e = h[h.length - 1]
  if (!e) throw new Error('no daily entry')
  return e
}

/** Fresh default-shaped state for driving tickDayForTest directly. */
function mk(streak: Partial<RewardsState['streak']> = {}): RewardsState {
  return {
    xp: 0,
    streak: { current: 0, best: 0, freezes: 0, lastTick: null, ...streak },
    dailyHistory: [],
    pbs: { countdownBestSeconds: null, cardValueBestAvgMs: null },
    seenRanks: [],
    lastDailyComplete: null,
  }
}

const jan = (n: number) => `2026-01-${String(n).padStart(2, '0')}`

const seedEntry = (date: string): DailyEntry => ({
  date,
  attempts: 5,
  correct: 4,
  xp: 5,
  byCategory: {
    cardValues: { attempts: 5, correct: 4 },
    trueCount: { attempts: 0, correct: 0 },
    countChecks: { attempts: 0, correct: 0 },
    strategy: { attempts: 0, correct: 0 },
  },
  bestMoment: null,
})

beforeEach(() => {
  storage = createMockStorage()
  installStorage(storage)
  loadRewards() // reset the engine (state + transient trackers) from fresh storage
})

afterEach(() => {
  for (const fn of cleanups) fn()
  cleanups = []
})

// ==========================================================================
// localDateStr
// ==========================================================================

describe('localDateStr', () => {
  it('formats local dates as zero-padded YYYY-MM-DD', () => {
    expect(localDateStr(new Date(2026, 0, 5))).toBe('2026-01-05')
    expect(localDateStr(new Date(2026, 11, 31))).toBe('2026-12-31')
  })

  it('defaults to now', () => {
    expect(localDateStr()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

// ==========================================================================
// XP pricing (SPEC B3)
// ==========================================================================

describe('XP pricing', () => {
  it('cardValueAnswer: 1 correct, 0 wrong', () => {
    start()
    emit(cv(true))
    expect(getSnapshot().xp).toBe(1)
    emit(cv(false))
    expect(getSnapshot().xp).toBe(1)
  })

  it('strategyDecision: 1 by the book, 0 off-book', () => {
    start()
    emit(decision(true))
    expect(getSnapshot().xp).toBe(1)
    emit(decision(false))
    expect(getSnapshot().xp).toBe(1)
  })

  it('trueCountAnswer: 3 correct, 0 wrong', () => {
    start()
    emit(tcAns(true))
    expect(getSnapshot().xp).toBe(3)
    emit(tcAns(false))
    expect(getSnapshot().xp).toBe(3)
  })

  it('countCheck: 8 at penetration exactly 0.5 (bonus needs pen > 0.5)', () => {
    start()
    emit(check(true, { decks: 6, decksRemaining: 3 })) // pen = 0.5
    expect(getSnapshot().xp).toBe(8)
  })

  it('countCheck: 12 past half the shoe', () => {
    start()
    emit(check(true, { decks: 6, decksRemaining: 2 })) // pen ≈ 0.667
    expect(getSnapshot().xp).toBe(12)
  })

  it('countCheck: 0 when wrong, however deep', () => {
    start()
    emit(check(false, { decks: 6, decksRemaining: 1, trueCount: 4 }))
    expect(getSnapshot().xp).toBe(0)
  })

  it('countCheck: missing optional fields (old payload) → 8, never throws', () => {
    start()
    emit(check(true))
    expect(getSnapshot().xp).toBe(8)
  })

  it('countdownFinish: 15 tap, 15 slow, 20 medium, 25 fast, 0 wrong', () => {
    start()
    emit(cd(true, 100, 'tap'))
    expect(getSnapshot().xp).toBe(15)
    emit(cd(true, 100, 'slow'))
    expect(getSnapshot().xp).toBe(30)
    emit(cd(true, 100, 'medium'))
    expect(getSnapshot().xp).toBe(50)
    emit(cd(true, 100, 'fast'))
    expect(getSnapshot().xp).toBe(75)
    emit(cd(false, 100, 'fast'))
    expect(getSnapshot().xp).toBe(75)
  })

  it('peek / handSettled / shoeShuffled score nothing and record nothing', () => {
    start()
    emit(peek())
    emit(settle(6))
    emit({ type: 'shoeShuffled' })
    expect(getSnapshot().xp).toBe(0)
    expect(getSnapshot().dailyHistory).toHaveLength(0)
  })
})

// ==========================================================================
// Ranks (SPEC B3)
// ==========================================================================

describe('rankFor', () => {
  const LADDER: Array<[number, string]> = [
    [0, 'Tourist'],
    [150, 'Pit Rookie'],
    [400, 'Grinder'],
    [900, 'Spotter'],
    [1800, 'Back-Counter'],
    [3200, 'Gorilla'],
    [5500, 'Big Player'],
    [9000, 'Card Shark'],
    [14000, 'High Roller'],
    [21000, 'Blacklisted'],
  ]

  it('every threshold lands exactly on its rank; one XP short stays below', () => {
    LADDER.forEach(([at, name], i) => {
      expect(rankFor(at)).toEqual({ name, n: i + 1, at, nextAt: LADDER[i + 1]?.[0] ?? null })
      if (at > 0) expect(rankFor(at - 1).name).toBe(LADDER[i - 1][1])
    })
  })

  it('rankFor(0) is Tourist with 150 next; rankFor(149) still Tourist', () => {
    expect(rankFor(0)).toEqual({ name: 'Tourist', n: 1, at: 0, nextAt: 150 })
    expect(rankFor(149).name).toBe('Tourist')
    expect(rankFor(149).nextAt).toBe(150)
  })

  it('Blacklisted is terminal — nextAt null', () => {
    expect(rankFor(21000)).toEqual({ name: 'Blacklisted', n: 10, at: 21000, nextAt: null })
    expect(rankFor(999999).name).toBe('Blacklisted')
  })

  it('exposes the current rank floor `at` — mid-rank progress normalizes from it', () => {
    // Fresh Spotter at 900 XP: within-rank progress is 0, not 900/1800 = 50%.
    const r = rankFor(900)
    expect(r.at).toBe(900)
    expect((900 - r.at) / (r.nextAt! - r.at)).toBe(0)
  })
})

describe('rank-up celebrations', () => {
  it('crossing a threshold fires a T2 once, recorded in seenRanks', () => {
    storage.store[KEY] = JSON.stringify({ xp: 149 })
    loadRewards()
    start()
    const seen = catchCelebrations()
    emit(tcAns(true)) // 152 — crosses 150
    const rankUps = seen.filter((c) => c.title === 'Rank up — Pit Rookie')
    expect(rankUps).toHaveLength(1)
    expect(rankUps[0].tier).toBe(2)
    expect(getSnapshot().seenRanks).toContain('Pit Rookie')

    emit(tcAns(true)) // 155 — same rank, no re-fire
    expect(seen.filter((c) => c.title.startsWith('Rank up'))).toHaveLength(1)
  })

  it('at most one rank-up per XP change — skipped ranks are recorded silently', () => {
    // Grandfathered state: lots of XP, empty seenRanks. The first XP change
    // must celebrate only the rank landed on, not one T2 per skipped rank.
    storage.store[KEY] = JSON.stringify({ xp: 8990 })
    loadRewards()
    start()
    const seen = catchCelebrations()
    emit(tcAns(true)) // 8993 — still Big Player territory
    let rankUps = seen.filter((c) => c.title.startsWith('Rank up'))
    expect(rankUps).toHaveLength(1)
    expect(rankUps[0].title).toBe('Rank up — Big Player')
    expect(getSnapshot().seenRanks).toEqual([
      'Tourist',
      'Pit Rookie',
      'Grinder',
      'Spotter',
      'Back-Counter',
      'Gorilla',
      'Big Player',
    ])

    emit(tcAns(true))
    emit(tcAns(true))
    emit(tcAns(true)) // 9002 — crosses 9000
    rankUps = seen.filter((c) => c.title.startsWith('Rank up'))
    expect(rankUps).toHaveLength(2)
    expect(rankUps[1].title).toBe('Rank up — Card Shark')
    expect(getSnapshot().seenRanks).toContain('Card Shark')
  })
})

// ==========================================================================
// Streak + freezes (SPEC B5) — driven through tickDayForTest with literal dates
// ==========================================================================

describe('streak tick', () => {
  it('first ever tick starts the streak at 1', () => {
    const s = mk()
    tickDayForTest(s, '2026-07-10')
    expect(s.streak).toEqual({ current: 1, best: 1, freezes: 0, lastTick: '2026-07-10' })
  })

  it('same-day re-tick is a no-op', () => {
    const s = mk({ current: 3, best: 5, freezes: 1, lastTick: '2026-07-11' })
    tickDayForTest(s, '2026-07-11')
    expect(s.streak).toEqual({ current: 3, best: 5, freezes: 1, lastTick: '2026-07-11' })
  })

  it('next calendar day increments', () => {
    const s = mk({ current: 1, best: 1, lastTick: '2026-07-10' })
    tickDayForTest(s, '2026-07-11')
    expect(s.streak.current).toBe(2)
    expect(s.streak.best).toBe(2)
    expect(s.streak.lastTick).toBe('2026-07-11')
  })

  it('increments across a month boundary', () => {
    const s = mk({ current: 4, best: 4, lastTick: '2026-06-30' })
    tickDayForTest(s, '2026-07-01')
    expect(s.streak.current).toBe(5)
  })

  it('increments across a year boundary', () => {
    const s = mk({ current: 4, best: 4, lastTick: '2025-12-31' })
    tickDayForTest(s, '2026-01-01')
    expect(s.streak.current).toBe(5)
  })

  it('one missed day with one banked freeze: survives and consumes it', () => {
    const s = mk({ current: 5, best: 5, freezes: 1, lastTick: '2026-07-08' })
    tickDayForTest(s, '2026-07-10') // gap 2 → missed 1
    expect(s.streak.current).toBe(6)
    expect(s.streak.freezes).toBe(0)
    expect(s.streak.lastTick).toBe('2026-07-10')
  })

  it('two missed days with two banked freezes: survives, bank empty', () => {
    const s = mk({ current: 5, best: 5, freezes: 2, lastTick: '2026-07-07' })
    tickDayForTest(s, '2026-07-10') // gap 3 → missed 2
    expect(s.streak.current).toBe(6)
    expect(s.streak.freezes).toBe(0)
  })

  it('three missed days overwhelm a 2-freeze bank: reset to 1, best preserved', () => {
    const s = mk({ current: 12, best: 12, freezes: 2, lastTick: '2026-07-06' })
    tickDayForTest(s, '2026-07-10') // gap 4 → missed 3 > 2
    expect(s.streak.current).toBe(1)
    expect(s.streak.best).toBe(12)
    // unspent bank survives a reset — freezes were not consumed
    expect(s.streak.freezes).toBe(2)
  })

  it('earns a freeze at 7 and 14 consecutive days, capped at 2', () => {
    const s = mk()
    for (let d = 1; d <= 7; d++) tickDayForTest(s, jan(d))
    expect(s.streak.current).toBe(7)
    expect(s.streak.freezes).toBe(1)
    for (let d = 8; d <= 14; d++) tickDayForTest(s, jan(d))
    expect(s.streak.freezes).toBe(2)
    for (let d = 15; d <= 21; d++) tickDayForTest(s, jan(d))
    expect(s.streak.current).toBe(21)
    expect(s.streak.freezes).toBe(2) // cap
  })

  it('milestone tick at 7 emits exactly one T3', () => {
    const seen = catchCelebrations()
    const s = mk()
    for (let d = 1; d <= 7; d++) tickDayForTest(s, jan(d))
    const jackpots = seen.filter((c) => c.tier === 3)
    expect(jackpots).toHaveLength(1)
    expect(jackpots[0].title).toBe('7-day streak')
  })

  it('milestone at 30 emits a T3; day 8 does not', () => {
    const seen = catchCelebrations()
    const s = mk({ current: 7, best: 7, lastTick: jan(7) })
    tickDayForTest(s, jan(8))
    expect(seen.filter((c) => c.tier === 3)).toHaveLength(0)
    const s30 = mk({ current: 29, best: 29, lastTick: jan(1) })
    tickDayForTest(s30, jan(2))
    expect(seen.filter((c) => c.tier === 3)).toHaveLength(1)
    expect(seen[seen.length - 1].title).toBe('30-day streak')
  })

  it('mutates only the state it is given — module snapshot untouched', () => {
    const s = mk()
    tickDayForTest(s, '2026-07-10')
    expect(getSnapshot().streak.current).toBe(0)
    expect(getSnapshot().streak.lastTick).toBeNull()
  })
})

// ==========================================================================
// Day credit via 30 attempts (SPEC B5 hybrid rule)
// ==========================================================================

describe('day tick via 30 attempts', () => {
  it('29 attempts leave the day unticked; the 30th ticks it — correctness not required', () => {
    start()
    for (let i = 0; i < 29; i++) emit(cv(false))
    expect(getSnapshot().streak.lastTick).toBeNull()
    emit(cv(false))
    expect(getSnapshot().streak.lastTick).toBe(localDateStr())
    expect(getSnapshot().streak.current).toBe(1)
    expect(getSnapshot().xp).toBe(0) // showing up ticks the day; XP still needs correctness
  })

  it('attempts past 30 on the same day do not double-tick', () => {
    start()
    for (let i = 0; i < 35; i++) emit(cv(true))
    expect(getSnapshot().streak.current).toBe(1)
  })
})

// ==========================================================================
// completeDaily (SPEC B5)
// ==========================================================================

describe('completeDaily', () => {
  it('pays +20 XP, ticks the day, fires a T2', () => {
    const seen = catchCelebrations()
    completeDaily()
    expect(getSnapshot().xp).toBe(20)
    expect(getSnapshot().streak.lastTick).toBe(localDateStr())
    expect(getSnapshot().streak.current).toBe(1)
    expect(todayEntry().xp).toBe(20)
    expect(getSnapshot().lastDailyComplete).toBe(localDateStr())
    const daily = seen.filter((c) => c.title === 'Daily complete')
    expect(daily).toHaveLength(1)
    expect(daily[0].tier).toBe(2)
  })

  it('repeat completions the same day pay nothing and stay silent (B1.4 anti-farming)', () => {
    const seen = catchCelebrations()
    completeDaily()
    completeDaily()
    completeDaily()
    expect(getSnapshot().xp).toBe(20)
    expect(todayEntry().xp).toBe(20)
    expect(getSnapshot().streak.current).toBe(1) // day tick stays idempotent
    expect(seen.filter((c) => c.title === 'Daily complete')).toHaveLength(1)
  })

  it('the once-per-day gate survives a reload (persisted, not in-memory)', () => {
    completeDaily()
    loadRewards()
    const seen = catchCelebrations()
    completeDaily()
    expect(getSnapshot().xp).toBe(20)
    expect(seen).toHaveLength(0)
  })

  it('a day already ticked by 30 attempts still pays the first completion bonus', () => {
    start()
    for (let i = 0; i < 30; i++) emit(cv(false))
    expect(getSnapshot().streak.lastTick).toBe(localDateStr())
    expect(getSnapshot().xp).toBe(0)
    completeDaily() // gate must not key off streak.lastTick
    expect(getSnapshot().xp).toBe(20)
  })
})

// ==========================================================================
// recordCardValueAvg (SPEC B6 speed-delta baseline)
// ==========================================================================

describe('recordCardValueAvg', () => {
  it('first recorded average sets the card-value PB', () => {
    recordCardValueAvg(900)
    expect(getSnapshot().pbs.cardValueBestAvgMs).toBe(900)
  })

  it('min-merges — slower sessions never raise the best', () => {
    recordCardValueAvg(900)
    recordCardValueAvg(1200)
    expect(getSnapshot().pbs.cardValueBestAvgMs).toBe(900)
    recordCardValueAvg(750)
    expect(getSnapshot().pbs.cardValueBestAvgMs).toBe(750)
  })

  it('ignores non-finite and non-positive input', () => {
    recordCardValueAvg(Number.NaN)
    recordCardValueAvg(0)
    recordCardValueAvg(-5)
    expect(getSnapshot().pbs.cardValueBestAvgMs).toBeNull()
  })

  it('persists across reload', () => {
    recordCardValueAvg(1500)
    loadRewards()
    expect(getSnapshot().pbs.cardValueBestAvgMs).toBe(1500)
  })

  it('gives the recap speed delta a real writer (SPEC B6)', () => {
    recordCardValueAvg(1500) // yesterday's daily wrote the PB
    const recap = buildRecap(getSnapshot(), [1000], 0)
    expect(recap.speedDelta).toEqual({ text: '-0.5s vs best', good: true })
  })
})

// ==========================================================================
// levelPassed (SPEC B7 XP + celebration rules)
// ==========================================================================

describe('levelPassed', () => {
  it('first pass at 1★ pays 25 + 15 = 40', () => {
    levelPassed('values-20', { stars: 1, prevStars: 0, firstPass: true })
    expect(getSnapshot().xp).toBe(40)
    expect(todayEntry().xp).toBe(40)
  })

  it('first pass at 3★ banks all three stars: 70', () => {
    levelPassed('values-20', { stars: 3, prevStars: 0, firstPass: true })
    expect(getSnapshot().xp).toBe(70)
  })

  it('replay improving 1★ → 3★ pays only the star delta: 30', () => {
    levelPassed('values-20', { stars: 3, prevStars: 1, firstPass: false })
    expect(getSnapshot().xp).toBe(30)
  })

  it('repeat pass at the same stars pays nothing', () => {
    levelPassed('values-20', { stars: 3, prevStars: 3, firstPass: false })
    expect(getSnapshot().xp).toBe(0)
  })

  it('boss first pass at 2★ pays 100 + 30 = 130', () => {
    levelPassed('boss', { stars: 2, prevStars: 0, firstPass: true })
    expect(getSnapshot().xp).toBe(130)
  })

  it('celebrates T2 below 3★, T3 at 3★, T3 for the boss regardless', () => {
    const seen = catchCelebrations()
    levelPassed('values-20', { stars: 2, prevStars: 0, firstPass: true })
    expect(seen[seen.length - 1].tier).toBe(2)
    levelPassed('tc-10', { stars: 3, prevStars: 0, firstPass: true })
    expect(seen[seen.length - 1].tier).toBe(3)
    levelPassed('boss', { stars: 1, prevStars: 0, firstPass: true })
    expect(seen[seen.length - 1].tier).toBe(3)
  })

  it('ticks the day', () => {
    levelPassed('values-20', { stars: 1, prevStars: 0, firstPass: true })
    expect(getSnapshot().streak.lastTick).toBe(localDateStr())
  })
})

// ==========================================================================
// Celebration tiers from events (SPEC B4)
// ==========================================================================

describe('countCheck celebration tiers', () => {
  it('pen ≥ 0.75 and |TC| ≥ 3 → T3 Deep-shoe read (inclusive bounds)', () => {
    start()
    const seen = catchCelebrations()
    emit(check(true, { decks: 6, decksRemaining: 1.5, trueCount: 3 })) // pen exactly 0.75, TC exactly 3
    expect(seen[0].tier).toBe(3)
    expect(seen[0].title).toBe('Deep-shoe read')
  })

  it('negative TC deep in the shoe also jackpots', () => {
    start()
    const seen = catchCelebrations()
    emit(check(true, { decks: 6, decksRemaining: 1.2, trueCount: -3 }))
    expect(seen[0].tier).toBe(3)
  })

  it('pen > 0.5 alone → T2', () => {
    start()
    const seen = catchCelebrations()
    emit(check(true, { decks: 6, decksRemaining: 2, trueCount: 0 }))
    expect(seen[0].tier).toBe(2)
  })

  it('|TC| ≥ 2 alone (shallow shoe) → T2', () => {
    start()
    const seen = catchCelebrations()
    emit(check(true, { decks: 6, decksRemaining: 5, trueCount: -2 }))
    expect(seen[0].tier).toBe(2)
  })

  it('routine check → T1', () => {
    start()
    const seen = catchCelebrations()
    emit(check(true, { decks: 6, decksRemaining: 5, trueCount: 1 }))
    expect(seen[0].tier).toBe(1)
  })

  it('missing optional fields fall back to T1, never throw', () => {
    start()
    const seen = catchCelebrations()
    emit(check(true))
    expect(seen[0].tier).toBe(1)
  })

  it('wrong check celebrates nothing', () => {
    start()
    const seen = catchCelebrations()
    emit(check(false, { decks: 6, decksRemaining: 1, trueCount: 4 }))
    expect(seen).toHaveLength(0)
  })
})

describe('countdown celebrations + PB', () => {
  it('first correct finish records the PB baseline without a jackpot', () => {
    start()
    const seen = catchCelebrations()
    emit(cd(true, 100, 'slow'))
    expect(getSnapshot().pbs.countdownBestSeconds).toBe(100)
    expect(seen.filter((c) => c.tier === 3)).toHaveLength(0)
  })

  it('beating the stored PB → T3 and the PB updates', () => {
    start()
    const seen = catchCelebrations()
    emit(cd(true, 100, 'slow'))
    emit(cd(true, 90, 'slow'))
    const jackpots = seen.filter((c) => c.tier === 3)
    expect(jackpots).toHaveLength(1)
    expect(jackpots[0].title).toBe('Countdown PB')
    expect(getSnapshot().pbs.countdownBestSeconds).toBe(90)
  })

  it('fast finish that is not a PB → T2', () => {
    start()
    const seen = catchCelebrations()
    emit(cd(true, 90, 'slow'))
    emit(cd(true, 95, 'fast')) // slower than PB, but fast speed
    expect(seen[seen.length - 1].tier).toBe(2)
    expect(getSnapshot().pbs.countdownBestSeconds).toBe(90)
  })

  it('first-ever fast finish → T2, not a fake PB jackpot', () => {
    start()
    const seen = catchCelebrations()
    emit(cd(true, 120, 'fast'))
    expect(seen).toHaveLength(1)
    expect(seen[0].tier).toBe(2)
  })

  it('wrong finish: no celebration, PB untouched', () => {
    start()
    const seen = catchCelebrations()
    emit(cd(true, 100, 'slow'))
    emit(cd(false, 50, 'fast'))
    expect(seen.filter((c) => c.tier >= 2)).toHaveLength(0)
    expect(getSnapshot().pbs.countdownBestSeconds).toBe(100)
  })
})

describe('in-drill correct-streak milestones', () => {
  it('10 consecutive correct → T1 "10 in a row"; a miss resets the run', () => {
    start()
    const seen = catchCelebrations()
    for (let i = 0; i < 9; i++) emit(cv(true))
    emit(cv(false))
    for (let i = 0; i < 9; i++) emit(cv(true))
    expect(seen.filter((c) => c.title === '10 in a row')).toHaveLength(0)
    emit(cv(true)) // 10th consecutive after the miss
    const hits = seen.filter((c) => c.title === '10 in a row')
    expect(hits).toHaveLength(1)
    expect(hits[0].tier).toBe(1)
  })

  it('25 consecutive → both the 10 and 25 milestones, once each', () => {
    start()
    const seen = catchCelebrations()
    for (let i = 0; i < 25; i++) emit(tcAns(true))
    expect(seen.filter((c) => c.title === '10 in a row')).toHaveLength(1)
    expect(seen.filter((c) => c.title === '25 in a row')).toHaveLength(1)
  })

  it('runs are tracked per event type — 5 + 5 across types is not 10', () => {
    start()
    const seen = catchCelebrations()
    for (let i = 0; i < 5; i++) emit(cv(true))
    for (let i = 0; i < 5; i++) emit(tcAns(true))
    expect(seen.filter((c) => c.title === '10 in a row')).toHaveLength(0)
  })
})

describe('celebration flavor', () => {
  it('is always an integer 0–3 — visual variance only', () => {
    start()
    const seen = catchCelebrations()
    for (let i = 0; i < 12; i++) emit(check(true, { decks: 6, decksRemaining: 1, trueCount: 4 }))
    completeDaily()
    expect(seen.length).toBeGreaterThan(0)
    for (const c of seen) {
      expect(Number.isInteger(c.flavor)).toBe(true)
      expect(c.flavor).toBeGreaterThanOrEqual(0)
      expect(c.flavor).toBeLessThanOrEqual(3)
    }
  })
})

// ==========================================================================
// Daily history (SPEC B2/B6 source data)
// ==========================================================================

describe('dailyHistory', () => {
  it('creates one entry per active day with per-category counts and xp', () => {
    start()
    emit(cv(true))
    emit(cv(true))
    emit(cv(false))
    emit(tcAns(true))
    emit(tcAns(true))
    emit(tcAns(true))
    emit(check(true))
    emit(decision(true))
    emit(decision(true))
    emit(decision(false))
    const h = getSnapshot().dailyHistory
    expect(h).toHaveLength(1)
    const e = h[0]
    expect(e.date).toBe(localDateStr())
    expect(e.attempts).toBe(10)
    expect(e.correct).toBe(8)
    expect(e.xp).toBe(21) // 2·1 + 3·3 + 8 + 2·1
    expect(e.byCategory).toEqual({
      cardValues: { attempts: 3, correct: 2 },
      trueCount: { attempts: 3, correct: 3 },
      countChecks: { attempts: 1, correct: 1 },
      strategy: { attempts: 3, correct: 2 },
    })
  })

  it('countdownFinish earns XP but is not an attempt (no byCategory slot)', () => {
    start()
    emit(cd(true, 100, 'slow'))
    const e = todayEntry()
    expect(e.attempts).toBe(0)
    expect(e.xp).toBe(15)
  })

  it('trims to a rolling 30, newest last', () => {
    const entries = Array.from({ length: 30 }, (_, i) => seedEntry(jan(i + 1)))
    storage.store[KEY] = JSON.stringify({ ...mk(), dailyHistory: entries })
    loadRewards()
    expect(getSnapshot().dailyHistory).toHaveLength(30)
    start()
    emit(cv(true)) // today becomes entry 31 → oldest drops
    const h = getSnapshot().dailyHistory
    expect(h).toHaveLength(30)
    expect(h[0].date).toBe(jan(2))
    expect(h[h.length - 1].date).toBe(localDateStr())
  })

  it('a repeated calendar date reuses its entry — no duplicates after a clock set-back', () => {
    // Westward travel / clock set back: today was recorded, then an OLDER date
    // landed last. New events today must reuse the earlier entry (moved to the
    // end, newest last), not append a duplicate that shadows the recap's find().
    storage.store[KEY] = JSON.stringify({
      ...mk(),
      dailyHistory: [seedEntry(localDateStr()), seedEntry('2001-01-01')],
    })
    loadRewards()
    start()
    emit(cv(true))
    const h = getSnapshot().dailyHistory
    expect(h).toHaveLength(2)
    expect(h.filter((e) => e.date === localDateStr())).toHaveLength(1)
    const today = h[h.length - 1]
    expect(today.date).toBe(localDateStr()) // moved to the end — newest last
    expect(today.attempts).toBe(6) // seeded 5 + this event, on the SAME entry
    expect(today.xp).toBe(6)
    expect(h[0].date).toBe('2001-01-01')
  })

  it('bestMoment keeps the highest-tier celebration title of the day', () => {
    start()
    emit(check(true)) // T1
    expect(todayEntry().bestMoment).toBe('Count check ✓')
    emit(check(true, { decks: 6, decksRemaining: 1.2, trueCount: 4 })) // T3
    emit(check(true)) // T1 again — must not demote
    expect(todayEntry().bestMoment).toBe('Deep-shoe read')
  })
})

// ==========================================================================
// Persistence (SPEC A6)
// ==========================================================================

describe('persistence', () => {
  it('corrupt JSON → defaults, no throw', () => {
    storage.store[KEY] = '{definitely not json'
    const s = loadRewards()
    expect(s.xp).toBe(0)
    expect(s.streak).toEqual({ current: 0, best: 0, freezes: 0, lastTick: null })
    expect(s.dailyHistory).toEqual([])
    expect(s.pbs).toEqual({ countdownBestSeconds: null, cardValueBestAvgMs: null })
    expect(s.seenRanks).toEqual([])
    expect(s.lastDailyComplete).toBeNull()
  })

  it('unknown fields are ignored; defaults fill missing fields', () => {
    storage.store[KEY] = JSON.stringify({
      xp: 42,
      bogus: true,
      streak: { current: 3, best: 5, freezes: 1, lastTick: '2026-01-01', junk: 9 },
      pbs: { cardValueBestAvgMs: 850 },
      lastDailyComplete: '2026-01-01',
    })
    const s = loadRewards()
    expect(s.xp).toBe(42)
    expect(s.streak).toEqual({ current: 3, best: 5, freezes: 1, lastTick: '2026-01-01' })
    expect(s.pbs).toEqual({ countdownBestSeconds: null, cardValueBestAvgMs: 850 })
    expect(s.lastDailyComplete).toBe('2026-01-01')
    expect('bogus' in s).toBe(false)
    expect('junk' in s.streak).toBe(false)
  })

  it('malformed dailyHistory entries are dropped, valid ones kept', () => {
    storage.store[KEY] = JSON.stringify({
      dailyHistory: [seedEntry('2026-01-01'), 'nope', { attempts: 3 }, null],
    })
    const s = loadRewards()
    expect(s.dailyHistory).toHaveLength(1)
    expect(s.dailyHistory[0].date).toBe('2026-01-01')
  })

  it('round-trips through storage: reload reproduces the exact state', () => {
    start()
    emit(cv(true))
    emit(tcAns(true))
    emit(cd(true, 100, 'fast'))
    const before = getSnapshot()
    const after = loadRewards()
    expect(after).toEqual(before)
  })

  it('storage that throws on read/write → defaults in memory, engine keeps working', () => {
    installStorage({
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    })
    const s = loadRewards()
    expect(s.xp).toBe(0)
    start()
    let calls = 0
    cleanups.push(subscribeChanges(() => calls++))
    emit(cv(true))
    expect(getSnapshot().xp).toBe(1) // in-memory state advanced despite the failed write
    expect(calls).toBe(1) // change listeners still notified — write is a silent no-op
  })
})

// ==========================================================================
// React binding surface — snapshot stability + change notification
// ==========================================================================

describe('getSnapshot / subscribeChanges', () => {
  it('returns a stable ref between changes and a fresh ref after one', () => {
    start()
    const a = getSnapshot()
    expect(getSnapshot()).toBe(a)
    emit(cv(true))
    const b = getSnapshot()
    expect(b).not.toBe(a)
    expect(getSnapshot()).toBe(b)
  })

  it('notifies exactly once per recorded event; unrecorded events change nothing', () => {
    start()
    let calls = 0
    cleanups.push(subscribeChanges(() => calls++))
    const before = getSnapshot()
    emit(peek())
    expect(calls).toBe(0)
    expect(getSnapshot()).toBe(before)
    emit(cv(true))
    expect(calls).toBe(1)
  })

  it('loadRewards returns the same object getSnapshot serves', () => {
    expect(loadRewards()).toBe(getSnapshot())
  })
})

describe('startRewards teardown', () => {
  it('after teardown the engine stops observing', () => {
    const stop = startRewards()
    emit(cv(true))
    expect(getSnapshot().xp).toBe(1)
    stop()
    emit(cv(true))
    expect(getSnapshot().xp).toBe(1)
  })
})
