import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import {
  avgMs,
  defaultStats,
  loadStats,
  pct,
  resetStats,
  saveStats,
  updateStats,
} from './stats.ts'

const KEY = 'truecount:stats:v1'

/**
 * In-memory localStorage stub — plain object, no jsdom.
 * Supports the three operations stats.ts needs: getItem, setItem, clear.
 */
function createMockStorage() {
  const store: Record<string, string> = {}

  return {
    store,
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = value
    },
    clear: () => {
      Object.keys(store).forEach((k) => delete store[k])
    },
  }
}

describe('stats', () => {
  let mockStorage: ReturnType<typeof createMockStorage>

  beforeEach(() => {
    mockStorage = createMockStorage()
    // Replace globalThis.localStorage with our mock.
    Object.defineProperty(globalThis, 'localStorage', {
      value: mockStorage,
      writable: true,
      configurable: true,
    })
  })

  afterEach(() => {
    mockStorage.clear()
    // Restore the real localStorage reference (or leave mocked for next test).
    // For isolation, we clear the mock's store.
  })

  // ---- defaultStats ----

  describe('defaultStats', () => {
    it('returns fresh zero stats', () => {
      const stats = defaultStats()
      expect(stats.cardValues).toEqual({ attempts: 0, correct: 0, bestStreak: 0, totalResponseMs: 0 })
      expect(stats.countdown).toEqual({ runs: 0, correct: 0, bestTimeMs: null })
      expect(stats.trueCount).toEqual({ attempts: 0, correct: 0, bestStreak: 0 })
      expect(stats.play).toEqual({
        hands: 0,
        countChecks: 0,
        countChecksCorrect: 0,
        strategyDecisions: 0,
        strategyCorrect: 0,
        peeks: 0,
        bankrollDelta: 0,
      })
    })

    it('returns a new object each time', () => {
      const s1 = defaultStats()
      const s2 = defaultStats()
      expect(s1).not.toBe(s2)
      expect(s1).toEqual(s2)
    })
  })

  // ---- loadStats / saveStats round-trip ----

  describe('loadStats', () => {
    it('returns defaultStats when localStorage is empty', () => {
      mockStorage.clear()
      const loaded = loadStats()
      expect(loaded).toEqual(defaultStats())
    })

    it('loads and parses stored stats', () => {
      const original = defaultStats()
      original.cardValues.attempts = 42
      original.cardValues.correct = 35
      original.cardValues.bestStreak = 8
      original.cardValues.totalResponseMs = 5000

      saveStats(original)
      const loaded = loadStats()

      expect(loaded.cardValues).toEqual(original.cardValues)
    })

    it('recovers gracefully from corrupt JSON', () => {
      mockStorage.setItem(KEY, '{invalid json {{{')
      const loaded = loadStats()
      // Should return defaults when JSON.parse fails.
      expect(loaded).toEqual(defaultStats())
    })

    it('recovers from missing keys by merging over defaults', () => {
      // Partial payload missing e.g. play stats.
      const partial = {
        cardValues: { attempts: 10, correct: 5, bestStreak: 3, totalResponseMs: 1000 },
      }
      mockStorage.setItem(KEY, JSON.stringify(partial))

      const loaded = loadStats()

      // cardValues should be merged; countdown, trueCount, play should be defaults.
      expect(loaded.cardValues.attempts).toBe(10)
      expect(loaded.cardValues.correct).toBe(5)
      expect(loaded.countdown).toEqual(defaultStats().countdown)
      expect(loaded.trueCount).toEqual(defaultStats().trueCount)
      expect(loaded.play).toEqual(defaultStats().play)
    })

    it('handles partial nested objects (one field set, others default)', () => {
      const partial = {
        play: { hands: 7 }, // only hands set
      }
      mockStorage.setItem(KEY, JSON.stringify(partial))

      const loaded = loadStats()

      expect(loaded.play.hands).toBe(7)
      // Others should be defaults.
      expect(loaded.play.countChecks).toBe(0)
      expect(loaded.play.strategyDecisions).toBe(0)
      expect(loaded.play.peeks).toBe(0)
      expect(loaded.play.bankrollDelta).toBe(0)
    })

    it('falls back to defaults for a wrong-typed numeric field instead of letting it through', () => {
      // e.g. external corruption, a browser extension, or manual edit turns a
      // number into a string — must not survive into arithmetic like `+= 1`.
      const corrupt = {
        cardValues: { attempts: '5', correct: 3, bestStreak: 2, totalResponseMs: 900 },
      }
      mockStorage.setItem(KEY, JSON.stringify(corrupt))

      const loaded = loadStats()

      expect(loaded.cardValues.attempts).toBe(0) // bad type -> default, not "5"
      expect(loaded.cardValues.correct).toBe(3) // well-typed sibling fields still load
      expect(loaded.cardValues.bestStreak).toBe(2)
      expect(loaded.cardValues.totalResponseMs).toBe(900)
    })

    it('drops a non-finite numeric field (e.g. an overflowed literal parsing to Infinity)', () => {
      // JSON.stringify collapses Infinity/NaN to null, so this is written as a
      // raw string — JSON.parse('1e999') legitimately yields Infinity, which is
      // exactly the kind of manually-edited-storage corruption A6 guards against.
      mockStorage.setItem(KEY, '{"countdown":{"runs":5,"correct":1e999,"bestTimeMs":8000}}')

      const loaded = loadStats()

      expect(loaded.countdown.runs).toBe(5)
      expect(loaded.countdown.correct).toBe(0) // Infinity is not finite -> default
      expect(loaded.countdown.bestTimeMs).toBe(8000)
    })

    it('preserves a legitimate null bestTimeMs (no runs yet) rather than defaulting it away', () => {
      const partial = {
        countdown: { runs: 0, correct: 0, bestTimeMs: null },
      }
      mockStorage.setItem(KEY, JSON.stringify(partial))

      const loaded = loadStats()

      expect(loaded.countdown.bestTimeMs).toBeNull()
    })

    it('ignores a non-object nested field entirely, keeping the whole sub-stat at defaults', () => {
      const corrupt = { play: 'not an object' }
      mockStorage.setItem(KEY, JSON.stringify(corrupt))

      const loaded = loadStats()

      expect(loaded.play).toEqual(defaultStats().play)
    })
  })

  describe('saveStats', () => {
    it('persists stats to localStorage as JSON', () => {
      const stats = defaultStats()
      stats.cardValues.attempts = 100
      stats.countdown.runs = 5

      saveStats(stats)

      const raw = mockStorage.getItem(KEY)
      expect(raw).toBeDefined()
      const parsed = JSON.parse(raw!)
      expect(parsed.cardValues.attempts).toBe(100)
      expect(parsed.countdown.runs).toBe(5)
    })

    it('overwrites previous stats', () => {
      const s1 = defaultStats()
      s1.cardValues.attempts = 10
      saveStats(s1)

      const s2 = defaultStats()
      s2.cardValues.attempts = 20
      saveStats(s2)

      const loaded = loadStats()
      expect(loaded.cardValues.attempts).toBe(20)
    })

    it('silent-fails if localStorage is undefined', () => {
      // Temporarily remove localStorage.
      Object.defineProperty(globalThis, 'localStorage', {
        value: undefined,
        writable: true,
        configurable: true,
      })

      const stats = defaultStats()
      stats.cardValues.attempts = 42

      // Should not throw.
      expect(() => saveStats(stats)).not.toThrow()

      // Restore mock.
      Object.defineProperty(globalThis, 'localStorage', {
        value: mockStorage,
        writable: true,
        configurable: true,
      })
    })

    it('silent-fails if setItem throws (e.g. quota exceeded)', () => {
      const mockStorageThrows = {
        getItem: (key: string) => mockStorage.getItem(key),
        setItem: () => {
          throw new Error('QuotaExceededError')
        },
      }

      Object.defineProperty(globalThis, 'localStorage', {
        value: mockStorageThrows,
        writable: true,
        configurable: true,
      })

      const stats = defaultStats()
      expect(() => saveStats(stats)).not.toThrow()

      // Restore mock.
      Object.defineProperty(globalThis, 'localStorage', {
        value: mockStorage,
        writable: true,
        configurable: true,
      })
    })
  })

  // ---- updateStats ----

  describe('updateStats', () => {
    it('reads current stats, mutates via callback, persists, and returns new snapshot', () => {
      mockStorage.clear()
      const initial = defaultStats()
      initial.cardValues.attempts = 10
      saveStats(initial)

      const updated = updateStats((s) => {
        s.cardValues.attempts += 5
        s.cardValues.correct += 3
      })

      expect(updated.cardValues.attempts).toBe(15)
      expect(updated.cardValues.correct).toBe(3)

      // Verify it's persisted.
      const reloaded = loadStats()
      expect(reloaded.cardValues.attempts).toBe(15)
      expect(reloaded.cardValues.correct).toBe(3)
    })

    it('starts from defaults if nothing is stored yet', () => {
      mockStorage.clear()

      const updated = updateStats((s) => {
        s.countdown.runs = 1
      })

      expect(updated.countdown.runs).toBe(1)
      expect(updated.cardValues).toEqual(defaultStats().cardValues)
    })

    it('handles corruption by starting from defaults', () => {
      mockStorage.setItem(KEY, '{bad json')

      const updated = updateStats((s) => {
        s.trueCount.attempts = 7
      })

      expect(updated.trueCount.attempts).toBe(7)
      expect(updated.cardValues).toEqual(defaultStats().cardValues)
    })

    it('allows multiple fields to be updated in one call', () => {
      mockStorage.clear()

      const updated = updateStats((s) => {
        s.cardValues.attempts = 50
        s.cardValues.correct = 42
        s.cardValues.bestStreak = 12
        s.cardValues.totalResponseMs = 8000
        s.play.hands = 25
        s.play.peeks = 3
      })

      expect(updated.cardValues.attempts).toBe(50)
      expect(updated.cardValues.correct).toBe(42)
      expect(updated.cardValues.bestStreak).toBe(12)
      expect(updated.cardValues.totalResponseMs).toBe(8000)
      expect(updated.play.hands).toBe(25)
      expect(updated.play.peeks).toBe(3)
    })
  })

  // ---- resetStats ----

  describe('resetStats', () => {
    it('clears all stats and returns fresh defaults', () => {
      // Populate some stats first.
      const full = defaultStats()
      full.cardValues.attempts = 100
      full.cardValues.bestStreak = 50
      full.play.hands = 200
      saveStats(full)

      const reset = resetStats()

      expect(reset).toEqual(defaultStats())

      // Verify it's persisted.
      const reloaded = loadStats()
      expect(reloaded).toEqual(defaultStats())
    })

    it('works even if nothing was stored', () => {
      mockStorage.clear()
      const reset = resetStats()
      expect(reset).toEqual(defaultStats())
    })
  })

  // ---- Derived helpers: pct and avgMs ----

  describe('pct (accuracy percentage)', () => {
    it('returns 0 when attempts is 0', () => {
      expect(pct(0, 0)).toBe(0)
      expect(pct(5, 0)).toBe(0)
    })

    it('calculates correct/attempts * 100, rounded', () => {
      expect(pct(1, 2)).toBe(50) // 1/2 = 0.5 → 50
      expect(pct(1, 3)).toBe(33) // 1/3 ≈ 0.333 → 33
      expect(pct(2, 3)).toBe(67) // 2/3 ≈ 0.667 → 67
    })

    it('rounds correctly (nearest integer)', () => {
      expect(pct(1, 6)).toBe(17) // 1/6 ≈ 0.1667 → 17
      expect(pct(5, 6)).toBe(83) // 5/6 ≈ 0.8333 → 83
    })

    it('handles perfect and zero accuracy', () => {
      expect(pct(10, 10)).toBe(100)
      expect(pct(0, 10)).toBe(0)
    })

    it('handles large numbers', () => {
      expect(pct(50000, 100000)).toBe(50)
      expect(pct(33333, 100000)).toBe(33)
    })
  })

  describe('avgMs (average milliseconds)', () => {
    it('returns 0 when attempts is 0', () => {
      expect(avgMs(0, 0)).toBe(0)
      expect(avgMs(5000, 0)).toBe(0)
    })

    it('calculates totalMs / attempts, rounded', () => {
      expect(avgMs(1000, 2)).toBe(500) // 1000/2 = 500
      expect(avgMs(1000, 3)).toBe(333) // 1000/3 ≈ 333.33 → 333
    })

    it('rounds correctly (nearest integer)', () => {
      expect(avgMs(1500, 3)).toBe(500) // 1500/3 = 500
      expect(avgMs(2000, 3)).toBe(667) // 2000/3 ≈ 666.67 → 667
    })

    it('handles perfect multiples', () => {
      expect(avgMs(5000, 5)).toBe(1000)
      expect(avgMs(0, 1)).toBe(0)
    })

    it('handles large numbers', () => {
      expect(avgMs(1000000, 100)).toBe(10000)
    })
  })

  // ---- Full round-trip integration ----

  describe('full round-trip', () => {
    it('card values drill: log attempts, read back with accuracy and avg response', () => {
      mockStorage.clear()

      // Simulate 10 attempts, 7 correct, 3500 ms total.
      updateStats((s) => {
        s.cardValues.attempts = 10
        s.cardValues.correct = 7
        s.cardValues.totalResponseMs = 3500
        s.cardValues.bestStreak = 4
      })

      const stats = loadStats()
      expect(stats.cardValues.attempts).toBe(10)
      expect(stats.cardValues.correct).toBe(7)
      expect(stats.cardValues.totalResponseMs).toBe(3500)

      // Derived: 7/10 = 70%, 3500/10 = 350ms.
      expect(pct(stats.cardValues.correct, stats.cardValues.attempts)).toBe(70)
      expect(avgMs(stats.cardValues.totalResponseMs, stats.cardValues.attempts)).toBe(350)
    })

    it('countdown drill: log runs and correctness, read back accuracy', () => {
      mockStorage.clear()

      updateStats((s) => {
        s.countdown.runs = 5
        s.countdown.correct = 3
        s.countdown.bestTimeMs = 28500
      })

      const stats = loadStats()
      expect(stats.countdown.runs).toBe(5)
      expect(stats.countdown.correct).toBe(3)
      expect(stats.countdown.bestTimeMs).toBe(28500)

      // Derived accuracy.
      expect(pct(stats.countdown.correct, stats.countdown.runs)).toBe(60)
    })

    it('true count drill: log attempts and correctness, track best streak', () => {
      mockStorage.clear()

      updateStats((s) => {
        s.trueCount.attempts = 20
        s.trueCount.correct = 15
        s.trueCount.bestStreak = 7
      })

      const stats = loadStats()
      expect(stats.trueCount.attempts).toBe(20)
      expect(stats.trueCount.correct).toBe(15)
      expect(pct(stats.trueCount.correct, stats.trueCount.attempts)).toBe(75)
    })

    it('play session: log hands, count checks, strategy decisions, peeks, bankroll', () => {
      mockStorage.clear()

      updateStats((s) => {
        s.play.hands = 12
        s.play.countChecks = 4
        s.play.countChecksCorrect = 3
        s.play.strategyDecisions = 18
        s.play.strategyCorrect = 17
        s.play.peeks = 2
        s.play.bankrollDelta = -50
      })

      const stats = loadStats()
      expect(stats.play.hands).toBe(12)
      expect(stats.play.countChecks).toBe(4)
      expect(stats.play.countChecksCorrect).toBe(3)
      expect(stats.play.strategyDecisions).toBe(18)
      expect(stats.play.strategyCorrect).toBe(17)
      expect(stats.play.peeks).toBe(2)
      expect(stats.play.bankrollDelta).toBe(-50)

      // Derived.
      expect(pct(stats.play.countChecksCorrect, stats.play.countChecks)).toBe(75)
      expect(pct(stats.play.strategyCorrect, stats.play.strategyDecisions)).toBe(94)
    })

    it('accumulates across multiple updates', () => {
      mockStorage.clear()

      // First session: 5 card value attempts.
      updateStats((s) => {
        s.cardValues.attempts = 5
        s.cardValues.correct = 4
        s.cardValues.totalResponseMs = 2000
      })

      // Second session: 3 more attempts (cumulative: 8 total, 6 correct).
      updateStats((s) => {
        s.cardValues.attempts += 3
        s.cardValues.correct += 2
        s.cardValues.totalResponseMs += 1200
      })

      const stats = loadStats()
      expect(stats.cardValues.attempts).toBe(8)
      expect(stats.cardValues.correct).toBe(6)
      expect(stats.cardValues.totalResponseMs).toBe(3200)
      expect(pct(6, 8)).toBe(75)
    })

    it('can reset and start fresh', () => {
      mockStorage.clear()

      // Populate.
      updateStats((s) => {
        s.cardValues.attempts = 100
        s.play.hands = 50
        s.play.bankrollDelta = 500
      })

      const before = loadStats()
      expect(before.cardValues.attempts).toBe(100)
      expect(before.play.hands).toBe(50)

      // Reset.
      const reset = resetStats()
      expect(reset).toEqual(defaultStats())

      const after = loadStats()
      expect(after).toEqual(defaultStats())
    })
  })

  // ---- Corrupt JSON edge cases ----

  describe('corrupt JSON recovery', () => {
    it('recovers when JSON is truncated', () => {
      mockStorage.setItem(KEY, '{"cardValues":{"attempts":42')
      const loaded = loadStats()
      expect(loaded).toEqual(defaultStats())
    })

    it('recovers when JSON has trailing garbage', () => {
      const valid = JSON.stringify(defaultStats())
      mockStorage.setItem(KEY, valid + '}}}}invalid')
      const loaded = loadStats()
      expect(loaded).toEqual(defaultStats())
    })

    it('recovers when the entire value is garbage', () => {
      mockStorage.setItem(KEY, 'not json at all')
      const loaded = loadStats()
      expect(loaded).toEqual(defaultStats())
    })

    it('recovers when JSON is an array instead of object', () => {
      mockStorage.setItem(KEY, '[1, 2, 3]')
      const loaded = loadStats()
      expect(loaded).toEqual(defaultStats())
    })

    it('recovers when JSON is null', () => {
      mockStorage.setItem(KEY, 'null')
      const loaded = loadStats()
      expect(loaded).toEqual(defaultStats())
    })
  })

  // ---- Edge case: localStorage undefined ----

  describe('when localStorage is undefined', () => {
    beforeEach(() => {
      Object.defineProperty(globalThis, 'localStorage', {
        value: undefined,
        writable: true,
        configurable: true,
      })
    })

    afterEach(() => {
      Object.defineProperty(globalThis, 'localStorage', {
        value: mockStorage,
        writable: true,
        configurable: true,
      })
    })

    it('loadStats returns defaults', () => {
      const loaded = loadStats()
      expect(loaded).toEqual(defaultStats())
    })

    it('saveStats silently does nothing', () => {
      const stats = defaultStats()
      stats.cardValues.attempts = 99
      expect(() => saveStats(stats)).not.toThrow()
    })

    it('updateStats still works (just not persisted)', () => {
      const updated = updateStats((s) => {
        s.cardValues.attempts = 42
      })
      expect(updated.cardValues.attempts).toBe(42)
    })

    it('resetStats returns defaults', () => {
      const reset = resetStats()
      expect(reset).toEqual(defaultStats())
    })
  })

  // ---- Spec behavior: SPEC §71 mandates single key "truecount:stats:v1" ----

  describe('SPEC compliance: single key per SPEC §71', () => {
    it('uses the correct key "truecount:stats:v1"', () => {
      const stats = defaultStats()
      stats.cardValues.attempts = 1

      saveStats(stats)

      // The key should exist in storage.
      expect(mockStorage.getItem('truecount:stats:v1')).toBeDefined()

      // No other keys should exist.
      const keys = Object.keys(mockStorage.store)
      expect(keys).toEqual(['truecount:stats:v1'])
    })

    it('all stats coexist in one JSON blob', () => {
      const stats = defaultStats()
      stats.cardValues.attempts = 10
      stats.countdown.runs = 5
      stats.trueCount.attempts = 20
      stats.play.hands = 15

      saveStats(stats)

      const raw = mockStorage.getItem('truecount:stats:v1')!
      const parsed = JSON.parse(raw)

      expect(parsed.cardValues.attempts).toBe(10)
      expect(parsed.countdown.runs).toBe(5)
      expect(parsed.trueCount.attempts).toBe(20)
      expect(parsed.play.hands).toBe(15)
    })
  })

  // ---- Type safety: Stats interface ----

  describe('Stats interface shape', () => {
    it('cardValues has all required fields', () => {
      const stats = defaultStats()
      expect(stats.cardValues).toHaveProperty('attempts')
      expect(stats.cardValues).toHaveProperty('correct')
      expect(stats.cardValues).toHaveProperty('bestStreak')
      expect(stats.cardValues).toHaveProperty('totalResponseMs')
    })

    it('countdown has all required fields including nullable bestTimeMs', () => {
      const stats = defaultStats()
      expect(stats.countdown).toHaveProperty('runs')
      expect(stats.countdown).toHaveProperty('correct')
      expect(stats.countdown).toHaveProperty('bestTimeMs')
      expect(stats.countdown.bestTimeMs).toBeNull()
    })

    it('trueCount has all required fields', () => {
      const stats = defaultStats()
      expect(stats.trueCount).toHaveProperty('attempts')
      expect(stats.trueCount).toHaveProperty('correct')
      expect(stats.trueCount).toHaveProperty('bestStreak')
    })

    it('play has all required fields per SPEC §71', () => {
      const stats = defaultStats()
      expect(stats.play).toHaveProperty('hands')
      expect(stats.play).toHaveProperty('countChecks')
      expect(stats.play).toHaveProperty('countChecksCorrect')
      expect(stats.play).toHaveProperty('strategyDecisions')
      expect(stats.play).toHaveProperty('strategyCorrect')
      expect(stats.play).toHaveProperty('peeks')
      expect(stats.play).toHaveProperty('bankrollDelta')
    })

    it('bestTimeMs can be set and retrieved as a number or null', () => {
      const stats = defaultStats()
      expect(stats.countdown.bestTimeMs).toBeNull()

      updateStats((s) => {
        s.countdown.bestTimeMs = 28500
      })

      const updated = loadStats()
      expect(updated.countdown.bestTimeMs).toBe(28500)

      updateStats((s) => {
        s.countdown.bestTimeMs = 27000
      })

      const faster = loadStats()
      expect(faster.countdown.bestTimeMs).toBe(27000)
    })
  })
})
