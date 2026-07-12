import { describe, expect, it } from 'vitest'
import { buildRecap } from './recap.ts'
import { localDateStr, type DailyEntry, type RewardsState } from './rewards.ts'

// buildRecap is pure — construct snapshots directly, no storage or engine needed.

type ByCategory = DailyEntry['byCategory']
type Cat = keyof ByCategory

function byCategory(overrides: Partial<Record<Cat, { attempts: number; correct: number }>> = {}): ByCategory {
  return {
    cardValues: { attempts: 0, correct: 0 },
    trueCount: { attempts: 0, correct: 0 },
    countChecks: { attempts: 0, correct: 0 },
    strategy: { attempts: 0, correct: 0 },
    ...overrides,
  }
}

function entry(date: string, overrides: Partial<DailyEntry> = {}): DailyEntry {
  return {
    date,
    attempts: 0,
    correct: 0,
    xp: 0,
    byCategory: byCategory(),
    bestMoment: null,
    ...overrides,
  }
}

function snapshot(overrides: Partial<RewardsState> = {}): RewardsState {
  return {
    xp: 0,
    streak: { current: 0, best: 0, freezes: 0, lastTick: null },
    dailyHistory: [],
    pbs: { countdownBestSeconds: null, cardValueBestAvgMs: null },
    seenRanks: [],
    lastDailyComplete: null,
    ...overrides,
  }
}

const today = localDateStr()

/** Prior entry with a cardValues accuracy of correct/attempts, dated before today. */
function priorCardValues(n: number, correct: number, attempts: number): DailyEntry {
  return entry(`2000-01-${String(n).padStart(2, '0')}`, {
    attempts,
    correct,
    byCategory: byCategory({ cardValues: { attempts, correct } }),
  })
}

describe('recap — today rows', () => {
  it('renders a row per category with attempts, formatted correct/attempts · pct', () => {
    const snap = snapshot({
      dailyHistory: [
        entry(today, {
          byCategory: byCategory({
            cardValues: { attempts: 15, correct: 12 },
            trueCount: { attempts: 5, correct: 5 },
          }),
        }),
      ],
    })
    const recap = buildRecap(snap, [], 0)
    expect(recap.rows.map((r) => r.label)).toEqual(['Card values', 'True count'])
    expect(recap.rows[0].value).toBe('12/15 · 80%')
    expect(recap.rows[1].value).toBe('5/5 · 100%')
  })

  it('skips categories with zero attempts today', () => {
    const snap = snapshot({ dailyHistory: [entry(today)] })
    expect(buildRecap(snap, [], 0).rows).toEqual([])
  })

  it('handles a missing today entry (no rows, xpToday 0, no bestMoment)', () => {
    const recap = buildRecap(snapshot(), [], 0)
    expect(recap.rows).toEqual([])
    expect(recap.xpToday).toBe(0)
    expect(recap.bestMoment).toBeNull()
  })
})

