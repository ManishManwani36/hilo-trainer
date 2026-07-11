import { describe, expect, it, beforeEach } from 'vitest'
import type { TrainingEvent } from './events.ts'
import {
  LEVELS,
  createEvaluator,
  loadCampaign,
  completeLevel,
  recordStars,
  bestStars,
  type Level,
} from './campaign.ts'

const KEY = 'truecount:campaign:v1'

// In-memory localStorage stub — plain object, no jsdom (mirrors stats.test.ts).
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
const tc = (correct: boolean): TrainingEvent => ({ type: 'trueCountAnswer', correct })
const check = (correct: boolean): TrainingEvent => ({ type: 'countCheck', correct })
const peek = (): TrainingEvent => ({ type: 'peek' })
const decision = (followedBook: boolean): TrainingEvent => ({ type: 'strategyDecision', followedBook })
const settle = (decks: number): TrainingEvent => ({ type: 'handSettled', outcomes: ['win'], decks })

function level(id: string): Level {
  const l = LEVELS.find((lv) => lv.id === id)
  if (!l) throw new Error(`no such level: ${id}`)
  return l
}

function feed(id: string, events: TrainingEvent[]) {
  const ev = createEvaluator(level(id))
  for (const e of events) ev.onEvent(e)
  return ev
}

// ==========================================================================
// Level table
// ==========================================================================

describe('LEVELS', () => {
  it('has all 10 levels in the exact contract order', () => {
    expect(LEVELS.map((l) => l.id)).toEqual([
      'values-20',
      'values-speed',
      'countdown-tap',
      'countdown-90',
      'tc-10',
      'play-1-deck',
      'play-strategy',
      'countdown-60',
      'play-6-deck',
      'boss',
    ])
  })

  it('numbers levels 1..10 matching array order', () => {
    LEVELS.forEach((l, i) => expect(l.n).toBe(i + 1))
  })

  it('every level has a mode, a goal, a title and a brief', () => {
    for (const l of LEVELS) {
      expect(['card-values', 'countdown', 'true-count', 'play']).toContain(l.mode)
      expect(l.goal.length).toBeGreaterThan(0)
      expect(l.title.length).toBeGreaterThan(0)
      expect(l.brief.length).toBeGreaterThan(0)
    }
  })

  it('carries the deck/speed config the campaign needs to plumb', () => {
    expect(level('countdown-tap').config?.speed).toBe('tap')
    expect(level('play-1-deck').config?.decks).toBe(1)
    expect(level('play-strategy').config?.decks).toBe(2)
    expect(level('play-6-deck').config?.decks).toBe(6)
    expect(level('boss').config?.decks).toBe(6)
  })

  it('level ids are unique', () => {
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length)
  })
})

// ==========================================================================
// Evaluators — one describe per level: pass, fail (where defined), reset
// ==========================================================================

describe('values-20 evaluator', () => {
  it('stays active before 20 answers', () => {
    const ev = feed('values-20', Array.from({ length: 19 }, () => cv(true)))
    expect(ev.status().state).toBe('active')
    expect(ev.status().progress).toBe('19/20 · 100%')
  })

  it('passes at 20 answers with exactly 90% (18/20)', () => {
    const stream = [...Array.from({ length: 18 }, () => cv(true)), cv(false), cv(false)]
    const ev = feed('values-20', stream)
    expect(ev.status().state).toBe('passed')
    expect(ev.status().progress).toBe('20/20 · 90%')
  })

  it('fails at 20 answers below 90% (17/20 = 85%)', () => {
    const stream = [...Array.from({ length: 17 }, () => cv(true)), cv(false), cv(false), cv(false)]
    const ev = feed('values-20', stream)
    expect(ev.status().state).toBe('failed')
    expect(ev.status().progress).toBe('20/20 · 85%')
  })

  it('ignores events once decided (no drift past 20)', () => {
    const ev = feed('values-20', Array.from({ length: 20 }, () => cv(true)))
    expect(ev.status().state).toBe('passed')
    ev.onEvent(cv(false))
    ev.onEvent(cv(false))
    expect(ev.status().state).toBe('passed')
    expect(ev.status().progress).toBe('20/20 · 100%')
  })

  it('reset restarts the attempt', () => {
    const ev = feed('values-20', Array.from({ length: 20 }, () => cv(false)))
    expect(ev.status().state).toBe('failed')
    ev.reset()
    expect(ev.status().state).toBe('active')
    expect(ev.status().progress).toBe('0/20 · 0%')
    for (let i = 0; i < 20; i++) ev.onEvent(cv(true))
    expect(ev.status().state).toBe('passed')
  })

  it('ignores unrelated event types', () => {
    const ev = feed('values-20', [tc(true), peek(), settle(1), cv(true)])
    expect(ev.status().progress).toBe('1/20 · 100%')
  })
})

