// Typed localStorage settings. Single key, merge-over-defaults load (SPEC Addendum A1 / A6).
// Corrupt/missing storage never throws — screens always get a valid Settings object.

const KEY = 'truecount:settings:v1'

export type DeckCount = 1 | 2 | 4 | 6 | 8

export interface Settings {
  decks: DeckCount
  coach: boolean
  hint: boolean
  tutorialDone: boolean
}

export const defaultSettings: Settings = {
  decks: 6,
  coach: true,
  hint: true,
  tutorialDone: false,
}

const VALID_DECKS: readonly DeckCount[] = [1, 2, 4, 6, 8]

function isValidDeckCount(value: unknown): value is DeckCount {
  return typeof value === 'number' && (VALID_DECKS as readonly number[]).includes(value)
}

/** Merge a raw (possibly corrupt/partial) payload over defaults, field by field. */
function mergeOverDefaults(raw: unknown): Settings {
  const base = { ...defaultSettings }
  if (raw === null || typeof raw !== 'object') return base

  const parsed = raw as Partial<Record<keyof Settings, unknown>>

  if (isValidDeckCount(parsed.decks)) base.decks = parsed.decks
  if (typeof parsed.coach === 'boolean') base.coach = parsed.coach
  if (typeof parsed.hint === 'boolean') base.hint = parsed.hint
  if (typeof parsed.tutorialDone === 'boolean') base.tutorialDone = parsed.tutorialDone

  return base
}

export function loadSettings(): Settings {
  if (typeof localStorage === 'undefined') return { ...defaultSettings }
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...defaultSettings }
    const parsed: unknown = JSON.parse(raw)
    return mergeOverDefaults(parsed)
  } catch {
    return { ...defaultSettings }
  }
}

function persist(settings: Settings): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // storage full / disabled — settings still work in-memory this session.
  }
}

/** Merge a partial patch over the currently stored settings, persist, and return the result. */
export function saveSettings(patch: Partial<Settings>): Settings {
  const current = loadSettings()
  const next: Settings = { ...current, ...patch }
  persist(next)
  return next
}
