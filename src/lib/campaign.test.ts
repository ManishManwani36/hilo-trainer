import { describe, expect, it, beforeEach } from 'vitest'
import type { TrainingEvent } from './events.ts'
import {
  LEVELS,
  createEvaluator,
  loadCampaign,
  completeLevel,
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