describe('values-speed evaluator', () => {
  it('passes at 30 answers with ≥90% and avg ≤ 1.5s', () => {
    const stream = [...Array.from({ length: 27 }, () => cv(true, 1000)), ...Array.from({ length: 3 }, () => cv(false, 1000))]
    const ev = feed('values-speed', stream)
    expect(ev.status().state).toBe('passed')
    expect(ev.status().progress).toBe('30/30 · 90% · 1.0s')
  })

  it('fails when accuracy is fine but too slow (avg > 1.5s)', () => {
    const ev = feed('values-speed', Array.from({ length: 30 }, () => cv(true, 2000)))
    expect(ev.status().state).toBe('failed')
    expect(ev.status().progress).toBe('30/30 · 100% · 2.0s')
  })

  it('fails when fast enough but below the accuracy floor', () => {
    const stream = [...Array.from({ length: 26 }, () => cv(true, 500)), ...Array.from({ length: 4 }, () => cv(false, 500))]
    const ev = feed('values-speed', stream)
    expect(ev.status().state).toBe('failed') // 26/30 ≈ 86.7%
  })

  it('passes when avg is exactly the 1.5s cap (boundary inclusive)', () => {
    const ev = feed('values-speed', Array.from({ length: 30 }, () => cv(true, 1500)))
    expect(ev.status().state).toBe('passed')
    expect(ev.status().progress).toBe('30/30 · 100% · 1.5s')
  })

  it('fails just past the 1.5s cap', () => {
    const ev = feed('values-speed', Array.from({ length: 30 }, () => cv(true, 1501)))
    expect(ev.status().state).toBe('failed')
  })

  it('reset restarts the attempt', () => {
    const ev = feed('values-speed', Array.from({ length: 30 }, () => cv(true, 2000)))
    expect(ev.status().state).toBe('failed')
    ev.reset()
    expect(ev.status().state).toBe('active')
    for (let i = 0; i < 30; i++) ev.onEvent(cv(true, 1000))
    expect(ev.status().state).toBe('passed')
  })
})

describe('countdown-tap evaluator', () => {
  it('passes on a correct finish (any time, since no clock)', () => {
    const ev = feed('countdown-tap', [cd(true, 240)])
    expect(ev.status().state).toBe('passed')
    expect(ev.status().progress).toBe('✓ 240s')
  })

  it('fails on a miscount', () => {
    const ev = feed('countdown-tap', [cd(false, 30)])
    expect(ev.status().state).toBe('failed')
    expect(ev.status().progress).toBe('✗ miscount')
  })

  it('reset restarts the attempt', () => {
    const ev = feed('countdown-tap', [cd(false, 30)])
    expect(ev.status().state).toBe('failed')
    ev.reset()
    expect(ev.status().state).toBe('active')
    expect(ev.status().progress).toBe('Counting…')
    ev.onEvent(cd(true, 42))
    expect(ev.status().state).toBe('passed')
  })
})

describe('countdown-90 evaluator', () => {
  it('passes when correct and within 90s (boundary inclusive)', () => {
    const ev = feed('countdown-90', [cd(true, 90, 'medium')])
    expect(ev.status().state).toBe('passed')
    expect(ev.status().progress).toBe('✓ 90s')
  })

  it('fails when correct but over time', () => {
    const ev = feed('countdown-90', [cd(true, 91, 'slow')])
    expect(ev.status().state).toBe('failed')
    expect(ev.status().progress).toBe('✗ 91s')
  })

  it('fails on a miscount even under time', () => {
    const ev = feed('countdown-90', [cd(false, 40)])
    expect(ev.status().state).toBe('failed')
    expect(ev.status().progress).toBe('✗ miscount')
  })

  it('reset restarts the attempt', () => {
    const ev = feed('countdown-90', [cd(true, 120)])
    expect(ev.status().state).toBe('failed')
    ev.reset()
    expect(ev.status().state).toBe('active')
    ev.onEvent(cd(true, 80))
    expect(ev.status().state).toBe('passed')
  })
})

describe('countdown-60 evaluator', () => {
  it('passes when correct and within 60s', () => {
    const ev = feed('countdown-60', [cd(true, 59)])
    expect(ev.status().state).toBe('passed')
  })

  it('fails at 61s (90s would have passed — proves the tighter bound)', () => {
    const ev = feed('countdown-60', [cd(true, 61)])
    expect(ev.status().state).toBe('failed')
    expect(ev.status().progress).toBe('✗ 61s')
  })

  it('reset restarts the attempt', () => {
    const ev = feed('countdown-60', [cd(true, 75)])
    expect(ev.status().state).toBe('failed')
    ev.reset()
    ev.onEvent(cd(true, 50))
    expect(ev.status().state).toBe('passed')
  })
})

