import { localDateStr, type DailyEntry, type RewardsState } from './rewards.ts'

// ---- Skill-delta recap math (SPEC Addendum B6) -------------------------------
// Pure: reads the reward engine's snapshot, produces the recap card's numbers.
// Extracted from screens/daily.tsx so the baseline rules are unit-testable.

export interface RecapDelta {
  text: string
  good: boolean
}

export interface RecapRow {
  label: string
  value: string
  delta: RecapDelta | null
}

export interface Recap {
  xpToday: number
  streakCurrent: number
  freezeEarned: boolean
  bestMoment: string | null
  avgMs: number | null
  speedDelta: RecapDelta | null
  rows: RecapRow[]
}

const CATEGORY_LABELS: [keyof DailyEntry['byCategory'], string][] = [
  ['cardValues', 'Card values'],
  ['trueCount', 'True count'],
  ['countChecks', 'Count checks'],
  ['strategy', 'Strategy'],
]

/**
 * Today's numbers vs the trailing-daily-entries baseline, all read from the
 * reward engine's `dailyHistory` — no new tracking paths. Deltas hide entirely
 * when fewer than 3 prior entries exist (no fake baselines, B6); the speed
 * delta additionally needs a stored card-value PB to compare against.
 */
export function buildRecap(snap: RewardsState, warmupMs: number[], freezesAtStart: number): Recap {
  const today = localDateStr()
  const entry = snap.dailyHistory.find((e) => e.date === today)
  const prior = snap.dailyHistory.filter((e) => e.date !== today)
  const showDeltas = prior.length >= 3
  const recent = prior.slice(-7)

  const rows: RecapRow[] = []
  for (const [key, label] of CATEGORY_LABELS) {
    const c = entry?.byCategory[key]
    if (!c || c.attempts === 0) continue
    const todayPct = Math.round((100 * c.correct) / c.attempts)
    let delta: RecapDelta | null = null
    if (showDeltas) {
      const samples = recent.map((e) => e.byCategory[key]).filter((b) => b.attempts > 0)
      if (samples.length > 0) {
        const baseline =
          samples.reduce((sum, b) => sum + (100 * b.correct) / b.attempts, 0) / samples.length
        const d = Math.round(todayPct - baseline)
        delta = { text: `${d >= 0 ? '+' : ''}${d}%`, good: d >= 0 }
      }
    }
    rows.push({ label, value: `${c.correct}/${c.attempts} · ${todayPct}%`, delta })
  }

  const avgMs =
    warmupMs.length > 0 ? warmupMs.reduce((sum, ms) => sum + ms, 0) / warmupMs.length : null
  const pb = snap.pbs.cardValueBestAvgMs
  let speedDelta: RecapDelta | null = null
  if (avgMs !== null && pb !== null) {
    const s = (avgMs - pb) / 1000 // negative = faster than the stored best
    speedDelta = { text: `${s > 0 ? '+' : ''}${s.toFixed(1)}s vs best`, good: s <= 0 }
  }

  return {
    xpToday: entry?.xp ?? 0,
    streakCurrent: snap.streak.current,
    freezeEarned: snap.streak.freezes > freezesAtStart,
    bestMoment: entry?.bestMoment ?? null,
    avgMs,
    speedDelta,
    rows,
  }
}
