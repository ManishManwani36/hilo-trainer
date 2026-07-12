// Tiny synchronous pub/sub for training events — the campaign's sensory system
// (SPEC Addendum A2). Screens emit at the moment the thing happens; campaign
// evaluators and anything else interested subscribe. Stats keep using stats.ts
// directly — this is additive, not a stats refactor.

import type { Outcome } from './blackjack.ts'
import type { DeckCount } from './settings.ts'

export type TrainingEvent =
  | { type: 'cardValueAnswer'; correct: boolean; ms: number }
  | { type: 'countdownFinish'; correct: boolean; seconds: number; speed: 'tap' | 'slow' | 'medium' | 'fast' }
  | { type: 'trueCountAnswer'; correct: boolean }
  | { type: 'handSettled'; outcomes: Outcome[]; decks: number }
  // Shoe depth + TC at check time let the reward engine price difficulty
  // (SPEC Addendum B2). Optional so older emitters/tests stay valid.
  | { type: 'countCheck'; correct: boolean; decks?: DeckCount; decksRemaining?: number; trueCount?: number }
  | { type: 'strategyDecision'; followedBook: boolean }
  | { type: 'peek' }
  | { type: 'shoeShuffled' }

type Listener = (e: TrainingEvent) => void

const listeners = new Set<Listener>()

/** Notify every current subscriber. A throwing subscriber never blocks the others. */
export function emit(e: TrainingEvent): void {
  for (const fn of listeners) {
    try {
      fn(e)
    } catch (err) {
      // A misbehaving subscriber (e.g. a campaign evaluator bug) must not break
      // other subscribers or the screen that emitted the event.
      console.error('[events] subscriber threw', err)
    }
  }
}

/** Subscribe to every training event. Returns an unsubscribe function. */
export function subscribe(fn: Listener): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