describe('tc-10 evaluator', () => {
  it('passes on 10 correct in a row', () => {
    const ev = feed('tc-10', Array.from({ length: 10 }, () => tc(true)))
    expect(ev.status().state).toBe('passed')
    expect(ev.status().progress).toBe('10/10 streak')
  })

  it('a miss resets the streak but never fails the level', () => {
    const ev = feed('tc-10', [tc(true), tc(true), tc(true), tc(false)])
    expect(ev.status().state).toBe('active')
    expect(ev.status().progress).toBe('0/10 streak')
    // still passable after the reset
    for (let i = 0; i < 10; i++) ev.onEvent(tc(true))
    expect(ev.status().state).toBe('passed')
  })

  it('a broken streak needs a fresh run of 10', () => {
    const ev = createEvaluator(level('tc-10'))
    for (let i = 0; i < 9; i++) ev.onEvent(tc(true))
    expect(ev.status().progress).toBe('9/10 streak')
    ev.onEvent(tc(false)) // miss on the brink
    expect(ev.status().progress).toBe('0/10 streak')
    for (let i = 0; i < 9; i++) ev.onEvent(tc(true))
    expect(ev.status().state).toBe('active') // only 9 again
    ev.onEvent(tc(true))
    expect(ev.status().state).toBe('passed')
  })

  it('reset restarts the streak', () => {
    const ev = feed('tc-10', Array.from({ length: 10 }, () => tc(true)))
    expect(ev.status().state).toBe('passed')
    ev.reset()
    expect(ev.status().state).toBe('active')
    expect(ev.status().progress).toBe('0/10 streak')
  })
})

describe('play-1-deck evaluator', () => {
  it('passes on 3 correct count checks with no peeks', () => {
    const ev = feed('play-1-deck', [settle(1), check(true), settle(1), check(true), check(true)])
    expect(ev.status().state).toBe('passed')
    expect(ev.status().progress).toBe('3/3 checks')
  })

  it('tolerates an incorrect check — it just does not advance', () => {
    const ev = feed('play-1-deck', [check(true), check(false), check(true), check(true)])
    expect(ev.status().state).toBe('passed')
  })

  it('a peek fails the attempt immediately', () => {
    const ev = feed('play-1-deck', [check(true), check(true), peek(), check(true)])
    expect(ev.status().state).toBe('failed')
    expect(ev.status().progress).toBe('✗ peeked')
  })

  it('reset restarts the attempt', () => {
    const ev = feed('play-1-deck', [check(true), peek()])
    expect(ev.status().state).toBe('failed')
    ev.reset()
    expect(ev.status().state).toBe('active')
    expect(ev.status().progress).toBe('0/3 checks')
    ev.onEvent(check(true))
    ev.onEvent(check(true))
    ev.onEvent(check(true))
    expect(ev.status().state).toBe('passed')
  })
})

describe('play-6-deck evaluator', () => {
  it('passes on 5 correct count checks with no peeks', () => {
    const ev = feed('play-6-deck', Array.from({ length: 5 }, () => check(true)))
    expect(ev.status().state).toBe('passed')
    expect(ev.status().progress).toBe('5/5 checks')
  })

  it('still active at 4 correct checks', () => {
    const ev = feed('play-6-deck', Array.from({ length: 4 }, () => check(true)))
    expect(ev.status().state).toBe('active')
    expect(ev.status().progress).toBe('4/5 checks')
  })

  it('a peek fails the attempt', () => {
    const ev = feed('play-6-deck', [check(true), check(true), check(true), check(true), peek()])
    expect(ev.status().state).toBe('failed')
    expect(ev.status().progress).toBe('✗ peeked')
  })

  it('reset restarts the attempt', () => {
    const ev = feed('play-6-deck', [check(true), peek()])
    expect(ev.status().state).toBe('failed')
    ev.reset()
    for (let i = 0; i < 5; i++) ev.onEvent(check(true))
    expect(ev.status().state).toBe('passed')
  })
})

