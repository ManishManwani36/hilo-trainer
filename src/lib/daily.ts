// Daily session tracker — the 3-segment recipe (SPEC Addendum B5).
// Pure TS state machine over the TrainingEvent stream, same shape as a
// campaign evaluator: warm-up (15 card values) → TC gauntlet (5 conversions)
// → table time (4 played hands). Segments advance on ATTEMPTS, not
// correctness — showing up is practice; XP for correctness lives in
// rewards.ts. No React, no persistence.

import type { TrainingEvent } from './events.ts'

export type DailySegment = 'warmup' | 'gauntlet' | 'table'

export interface DailyProgress {
  segment: DailySegment
  done: number
  target: number
}

const SEGMENTS: { segment: DailySegment; counts: TrainingEvent['type']; target: number }[] = [
  { segment: 'warmup', counts: 'cardValueAnswer', target: 15 },
  { segment: 'gauntlet', counts: 'trueCountAnswer', target: 5 },
  { segment: 'table', counts: 'handSettled', target: 4 },
]

export function createDailyTracker(): {
  onEvent(e: TrainingEvent): void
  progress(): DailyProgress
  finished(): boolean
} {
  let index = 0
  let done = 0
  let complete = false

  return {
    onEvent(e) {
      if (complete) return
      const seg = SEGMENTS[index]
      // Only the current segment's attempt event advances — a mid-play count
      // check or a stray drill answer from another segment is ignored.
      if (e.type !== seg.counts) return
      done++
      if (done < seg.target) return
      if (index === SEGMENTS.length - 1) {
        complete = true // progress stays at table 4/4
      } else {
        index++
        done = 0
      }
    },
    progress() {
      const seg = SEGMENTS[index]
      return { segment: seg.segment, done, target: seg.target }
    },
    finished() {
      return complete
    },
  }
}
