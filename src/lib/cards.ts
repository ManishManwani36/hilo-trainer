// Pure card primitives: types, deck/shoe construction, shuffle.
// No React, no DOM — see SPEC.md section 3.

export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs'
export type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K'

export interface Card {
  rank: Rank
  suit: Suit
}

export const RANKS: readonly Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']

export const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs']

/** A single standard 52-card deck, suit-major, rank order as RANKS. */
export function buildDeck(): Card[] {
  const deck: Card[] = []
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ rank, suit })
    }
  }
  return deck
}

/** `decks` concatenated standard decks (e.g. a 6-deck shoe = 312 cards). */
export function buildShoe(decks: number): Card[] {
  const shoe: Card[] = []
  for (let i = 0; i < decks; i++) {
    shoe.push(...buildDeck())
  }
  return shoe
}

/**
 * Fisher-Yates shuffle. Non-mutating — returns a new array, `arr` is untouched.
 * `rng` is injectable for deterministic tests; defaults to `Math.random`.
 */
export function shuffle<T>(arr: readonly T[], rng: () => number = Math.random): T[] {
  const result = arr.slice()
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = result[i]!
    result[i] = result[j]!
    result[j] = tmp
  }
  return result
}