describe('play-strategy evaluator', () => {
  it('passes on 10 settled hands with only by-the-book decisions', () => {
    const stream: TrainingEvent[] = []
    for (let i = 0; i < 10; i++) {
      stream.push(decision(true), decision(true), settle(2))
    }
    const ev = feed('play-strategy', stream)
    expect(ev.status().state).toBe('passed')
    expect(ev.status().progress).toBe('10/10 hands')
  })

  it('a single off-book decision fails the attempt immediately', () => {
    const ev = feed('play-strategy', [settle(2), decision(true), decision(false), settle(2)])
    expect(ev.status().state).toBe('failed')
    expect(ev.status().progress).toBe('✗ off-book')
  })

  it('stays active partway through a clean run', () => {
    const stream: TrainingEvent[] = []
    for (let i = 0; i < 6; i++) stream.push(decision(true), settle(2))
    const ev = feed('play-strategy', stream)
    expect(ev.status().state).toBe('active')
    expect(ev.status().progress).toBe('6/10 hands')
  })

  it('reset restarts the attempt', () => {
    const ev = feed('play-strategy', [decision(false)])
    expect(ev.status().state).toBe('failed')
    ev.reset()
    expect(ev.status().state).toBe('active')
    expect(ev.status().progress).toBe('0/10 hands')
    for (let i = 0; i < 10; i++) {
      ev.onEvent(decision(true))
      ev.onEvent(settle(2))
    }
    expect(ev.status().state).toBe('passed')
  })
})

describe('boss evaluator', () => {
  function cleanBossRun(hands: number, offBookAt: number[] = []): TrainingEvent[] {
    const stream: TrainingEvent[] = []
    for (let i = 0; i < hands; i++) {
      stream.push(decision(!offBookAt.includes(i)))
      if (i % 3 === 2) stream.push(check(true)) // a correct check every 3rd hand
      stream.push(settle(6))
    }
    return stream
  }

  it('passes on 20 hands, all book, every check correct, no peeks', () => {
    const ev = feed('boss', cleanBossRun(20))
    expect(ev.status().state).toBe('passed')
    expect(ev.status().progress).toBe('20/20 · 100% book')
  })

  it('passes at exactly 95% book decisions (19/20 followed)', () => {
    // 20 decisions, one off-book → 95%.
    const ev = feed('boss', cleanBossRun(20, [7]))
    expect(ev.status().state).toBe('passed')
    expect(ev.status().progress).toBe('20/20 · 95% book')
  })

  it('fails below 95% book decisions (18/20 = 90%) at the 20th hand', () => {
    const ev = feed('boss', cleanBossRun(20, [4, 11]))
    expect(ev.status().state).toBe('failed')
    expect(ev.status().progress).toBe('✗ 90% book')
  })

  it('a peek fails immediately', () => {
    const ev = feed('boss', [...cleanBossRun(3), peek(), settle(6)])
    expect(ev.status().state).toBe('failed')
    expect(ev.status().progress).toBe('✗ peeked')
  })

  it('a wrong count check fails immediately', () => {
    const ev = feed('boss', [decision(true), settle(6), check(false)])
    expect(ev.status().state).toBe('failed')
    expect(ev.status().progress).toBe('✗ missed check')
  })

  it('stays active before 20 hands even with book errors (floor judged at the end)', () => {
    const ev = feed('boss', cleanBossRun(10, [1, 2, 3, 4]))
    expect(ev.status().state).toBe('active')
    expect(ev.status().progress).toBe('10/20 · 60% book')
  })

  it('reset restarts the attempt', () => {
    const ev = feed('boss', [peek()])
    expect(ev.status().state).toBe('failed')
    ev.reset()
    expect(ev.status().state).toBe('active')
    expect(ev.status().progress).toBe('0/20 · — book')
    const after = createEvaluator(level('boss'))
    for (const e of cleanBossRun(20)) after.onEvent(e)
    // sanity: reset evaluator can pass on a fresh clean run
    for (const e of cleanBossRun(20)) ev.onEvent(e)
    expect(ev.status().state).toBe('passed')
  })
})

describe('createEvaluator', () => {
  it('returns an inert (never-resolving) evaluator for an unknown level id', () => {
    const ev = createEvaluator({ id: 'nope', n: 99, title: 'x', brief: 'x', mode: 'play', goal: 'x' })
    ev.onEvent(peek())
    ev.onEvent(settle(6))
    expect(ev.status().state).toBe('active')
  })
})

// ==========================================================================
// Persistence (SPEC A6)
// ==========================================================================