describe('recap — baseline deltas (SPEC B6 hide rule)', () => {
  const todayEntry = entry(today, {
    byCategory: byCategory({ cardValues: { attempts: 10, correct: 9 } }),
  })

  it('hides deltas with 0 prior entries', () => {
    const snap = snapshot({ dailyHistory: [todayEntry] })
    expect(buildRecap(snap, [], 0).rows[0].delta).toBeNull()
  })

  it('hides deltas with 2 prior entries (< 3 rule, no fake baselines)', () => {
    const snap = snapshot({
      dailyHistory: [priorCardValues(1, 8, 10), priorCardValues(2, 8, 10), todayEntry],
    })
    expect(buildRecap(snap, [], 0).rows[0].delta).toBeNull()
  })

  it('shows deltas at exactly 3 prior entries', () => {
    const snap = snapshot({
      dailyHistory: [
        priorCardValues(1, 8, 10),
        priorCardValues(2, 8, 10),
        priorCardValues(3, 8, 10),
        todayEntry,
      ],
    })
    // baseline 80%, today 90% → +10%, good
    expect(buildRecap(snap, [], 0).rows[0].delta).toEqual({ text: '+10%', good: true })
  })

  it('today entry does not count toward the 3-prior threshold', () => {
    // 2 priors + today = 3 history entries, but only 2 priors → hidden
    const snap = snapshot({
      dailyHistory: [priorCardValues(1, 8, 10), priorCardValues(2, 8, 10), todayEntry],
    })
    expect(buildRecap(snap, [], 0).rows[0].delta).toBeNull()
  })

  it('baseline is the mean over the last <=7 prior entries only', () => {
    // 9 priors: first two at 0%, last seven at 80% — window must skip the 0% pair
    const priors = [
      priorCardValues(1, 0, 10),
      priorCardValues(2, 0, 10),
      ...[3, 4, 5, 6, 7, 8, 9].map((n) => priorCardValues(n, 8, 10)),
    ]
    const snap = snapshot({ dailyHistory: [...priors, todayEntry] })
    expect(buildRecap(snap, [], 0).rows[0].delta).toEqual({ text: '+10%', good: true })
  })

  it('prior entries without attempts in the category are excluded from its baseline', () => {
    const noCardValues = [1, 2, 3].map((n) =>
      entry(`2000-02-0${n}`, {
        attempts: 5,
        correct: 5,
        byCategory: byCategory({ trueCount: { attempts: 5, correct: 5 } }),
      }),
    )
    // 3 priors exist (deltas unlocked) but none sampled cardValues → delta null for it
    const snap = snapshot({ dailyHistory: [...noCardValues, todayEntry] })
    expect(buildRecap(snap, [], 0).rows[0].delta).toBeNull()
  })

  it('negative delta renders without plus sign and good=false', () => {
    const snap = snapshot({
      dailyHistory: [
        priorCardValues(1, 10, 10),
        priorCardValues(2, 10, 10),
        priorCardValues(3, 10, 10),
        todayEntry, // 90% vs 100% baseline
      ],
    })
    expect(buildRecap(snap, [], 0).rows[0].delta).toEqual({ text: '-10%', good: false })
  })

  it('zero delta renders as +0% and counts as good', () => {
    const snap = snapshot({
      dailyHistory: [
        priorCardValues(1, 9, 10),
        priorCardValues(2, 9, 10),
        priorCardValues(3, 9, 10),
        todayEntry,
      ],
    })
    expect(buildRecap(snap, [], 0).rows[0].delta).toEqual({ text: '+0%', good: true })
  })
})

describe('recap — card-value speed', () => {
  it('avgMs is the mean of warm-up samples; null when empty', () => {
    expect(buildRecap(snapshot(), [1000, 2000, 3000], 0).avgMs).toBe(2000)
    expect(buildRecap(snapshot(), [], 0).avgMs).toBeNull()
  })

  it('speed delta hidden when no card-value PB is stored', () => {
    const recap = buildRecap(snapshot(), [1000], 0)
    expect(recap.speedDelta).toBeNull()
  })

  it('speed delta hidden when there are no warm-up samples even with a PB', () => {
    const snap = snapshot({ pbs: { countdownBestSeconds: null, cardValueBestAvgMs: 1200 } })
    expect(buildRecap(snap, [], 0).speedDelta).toBeNull()
  })

  it('faster than best → negative seconds, good', () => {
    const snap = snapshot({ pbs: { countdownBestSeconds: null, cardValueBestAvgMs: 1500 } })
    expect(buildRecap(snap, [1000], 0).speedDelta).toEqual({ text: '-0.5s vs best', good: true })
  })

  it('slower than best → +seconds, not good', () => {
    const snap = snapshot({ pbs: { countdownBestSeconds: null, cardValueBestAvgMs: 1000 } })
    expect(buildRecap(snap, [2200], 0).speedDelta).toEqual({ text: '+1.2s vs best', good: false })
  })

  it('exactly matching the best counts as good', () => {
    const snap = snapshot({ pbs: { countdownBestSeconds: null, cardValueBestAvgMs: 1000 } })
    expect(buildRecap(snap, [1000], 0).speedDelta).toEqual({ text: '0.0s vs best', good: true })
  })
})

describe('recap — summary fields', () => {
  it('xpToday and bestMoment come from the today entry', () => {
    const snap = snapshot({
      dailyHistory: [entry(today, { xp: 85, bestMoment: 'Deep-shoe read' })],
    })
    const recap = buildRecap(snap, [], 0)
    expect(recap.xpToday).toBe(85)
    expect(recap.bestMoment).toBe('Deep-shoe read')
  })

  it('streakCurrent mirrors the snapshot', () => {
    const snap = snapshot({ streak: { current: 12, best: 12, freezes: 1, lastTick: today } })
    expect(buildRecap(snap, [], 0).streakCurrent).toBe(12)
  })

  it('freezeEarned is true only when freezes grew past the at-mount count', () => {
    const snap = snapshot({ streak: { current: 7, best: 7, freezes: 1, lastTick: today } })
    expect(buildRecap(snap, [], 0).freezeEarned).toBe(true)
    expect(buildRecap(snap, [], 1).freezeEarned).toBe(false)
    expect(buildRecap(snap, [], 2).freezeEarned).toBe(false) // spent freezes never read as earned
  })
})
