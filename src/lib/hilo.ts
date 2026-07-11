// Hi-Lo counting: card values, running count, true count, bet ramp.
// See SPEC.md section 1 (distilled knowledge) and section 4 (API contract).

import type { Card } from './cards.ts'

/** Hi-Lo value: 2-6 → +1, 7-9 → 0, 10/J/Q/K/A → -1. */
export function hiloValue(card: Card): -1 | 0 | 1 {
  switch (card.rank) {
    case '2':
    case '3':
    case '4':
    case '5':
    case '6':
      return 1
    case '7':
    case '8':
    case '9':
      return 0
    default:
      // '10', 'J', 'Q', 'K', 'A'
      return -1
  }
}

/** Sum of hiloValue over every card given. A complete deck nets to 0. */
export function runningCount(cards: readonly Card[]): number {
  let rc = 0
  for (const card of cards) {
    rc += hiloValue(card)
  }
  return rc
}

/** cardsRemaining/52, rounded to the nearest 0.5, floored at a minimum of 0.5. */
export function decksRemaining(cardsRemaining: number): number {
  const rounded = Math.round((cardsRemaining / 52) * 2) / 2
  return Math.max(0.5, rounded)
}

/** RC ÷ decks remaining, truncated toward zero ("ignore the remainder"). */
export function trueCount(rc: number, cardsRemaining: number): number {
  return Math.trunc(rc / decksRemaining(cardsRemaining))
}

/** Standard beginner bet ramp: clamp(TC - 1, 1, 8). */
export function suggestedBetUnits(tc: number): number {
  return Math.min(8, Math.max(1, tc - 1))
}