describe('campaign persistence', () => {
  let mock: ReturnType<typeof createMockStorage>

  beforeEach(() => {
    mock = createMockStorage()
    installStorage(mock)
  })

  it('loadCampaign returns empty progress when nothing is stored', () => {
    expect(loadCampaign()).toEqual({ completed: [] })
  })

  it('loadCampaign reads back completed levels', () => {
    mock.setItem(KEY, JSON.stringify({ completed: ['values-20', 'values-speed'] }))
    expect(loadCampaign().completed).toEqual(['values-20', 'values-speed'])
  })

  it('loadCampaign falls back to empty on corrupt JSON, without throwing', () => {
    mock.setItem(KEY, '{ this is not: valid json ]')
    expect(loadCampaign()).toEqual({ completed: [] })
  })

  it('loadCampaign drops non-string entries and non-array shapes', () => {
    mock.setItem(KEY, JSON.stringify({ completed: ['ok', 3, null, { x: 1 }, 'boss'] }))
    expect(loadCampaign().completed).toEqual(['ok', 'boss'])

    mock.setItem(KEY, JSON.stringify({ completed: 'not-an-array' }))
    expect(loadCampaign().completed).toEqual([])

    mock.setItem(KEY, JSON.stringify({ nonsense: true }))
    expect(loadCampaign().completed).toEqual([])
  })

  it('loadCampaign survives localStorage being unavailable', () => {
    installStorage(undefined)
    expect(loadCampaign()).toEqual({ completed: [] })
  })

  it('completeLevel persists a newly-cleared level', () => {
    completeLevel('values-20')
    expect(JSON.parse(mock.store[KEY])).toEqual({ completed: ['values-20'] })
    expect(loadCampaign().completed).toEqual(['values-20'])
  })

  it('completeLevel is idempotent — no duplicate, no growth', () => {
    completeLevel('values-20')
    completeLevel('values-20')
    completeLevel('values-20')
    expect(loadCampaign().completed).toEqual(['values-20'])
  })

  it('completeLevel appends distinct levels in order', () => {
    completeLevel('values-20')
    completeLevel('values-speed')
    completeLevel('countdown-tap')
    completeLevel('values-speed') // idempotent re-complete mid-stream
    expect(loadCampaign().completed).toEqual(['values-20', 'values-speed', 'countdown-tap'])
  })

  it('completeLevel is a silent no-op when storage is unavailable', () => {
    installStorage(undefined)
    expect(() => completeLevel('boss')).not.toThrow()
  })

  it('completeLevel swallows setItem quota errors', () => {
    installStorage({
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    })
    expect(() => completeLevel('boss')).not.toThrow()
  })
})

// ==========================================================================
// Star ratings (SPEC B7) — result() per evaluator, at every star boundary
// ==========================================================================

// Star-stream builders: N followed / N off-book decisions, N correct checks.
const decisions = (followed: number, off: number): TrainingEvent[] => [
  ...Array.from({ length: followed }, () => decision(true)),
  ...Array.from({ length: off }, () => decision(false)),
]
const checks = (n: number) => Array.from({ length: n }, () => check(true))

describe('values-20 stars', () => {
  it('result() is null while active', () => {
    const ev = feed('values-20', Array.from({ length: 19 }, () => cv(true)))
    expect(ev.result()).toBeNull()
  })

  it('result() is null when failed', () => {
    const stream = [...Array.from({ length: 17 }, () => cv(true)), cv(false), cv(false), cv(false)]
    expect(feed('values-20', stream).result()).toBeNull()
  })

  it('1★ at exactly the pass bar (18/20 · 90%)', () => {
    const stream = [...Array.from({ length: 18 }, () => cv(true)), cv(false), cv(false)]
    expect(feed('values-20', stream).result()).toEqual({
      stars: 1,
      lines: ['Accuracy 18/20 · 90%'],
    })
  })

  it('2★ at 19/20 (95% boundary inclusive)', () => {
    const stream = [...Array.from({ length: 19 }, () => cv(true)), cv(false)]
    expect(feed('values-20', stream).result()).toEqual({
      stars: 2,
      lines: ['Accuracy 19/20 · 95%'],
    })
  })

  it('3★ at a perfect 20/20', () => {
    const ev = feed('values-20', Array.from({ length: 20 }, () => cv(true)))
    expect(ev.result()).toEqual({ stars: 3, lines: ['Accuracy 20/20 · 100%'] })
  })

  it('reset clears the result', () => {
    const ev = feed('values-20', Array.from({ length: 20 }, () => cv(true)))
    expect(ev.result()?.stars).toBe(3)
    ev.reset()
    expect(ev.result()).toBeNull()
  })
})

