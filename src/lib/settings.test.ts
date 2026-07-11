import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { defaultSettings, loadSettings, saveSettings, type Settings } from './settings.ts'

const KEY = 'truecount:settings:v1'

/**
 * In-memory localStorage stub — plain object, no jsdom.
 * Supports the operations settings.ts needs: getItem, setItem, clear.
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

describe('settings', () => {
  let mockStorage: ReturnType<typeof createMockStorage>

  beforeEach(() => {
    mockStorage = createMockStorage()
    Object.defineProperty(globalThis, 'localStorage', {
      value: mockStorage,
      writable: true,
      configurable: true,
    })
  })

  afterEach(() => {
    mockStorage.clear()
  })

  // ---- defaultSettings ----

  describe('defaultSettings', () => {
    it('matches the SPEC defaults', () => {
      expect(defaultSettings).toEqual({
        decks: 6,
        coach: true,
        hint: true,
        tutorialDone: false,
      })
    })
  })

  // ---- loadSettings ----

  describe('loadSettings', () => {
    it('returns defaultSettings when localStorage is empty', () => {
      mockStorage.clear()
      const loaded = loadSettings()
      expect(loaded).toEqual(defaultSettings)
    })

    it('does not return the same object reference as defaultSettings (no shared mutation)', () => {
      const loaded = loadSettings()
      expect(loaded).not.toBe(defaultSettings)
      expect(loaded).toEqual(defaultSettings)
    })

    it('loads and parses a fully-stored settings object', () => {
      const stored: Settings = { decks: 2, coach: false, hint: false, tutorialDone: true }
      mockStorage.setItem(KEY, JSON.stringify(stored))

      const loaded = loadSettings()
      expect(loaded).toEqual(stored)
    })

    it('merges a partial payload over defaults (missing fields fall back)', () => {
      mockStorage.setItem(KEY, JSON.stringify({ decks: 1 }))

      const loaded = loadSettings()
      expect(loaded.decks).toBe(1)
      expect(loaded.coach).toBe(defaultSettings.coach)
      expect(loaded.hint).toBe(defaultSettings.hint)
      expect(loaded.tutorialDone).toBe(defaultSettings.tutorialDone)
    })

    it('merges a single boolean field, leaving others default', () => {
      mockStorage.setItem(KEY, JSON.stringify({ tutorialDone: true }))

      const loaded = loadSettings()
      expect(loaded.tutorialDone).toBe(true)
      expect(loaded.decks).toBe(defaultSettings.decks)
      expect(loaded.coach).toBe(defaultSettings.coach)
      expect(loaded.hint).toBe(defaultSettings.hint)
    })

    it('ignores unknown fields in the stored payload', () => {
      mockStorage.setItem(
        KEY,
        JSON.stringify({ decks: 4, somethingUnknown: 'whatever', another: 123 }),
      )

      const loaded = loadSettings()
      expect(loaded).toEqual({ ...defaultSettings, decks: 4 })
      expect((loaded as unknown as Record<string, unknown>).somethingUnknown).toBeUndefined()
    })

    it('recovers gracefully from corrupt JSON', () => {
      mockStorage.setItem(KEY, '{invalid json {{{')
      const loaded = loadSettings()
      expect(loaded).toEqual(defaultSettings)
    })

    it('recovers when JSON is truncated', () => {
      mockStorage.setItem(KEY, '{"decks":2,"coach":fal')
      const loaded = loadSettings()
      expect(loaded).toEqual(defaultSettings)
    })

    it('recovers when the entire value is garbage', () => {
      mockStorage.setItem(KEY, 'not json at all')
      const loaded = loadSettings()
      expect(loaded).toEqual(defaultSettings)
    })

    it('recovers when JSON is an array instead of an object', () => {
      mockStorage.setItem(KEY, '[1, 2, 3]')
      const loaded = loadSettings()
      expect(loaded).toEqual(defaultSettings)
    })

    it('recovers when JSON is null', () => {
      mockStorage.setItem(KEY, 'null')
      const loaded = loadSettings()
      expect(loaded).toEqual(defaultSettings)
    })

    it('recovers when JSON is a primitive (number/string)', () => {
      mockStorage.setItem(KEY, '42')
      expect(loadSettings()).toEqual(defaultSettings)

      mockStorage.setItem(KEY, '"hello"')
      expect(loadSettings()).toEqual(defaultSettings)
    })

    it('ignores a decks value outside the allowed DeckCount union', () => {
      mockStorage.setItem(KEY, JSON.stringify({ decks: 3 }))
      const loaded = loadSettings()
      // 3 is not a valid DeckCount (1|2|4|6|8) — falls back to default.
      expect(loaded.decks).toBe(defaultSettings.decks)
    })

    it('ignores a non-boolean value for a boolean field', () => {
      mockStorage.setItem(KEY, JSON.stringify({ coach: 'yes' }))
      const loaded = loadSettings()
      expect(loaded.coach).toBe(defaultSettings.coach)
    })

    it('returns defaults when localStorage is undefined', () => {
      Object.defineProperty(globalThis, 'localStorage', {
        value: undefined,
        writable: true,
        configurable: true,
      })

      const loaded = loadSettings()
      expect(loaded).toEqual(defaultSettings)

      Object.defineProperty(globalThis, 'localStorage', {
        value: mockStorage,
        writable: true,
        configurable: true,
      })
    })

    it('recovers when getItem throws', () => {
      const throwingStorage = {
        getItem: () => {
          throw new Error('SecurityError: storage disabled')
        },
        setItem: () => {},
      }
      Object.defineProperty(globalThis, 'localStorage', {
        value: throwingStorage,
        writable: true,
        configurable: true,
      })

      expect(() => loadSettings()).not.toThrow()
      expect(loadSettings()).toEqual(defaultSettings)

      Object.defineProperty(globalThis, 'localStorage', {
        value: mockStorage,
        writable: true,
        configurable: true,
      })
    })
  })

  // ---- saveSettings ----

  describe('saveSettings', () => {
    it('persists a patch merged over defaults when nothing was stored', () => {
      mockStorage.clear()
      const result = saveSettings({ decks: 2 })

      expect(result).toEqual({ ...defaultSettings, decks: 2 })

      const raw = mockStorage.getItem(KEY)
      expect(raw).toBeDefined()
      expect(JSON.parse(raw!)).toEqual({ ...defaultSettings, decks: 2 })
    })

    it('merges a patch over previously-stored settings (does not clobber other fields)', () => {
      saveSettings({ decks: 4, coach: false })
      const result = saveSettings({ hint: false })

      expect(result).toEqual({ decks: 4, coach: false, hint: false, tutorialDone: false })
    })

    it('returns the full merged Settings object', () => {
      const result = saveSettings({ tutorialDone: true })
      expect(result).toEqual({ ...defaultSettings, tutorialDone: true })
    })

    it('round-trips through loadSettings', () => {
      saveSettings({ decks: 8, coach: false, hint: false, tutorialDone: true })
      const loaded = loadSettings()
      expect(loaded).toEqual({ decks: 8, coach: false, hint: false, tutorialDone: true })
    })

    it('an empty patch persists the current settings unchanged', () => {
      saveSettings({ decks: 1 })
      const result = saveSettings({})
      expect(result).toEqual({ ...defaultSettings, decks: 1 })
    })

    it('silently no-ops when localStorage is undefined (still returns merged result)', () => {
      Object.defineProperty(globalThis, 'localStorage', {
        value: undefined,
        writable: true,
        configurable: true,
      })

      let result: Settings | undefined
      expect(() => {
        result = saveSettings({ decks: 2 })
      }).not.toThrow()
      expect(result).toEqual({ ...defaultSettings, decks: 2 })

      Object.defineProperty(globalThis, 'localStorage', {
        value: mockStorage,
        writable: true,
        configurable: true,
      })
    })

    it('silently no-ops when setItem throws (e.g. quota exceeded)', () => {
      const throwingStorage = {
        getItem: (key: string) => mockStorage.getItem(key),
        setItem: () => {
          throw new Error('QuotaExceededError')
        },
      }
      Object.defineProperty(globalThis, 'localStorage', {
        value: throwingStorage,
        writable: true,
        configurable: true,
      })

      expect(() => saveSettings({ decks: 2 })).not.toThrow()

      Object.defineProperty(globalThis, 'localStorage', {
        value: mockStorage,
        writable: true,
        configurable: true,
      })
    })

    it('uses the correct storage key', () => {
      saveSettings({ decks: 2 })
      const keys = Object.keys(mockStorage.store)
      expect(keys).toEqual([KEY])
    })
  })

  // ---- All five DeckCount values ----

  describe('DeckCount coverage', () => {
    it.each([1, 2, 4, 6, 8] as const)('accepts and persists decks=%i', (n) => {
      const result = saveSettings({ decks: n })
      expect(result.decks).toBe(n)
      expect(loadSettings().decks).toBe(n)
    })
  })
})
