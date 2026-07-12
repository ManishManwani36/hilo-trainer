import { describe, expect, it } from 'vitest'
import type { TrainingEvent } from './events.ts'
import { createDailyTracker, type DailyProgress } from './daily.ts'

// No storage mock here on purpose: the daily tracker is pure in-memory state
// (SPEC B5) — persistence lives in rewards.ts, not this module.

// ---- synthetic event builders (campaign.test.ts idiom) --------------------

const cv = (correct: boolean, ms = 800): TrainingEvent => ({ type: 'cardValueAnswer', correct, ms })
const tc = (correct: boolean): TrainingEvent => ({ type: 'trueCountAnswer', correct })
const check = (correct: boolean): TrainingEvent => ({ type: 'countCheck', correct })
const peek = (): TrainingEvent => ({ type: 'peek' })
const decision = (followedBook: boolean): TrainingEvent => ({ type: 'strategyDecision', followedBook })
const settle = (decks: number): TrainingEvent => ({ type: 'handSettled', outcomes: ['win'], decks })
const cd = (
  correct: boolean,
  seconds: number,
  speed: 'tap' | 'slow' | 'medium' | 'fast' = 'tap',
): TrainingEvent => ({ type: 'countdownFinish', correct, seconds, speed })

/** Alternating correct/incorrect — proves attempts count, correctness doesn't. */
const mixed = (build: (correct: boolean) => TrainingEvent, n: number): TrainingEvent[] =>
  Array.from({ length: n }, (_, i) => build(i % 2 === 0))

function feed(events: TrainingEvent[]) {
  const tracker = createDailyTracker()
  for (const e of events) tracker.onEvent(e)
  return tracker
}

// ==========================================================================
// Segment A — warm-up (15 card-value attempts)
// ==========================================================================

describe('daily tracker — warm-up', () => {
  it('starts at warmup 0/15, not finished', () => {
    const t = createDailyTracker()
    expect(t.progress()).toEqual<DailyProgress>({ segment: 'warmup', done: 0, target: 15 })
    expect(t.finished()).toBe(false)
  })

  it('counts attempts regardless of correctness (7 mixed → 7/15)', () => {
    const t = feed(mixed(cv, 7))
    expect(t.progress()).toEqual({ segment: 'warmup', done: 7, target: 15 })
    expect(t.finished()).toBe(false)
  })

  it('advances to gauntlet at 15 attempts even when all are wrong', () => {
    const t = feed(Array.from({ length: 15 }, () => cv(false)))
    expect(t.progress()).toEqual({ segment: 'gauntlet', done: 0, target: 5 })
  })

  it('stays on warmup at 14 attempts', () => {
    const t = feed(mixed(cv, 14))
    expect(t.progress().segment).toBe('warmup')
    expect(t.progress().done).toBe(14)
  })

  it('ignores wrong-segment events during warmup', () => {
    const t = feed([tc(true), settle(6), check(true), decision(true), peek(), cd(true, 60), cv(true)])
    expect(t.progress()).toEqual({ segment: 'warmup', done: 1, target: 15 })
  })
})

// ==========================================================================
// Segment B — TC gauntlet (5 true-count attempts)
// ==========================================================================

describe('daily tracker — TC gauntlet', () => {
  const warmupDone = mixed(cv, 15)

  it('counts true-count attempts regardless of correctness', () => {
    const t = feed([...warmupDone, tc(false), tc(true), tc(false)])
    expect(t.progress()).toEqual({ segment: 'gauntlet', done: 3, target: 5 })
    expect(t.finished()).toBe(false)
  })

  it('advances to table at 5 attempts', () => {
    const t = feed([...warmupDone, ...mixed(tc, 5)])
    expect(t.progress()).toEqual({ segment: 'table', done: 0, target: 4 })
  })

  it('ignores card values and hands during the gauntlet', () => {
    const t = feed([...warmupDone, cv(true), settle(6), tc(true)])
    expect(t.progress()).toEqual({ segment: 'gauntlet', done: 1, target: 5 })
  })
})

// ==========================================================================
// Segment C — table time (4 settled hands)
// ==========================================================================

describe('daily tracker — table time', () => {
  const toTable = [...mixed(cv, 15), ...mixed(tc, 5)]

  it('counts settled hands', () => {
    const t = feed([...toTable, settle(6), settle(6)])
    expect(t.progress()).toEqual({ segment: 'table', done: 2, target: 4 })
    expect(t.finished()).toBe(false)
  })

  it('the mid-play count check and decisions do not advance the segment', () => {
    // the standard every-3rd-hand check lands during table time — only settles count
    const t = feed([...toTable, decision(true), settle(6), decision(false), settle(6), check(true), settle(6)])
    expect(t.progress()).toEqual({ segment: 'table', done: 3, target: 4 })
  })

  it('finishes at 4 settled hands', () => {
    const t = feed([...toTable, settle(6), settle(6), settle(6), settle(6)])
    expect(t.finished()).toBe(true)
    expect(t.progress()).toEqual({ segment: 'table', done: 4, target: 4 })
  })
})

// ==========================================================================
// Whole recipe
// ==========================================================================

describe('daily tracker — full run', () => {
  it('runs warmup → gauntlet → table → finished on a realistic stream', () => {
    const t = createDailyTracker()
    for (const e of mixed(cv, 15)) t.onEvent(e)
    expect(t.progress().segment).toBe('gauntlet')
    for (const e of mixed(tc, 5)) t.onEvent(e)
    expect(t.progress().segment).toBe('table')
    for (let hand = 0; hand < 4; hand++) {
      t.onEvent(decision(true))
      if (hand === 2) t.onEvent(check(true)) // every-3rd-hand check
      t.onEvent(settle(6))
    }
    expect(t.finished()).toBe(true)
  })

  it('ignores events once finished — no drift past 4/4', () => {
    const t = feed([...mixed(cv, 15), ...mixed(tc, 5), settle(6), settle(6), settle(6), settle(6)])
    expect(t.finished()).toBe(true)
    t.onEvent(settle(6))
    t.onEvent(cv(true))
    t.onEvent(tc(true))
    expect(t.progress()).toEqual({ segment: 'table', done: 4, target: 4 })
    expect(t.finished()).toBe(true)
  })

  it('quit mid-way: an abandoned tracker never reads finished, restart is fresh (B10)', () => {
    // quit is "stop feeding events" — the tracker itself has no quit API and
    // must not misreport a partial run as complete (no completeDaily credit).
    const abandoned = feed([...mixed(cv, 15), tc(true), tc(false)]) // quit in the gauntlet
    expect(abandoned.finished()).toBe(false)
    expect(abandoned.progress()).toEqual({ segment: 'gauntlet', done: 2, target: 5 })
    // tomorrow's attempt starts over from warm-up, unaffected by the abandoned run
    const retry = createDailyTracker()
    expect(retry.progress()).toEqual({ segment: 'warmup', done: 0, target: 15 })
  })

  it('each createDailyTracker() call is independent state', () => {
    const a = feed(mixed(cv, 15))
    const b = createDailyTracker()
    expect(a.progress().segment).toBe('gauntlet')
    expect(b.progress()).toEqual({ segment: 'warmup', done: 0, target: 15 })
  })
})