describe('values-speed stars', () => {
  it('1★: pass bar only (27/30 · avg 1.4s)', () => {
    const stream = [
      ...Array.from({ length: 27 }, () => cv(true, 1400)),
      ...Array.from({ length: 3 }, () => cv(false, 1400)),
    ]
    expect(feed('values-speed', stream).result()).toEqual({
      stars: 1,
      lines: ['Accuracy 27/30 · 90%', 'Avg speed 1.4s'],
    })
  })

  it('2★: 29/30 at avg exactly 1.2s (boundary inclusive)', () => {
    const stream = [...Array.from({ length: 29 }, () => cv(true, 1200)), cv(false, 1200)]
    expect(feed('values-speed', stream).result()).toEqual({
      stars: 2,
      lines: ['Accuracy 29/30 · 97%', 'Avg speed 1.2s'],
    })
  })

  it('3★: 30/30 at avg 1.0s (boundary inclusive)', () => {
    const ev = feed('values-speed', Array.from({ length: 30 }, () => cv(true, 1000)))
    expect(ev.result()).toEqual({
      stars: 3,
      lines: ['Accuracy 30/30 · 100%', 'Avg speed 1.0s'],
    })
  })

  it('3★ needs BOTH bars: perfect accuracy at 1.2s avg is 2★, not 3★', () => {
    const ev = feed('values-speed', Array.from({ length: 30 }, () => cv(true, 1200)))
    expect(ev.result()?.stars).toBe(2)
  })

  it('3★ needs BOTH bars: 29/30 at 1.0s avg is still 2★', () => {
    const stream = [...Array.from({ length: 29 }, () => cv(true, 1000)), cv(false, 1000)]
    expect(feed('values-speed', stream).result()?.stars).toBe(2)
  })
})

describe.each([
  { id: 'countdown-tap', one: 150, two: 119, three: 89, twoEdge: 120, threeEdge: 90 },
  { id: 'countdown-90', one: 88, two: 74, three: 59, twoEdge: 75, threeEdge: 60 },
  { id: 'countdown-60', one: 58, two: 49, three: 39, twoEdge: 50, threeEdge: 40 },
])('$id stars', ({ id, one, two, three, twoEdge, threeEdge }) => {
  it(`1★ on a correct ${one}s finish`, () => {
    expect(feed(id, [cd(true, one)]).result()).toEqual({ stars: 1, lines: [`Time ${one}s`] })
  })

  it(`2★ at ${two}s`, () => {
    expect(feed(id, [cd(true, two)]).result()?.stars).toBe(2)
  })

  it(`2★ exactly at the ${twoEdge}s boundary (inclusive)`, () => {
    expect(feed(id, [cd(true, twoEdge)]).result()?.stars).toBe(2)
  })

  it(`3★ at ${three}s`, () => {
    expect(feed(id, [cd(true, three)]).result()?.stars).toBe(3)
  })

  it(`3★ exactly at the ${threeEdge}s boundary (inclusive)`, () => {
    expect(feed(id, [cd(true, threeEdge)]).result()?.stars).toBe(3)
  })

  it('result() is null while counting and after a miscount', () => {
    const ev = createEvaluator(level(id))
    expect(ev.result()).toBeNull()
    ev.onEvent(cd(false, 10))
    expect(ev.result()).toBeNull()
  })
})

describe('tc-10 stars', () => {
  const run = (n: number) => Array.from({ length: n }, () => tc(true))

  it('3★ on a clean 10', () => {
    expect(feed('tc-10', run(10)).result()).toEqual({
      stars: 3,
      lines: ['Streak 10 in a row', 'Misses 0'],
    })
  })

  it('2★ with exactly 2 misses along the way (boundary inclusive)', () => {
    const ev = feed('tc-10', [tc(false), ...run(4), tc(false), ...run(10)])
    expect(ev.result()).toEqual({
      stars: 2,
      lines: ['Streak 10 in a row', 'Misses 2'],
    })
  })

  it('1★ with 3 misses before the streak lands', () => {
    const ev = feed('tc-10', [tc(false), tc(false), tc(false), ...run(10)])
    expect(ev.result()?.stars).toBe(1)
  })

  it('reset clears the miss count — a clean run after reset is 3★', () => {
    const ev = feed('tc-10', [tc(false), tc(false), tc(false)])
    ev.reset()
    for (const e of run(10)) ev.onEvent(e)
    expect(ev.result()?.stars).toBe(3)
  })

  it('result() is null while the streak is still building', () => {
    expect(feed('tc-10', run(9)).result()).toBeNull()
  })
})

