// Basic strategy chart (6-deck, S17, DAS) — see SPEC.md section 5 for the exact table.
// Pure decision function: given a hand, the dealer's upcard, and which actions are
// currently legal, return the single best Action.

import type { Card, Rank } from './cards.ts'
import type { Action } from './blackjack.ts'
import { handValue } from './blackjack.ts'

interface StrategyOpts {
  canDouble: boolean
  canSplit: boolean
}

function isTenValue(rank: Rank): boolean {
  return rank === '10' || rank === 'J' || rank === 'Q' || rank === 'K'
}

function pairKeyOf(card: Card): string {
  return isTenValue(card.rank) ? 'T' : card.rank
}

function isPairCards(cards: readonly Card[]): boolean {
  return cards.length === 2 && pairKeyOf(cards[0]!) === pairKeyOf(cards[1]!)
}

/** Dealer upcard bucketed to 2-10 (10-value cards) or 11 (ace). */
function dealerBucket(card: Card): number {
  if (card.rank === 'A') return 11
  if (isTenValue(card.rank)) return 10
  return Number(card.rank)
}

function chooseDoubleOrHit(inRange: boolean, opts: StrategyOpts): Action {
  return opts.canDouble && inRange ? 'double' : 'hit'
}

/** Hard totals (no usable ace). Section 5, "Hard totals". */
function hardStrategy(total: number, bucket: number, opts: StrategyOpts): Action {
  if (total <= 8) return 'hit'
  if (total === 9) return chooseDoubleOrHit(bucket >= 3 && bucket <= 6, opts)
  if (total === 10) return chooseDoubleOrHit(bucket >= 2 && bucket <= 9, opts)
  if (total === 11) return chooseDoubleOrHit(bucket >= 2 && bucket <= 10, opts)
  if (total === 12) return bucket >= 4 && bucket <= 6 ? 'stand' : 'hit'
  if (total <= 16) return bucket >= 2 && bucket <= 6 ? 'stand' : 'hit'
  return 'stand' // 17+
}

/** Soft totals (ace counted as 11). Section 5, "Soft totals". */
function softStrategy(total: number, bucket: number, opts: StrategyOpts): Action {
  // Soft 12 (A,A played unsplit) isn't in the table — no double/stand rule applies to
  // it, so it plays like the weakest soft hand: hit. See README ambiguity notes.
  if (total <= 12) return 'hit'
  if (total <= 14) return chooseDoubleOrHit(bucket >= 5 && bucket <= 6, opts) // A2/A3
  if (total <= 16) return chooseDoubleOrHit(bucket >= 4 && bucket <= 6, opts) // A4/A5
  if (total === 17) return chooseDoubleOrHit(bucket >= 3 && bucket <= 6, opts) // A6
  if (total === 18) {
    // A7: double vs 3-6 (fallback stand when double unavailable), stand vs 2/7/8, hit vs 9/10/A.
    if (bucket >= 3 && bucket <= 6) return opts.canDouble ? 'double' : 'stand'
    if (bucket === 2 || bucket === 7 || bucket === 8) return 'stand'
    return 'hit'
  }
  return 'stand' // A8/A9/A10 (19-21)
}

/** Pairs. Returns null when the pair doesn't split, so the caller falls through to hard/soft. Section 5, "Pairs". */
function pairStrategy(rank: Rank, bucket: number): Action | null {
  const key = pairKeyOf({ rank, suit: 'spades' })
  switch (key) {
    case 'A':
    case '8':
      return 'split'
    case '9':
      if ((bucket >= 2 && bucket <= 6) || bucket === 8 || bucket === 9) return 'split'
      return 'stand' // vs 7, 10, A
    case '7':
      return bucket >= 2 && bucket <= 7 ? 'split' : null
    case '6':
      return bucket >= 2 && bucket <= 6 ? 'split' : null
    case '4':
      return bucket >= 5 && bucket <= 6 ? 'split' : null
    case '3':
    case '2':
      return bucket >= 2 && bucket <= 7 ? 'split' : null
    default:
      // '5' (never split, plays as hard 10) and 'T' (10s, never split, hard 20).
      return null
  }
}

export function basicStrategy(cards: readonly Card[], dealerUp: Card, opts: { canDouble: boolean; canSplit: boolean }): Action {
  const bucket = dealerBucket(dealerUp)

  if (opts.canSplit && isPairCards(cards)) {
    const pairAction = pairStrategy(cards[0]!.rank, bucket)
    if (pairAction) return pairAction
  }

  const value = handValue(cards)
  return value.soft ? softStrategy(value.total, bucket, opts) : hardStrategy(value.total, bucket, opts)
}