describe('play-1-deck stars', () => {
  it('1★: 3 checks at 85% book', () => {
    const ev = feed('play-1-deck', [...decisions(17, 3), ...checks(3)])
    expect(ev.result()).toEqual({
      stars: 1,
      lines: ['Count checks 3/3', 'Book 85%'],
    })
  })

  it('2★: 3 checks at 92% book', () => {
    const ev = feed('play-1-deck', [...decisions(11, 1), ...checks(3)])
    expect(ev.result()).toEqual({
      stars: 2,
      lines: ['Count checks 3/3', 'Book 92%'],
    })
  })

  it('2★ exactly at the 90% boundary (inclusive)', () => {
    const ev = feed('play-1-deck', [...decisions(18, 2), ...checks(3)])
    expect(ev.result()?.stars).toBe(2)
  })

  it('3★: 3 checks at 100% book', () => {
    const ev = feed('play-1-deck', [...decisions(12, 0), ...checks(3)])
    expect(ev.result()).toEqual({
      stars: 3,
      lines: ['Count checks 3/3', 'Book 100%'],
    })
  })

  it('no strategy decisions at all → book vacuously perfect (3★, "—" line)', () => {
    const ev = feed('play-1-deck', checks(3))
    expect(ev.result()).toEqual({
      stars: 3,
      lines: ['Count checks 3/3', 'Book —'],
    })
  })

  it('result() is null while active and after a peek-fail', () => {
    const ev = feed('play-1-deck', checks(2))
    expect(ev.result()).toBeNull()
    ev.onEvent(peek())
    expect(ev.result()).toBeNull()
  })
})

describe('play-6-deck stars', () => {
  it('1★: 5 checks at 92% book', () => {
    const ev = feed('play-6-deck', [...decisions(23, 2), ...checks(5)])
    expect(ev.result()).toEqual({
      stars: 1,
      lines: ['Count checks 5/5', 'Book 92%'],
    })
  })

  it('2★: 5 checks at 96% book', () => {
    const ev = feed('play-6-deck', [...decisions(24, 1), ...checks(5)])
    expect(ev.result()?.stars).toBe(2)
  })

  it('2★ exactly at the 95% boundary (inclusive)', () => {
    const ev = feed('play-6-deck', [...decisions(19, 1), ...checks(5)])
    expect(ev.result()?.stars).toBe(2)
  })

  it('3★: 5 checks at 100% book', () => {
    const ev = feed('play-6-deck', [...decisions(20, 0), ...checks(5)])
    expect(ev.result()).toEqual({
      stars: 3,
      lines: ['Count checks 5/5', 'Book 100%'],
    })
  })
})

describe('play-strategy stars', () => {
  function cleanHands(n: number): TrainingEvent[] {
    const stream: TrainingEvent[] = []
    for (let i = 0; i < n; i++) stream.push(decision(true), settle(2))
    return stream
  }

  it('1★: passes even with a peek — peeking caps stars, never fails this level', () => {
    const ev = feed('play-strategy', [peek(), ...cleanHands(10)])
    expect(ev.status().state).toBe('passed')
    expect(ev.result()).toEqual({
      stars: 1,
      lines: ['Hands 10/10', 'Peeks 1', 'Count checks —'],
    })
  })

  it('2★: no peeks but a missed count check', () => {
    const ev = feed('play-strategy', [...cleanHands(5), check(false), check(true), ...cleanHands(5)])
    expect(ev.result()).toEqual({
      stars: 2,
      lines: ['Hands 10/10', 'Peeks 0', 'Count checks 1/2'],
    })
  })

  it('3★: no peeks and every count check correct', () => {
    const ev = feed('play-strategy', [...cleanHands(5), check(true), ...cleanHands(5)])
    expect(ev.result()).toEqual({
      stars: 3,
      lines: ['Hands 10/10', 'Peeks 0', 'Count checks 1/1'],
    })
  })

  it('3★ with zero count checks (vacuously all correct)', () => {
    expect(feed('play-strategy', cleanHands(10)).result()?.stars).toBe(3)
  })

  it('result() is null after an off-book fail', () => {
    expect(feed('play-strategy', [decision(false)]).result()).toBeNull()
  })
})

describe('boss stars', () => {
  // Two decisions per hand → 40 decisions over 20 hands, so a 2-error run can
  // still clear the 95% pass floor. Off-book positions are decision indices.
  function bossRun(offBookAt: number[] = []): TrainingEvent[] {
    const stream: TrainingEvent[] = []
    let d = 0
    for (let i = 0; i < 20; i++) {
      stream.push(decision(!offBookAt.includes(d++)))
      stream.push(decision(!offBookAt.includes(d++)))
      if (i % 3 === 2) stream.push(check(true))
      stream.push(settle(6))
    }
    return stream
  }

  it('3★: zero book errors', () => {
    const ev = feed('boss', bossRun())
    expect(ev.result()).toEqual({
      stars: 3,
      lines: ['Hands 20/20', 'Book 40/40 · 100%'],
    })
  })

  it('2★: exactly 1 book error (boundary inclusive)', () => {
    const ev = feed('boss', bossRun([7]))
    expect(ev.result()).toEqual({
      stars: 2,
      lines: ['Hands 20/20', 'Book 39/40 · 98%'],
    })
  })

  it('1★: 2 book errors at exactly the 95% pass floor (38/40)', () => {
    const ev = feed('boss', bossRun([7, 21]))
    expect(ev.status().state).toBe('passed')
    expect(ev.result()).toEqual({
      stars: 1,
      lines: ['Hands 20/20', 'Book 38/40 · 95%'],
    })
  })

  it('result() is null on the existing 2-errors-in-20 fail', () => {
    // One decision per hand, two off-book → 90% book → failed (existing rule).
    const stream: TrainingEvent[] = []
    for (let i = 0; i < 20; i++) {
      stream.push(decision(i !== 4 && i !== 11))
      if (i % 3 === 2) stream.push(check(true))
      stream.push(settle(6))
    }
    const ev = feed('boss', stream)
    expect(ev.status().state).toBe('failed')
    expect(ev.result()).toBeNull()
  })
})

describe('createEvaluator result()', () => {
  it('inert evaluator never yields a result', () => {
    const ev = createEvaluator({ id: 'nope', n: 99, title: 'x', brief: 'x', mode: 'play', goal: 'x' })
    ev.onEvent(cd(true, 10))
    expect(ev.result()).toBeNull()
  })
})

// ==========================================================================
// Star persistence (SPEC B7) — recordStars / bestStars on the v1 key
// ==========================================================================

describe('star persistence (recordStars / bestStars)', () => {
  let mock: ReturnType<typeof createMockStorage>

  beforeEach(() => {
    mock = createMockStorage()
    installStorage(mock)
  })

  it('bestStars is 0 for an unknown / never-starred id', () => {
    expect(bestStars('values-20')).toBe(0)
  })

  it('recordStars persists and bestStars reads back', () => {
    recordStars('values-20', 2)
    expect(bestStars('values-20')).toBe(2)
    expect(JSON.parse(mock.store[KEY]).stars).toEqual({ 'values-20': 2 })
  })

  it('max-merge: stars only ever improve (3 then 1 stays 3)', () => {
    recordStars('boss', 3)
    recordStars('boss', 1)
    expect(bestStars('boss')).toBe(3)
  })

  it('max-merge: an improvement overwrites (1 then 3 → 3)', () => {
    recordStars('tc-10', 1)
    recordStars('tc-10', 3)
    expect(bestStars('tc-10')).toBe(3)
  })

  it('legacy {completed:[…]} without stars loads fine — grandfathered levels read 0', () => {
    mock.setItem(KEY, JSON.stringify({ completed: ['values-20', 'boss'] }))
    expect(loadCampaign().completed).toEqual(['values-20', 'boss'])
    expect(bestStars('values-20')).toBe(0)
  })

  it('recordStars preserves the completed list', () => {
    completeLevel('values-20')
    recordStars('values-20', 2)
    expect(loadCampaign().completed).toEqual(['values-20'])
    expect(bestStars('values-20')).toBe(2)
  })

  it('completeLevel preserves stored stars', () => {
    recordStars('values-20', 3)
    completeLevel('values-speed')
    expect(bestStars('values-20')).toBe(3)
  })

  it('loadCampaign drops corrupt star entries (non-integers, out of range)', () => {
    mock.setItem(KEY, JSON.stringify({ completed: [], stars: { a: 2, b: 99, c: 'x', d: 0 } }))
    expect(loadCampaign().stars).toEqual({ a: 2 })
    expect(bestStars('b')).toBe(0)
  })

  it('loadCampaign survives stars being a non-object', () => {
    mock.setItem(KEY, JSON.stringify({ completed: ['boss'], stars: 'nope' }))
    expect(loadCampaign().completed).toEqual(['boss'])
    expect(bestStars('boss')).toBe(0)
  })

  it('recordStars ignores out-of-range and fractional values', () => {
    recordStars('values-20', 0)
    recordStars('values-20', 5)
    recordStars('values-20', 2.5)
    expect(bestStars('values-20')).toBe(0)
    expect(mock.store[KEY]).toBeUndefined()
  })

  it('recordStars is a silent no-op when storage is unavailable', () => {
    installStorage(undefined)
    expect(() => recordStars('boss', 3)).not.toThrow()
  })

  it('recordStars swallows setItem quota errors', () => {
    installStorage({
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    })
    expect(() => recordStars('boss', 3)).not.toThrow()
  })
})
