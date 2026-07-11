import { describe, expect, it } from 'vitest'
import { buildDeck, buildShoe, RANKS, SUITS } from './cards.ts'
import type { Card, Rank, Suit } from './cards.ts'
import { decksRemaining, hiloValue, runningCount, suggestedBetUnits, trueCount } from './hilo.ts'

function card(rank: Rank, suit: Suit = 'spades'): Card {
  return { rank, suit }
}

describe('hiloValue', () => {
  const expected: Record<Rank, -1 | 0 | 1> = {
    '2': 1,
    '3': 1,
    '4': 1,
    '5': 1,
    '6': 1,
    '7': 0,
    '8': 0,
    '9': 0,
    '10': -1,
    J: -1,
    Q: -1,
    K: -1,
    A: -1,
  }

  for (const [rank, value] of Object.entries(expected) as [Rank, -1 | 0 | 1][]) {
    it(`${rank} → ${value}`, () => {
      expect(hiloValue(card(rank))).toBe(value)
    })
  }

  it('returns correct value regardless of suit (all 52 rank+suit combos)', () => {
    // Test all 52 combinations to ensure suit doesn't affect value
    for (const rank of RANKS) {
      for (const suit of SUITS) {
        const value = hiloValue({ rank, suit })
        expect(value).toBe(expected[rank as Rank])
      }
    }
  })
})

describe('runningCount', () => {
  it('a full deck nets to exactly 0 (balanced count)', () => {
    expect(runningCount(buildDeck())).toBe(0)
  })

  it('multi-deck shoes net to exactly 0 (balanced count)', () => {
    expect(runningCount(buildShoe(1))).toBe(0)
    expect(runningCount(buildShoe(2))).toBe(0)
    expect(runningCount(buildShoe(3))).toBe(0)
    expect(runningCount(buildShoe(6))).toBe(0)
    expect(runningCount(buildShoe(8))).toBe(0)
    expect(runningCount(buildShoe(13))).toBe(0)
  })

  it('sums hiloValue across an arbitrary set of cards', () => {
    // 2,3,4 (+1 each) + K,A (-1 each) = +3 - 2 = 1
    const cards = [card('2'), card('3'), card('4'), card('K'), card('A')]
    expect(runningCount(cards)).toBe(1)
  })

  it('empty hand is 0', () => {
    expect(runningCount([])).toBe(0)
  })
})

describe('decksRemaining', () => {
  it('rounds cardsRemaining/52 to the nearest 0.5', () => {
    expect(decksRemaining(260)).toBe(5)
    expect(decksRemaining(52)).toBe(1)
    expect(decksRemaining(156)).toBe(3)
    expect(decksRemaining(130)).toBe(2.5)
  })

  it('floors at a minimum of 0.5', () => {
    expect(decksRemaining(10)).toBe(0.5)
    expect(decksRemaining(0)).toBe(0.5)
  })

  it('breaks half-increment ties (x.5 before the final /2) consistently', () => {
    // 13 cards → 0.25 decks → *2 = 0.5 → round → 1 → /2 = 0.5
    expect(decksRemaining(13)).toBe(0.5)
    // 39 cards → 0.75 decks → *2 = 1.5 → round → 2 → /2 = 1
    expect(decksRemaining(39)).toBe(1)
  })

  it('handles all critical boundary cases', () => {
    // 1 card left → 0.019 decks → min 0.5
    expect(decksRemaining(1)).toBe(0.5)
    // 13 cards (1/4 deck)
    expect(decksRemaining(13)).toBe(0.5)
    // 26 cards (1/2 deck)
    expect(decksRemaining(26)).toBe(0.5)
    // 52 cards (1 full deck)
    expect(decksRemaining(52)).toBe(1)
    // 78 cards (1.5 decks)
    expect(decksRemaining(78)).toBe(1.5)
    // 312 cards (6-deck shoe)
    expect(decksRemaining(312)).toBe(6)
  })
})

describe('trueCount — video fixtures (verbatim)', () => {
  it('RC 10, 5 decks left → TC 2', () => {
    expect(trueCount(10, 5 * 52)).toBe(2)
  })

  it('RC 10, 1 deck left → TC 10', () => {
    expect(trueCount(10, 1 * 52)).toBe(10)
  })

  it('RC 15, 3 decks left → TC 5', () => {
    expect(trueCount(15, 3 * 52)).toBe(5)
  })

  it('RC −12, 4 decks left → TC −3', () => {
    expect(trueCount(-12, 4 * 52)).toBe(-3)
  })

  it('RC 8, 3 decks left → TC 2 (ignore remainder)', () => {
    expect(trueCount(8, 3 * 52)).toBe(2)
  })
})

describe('trueCount — negative fractional RC', () => {
  it('truncates toward zero, not floors (RC -7, 3 decks left → TC -2, not -3)', () => {
    expect(trueCount(-7, 3 * 52)).toBe(-2)
  })

  it('handles negative RC truncation across multiple deck configurations', () => {
    // RC -5, 2 decks left → -5/2 = -2.5 → truncate toward 0 → -2
    expect(trueCount(-5, 2 * 52)).toBe(-2)
    // RC -11, 2 decks left → -11/2 = -5.5 → truncate toward 0 → -5
    expect(trueCount(-11, 2 * 52)).toBe(-5)
    // RC -3, 1 deck left → -3/1 = -3
    expect(trueCount(-3, 1 * 52)).toBe(-3)
    // RC -9, 4 decks left → -9/4 = -2.25 → truncate toward 0 → -2
    expect(trueCount(-9, 4 * 52)).toBe(-2)
  })
})

describe('suggestedBetUnits', () => {
  it('clamps to [1, 8] via tc - 1', () => {
    expect(suggestedBetUnits(2)).toBe(1)
    expect(suggestedBetUnits(5)).toBe(4)
    expect(suggestedBetUnits(0)).toBe(1)
    expect(suggestedBetUnits(-10)).toBe(1)
    expect(suggestedBetUnits(9)).toBe(8)
    expect(suggestedBetUnits(100)).toBe(8)
  })

  it('full ramp from TC -5 to 12', () => {
    // TC -5 → tc - 1 = -6, clamp to [1, 8] → 1
    expect(suggestedBetUnits(-5)).toBe(1)
    // TC -2 → tc - 1 = -3, clamp to [1, 8] → 1
    expect(suggestedBetUnits(-2)).toBe(1)
    // TC 0 → tc - 1 = -1, clamp to [1, 8] → 1
    expect(suggestedBetUnits(0)).toBe(1)
    // TC 1 → tc - 1 = 0, clamp to [1, 8] → 1
    expect(suggestedBetUnits(1)).toBe(1)
    // TC 2 → tc - 1 = 1, clamp to [1, 8] → 1
    expect(suggestedBetUnits(2)).toBe(1)
    // TC 3 → tc - 1 = 2, clamp to [1, 8] → 2
    expect(suggestedBetUnits(3)).toBe(2)
    // TC 4 → tc - 1 = 3, clamp to [1, 8] → 3
    expect(suggestedBetUnits(4)).toBe(3)
    // TC 5 → tc - 1 = 4, clamp to [1, 8] → 4
    expect(suggestedBetUnits(5)).toBe(4)
    // TC 6 → tc - 1 = 5, clamp to [1, 8] → 5
    expect(suggestedBetUnits(6)).toBe(5)
    // TC 7 → tc - 1 = 6, clamp to [1, 8] → 6
    expect(suggestedBetUnits(7)).toBe(6)
    // TC 8 → tc - 1 = 7, clamp to [1, 8] → 7
    expect(suggestedBetUnits(8)).toBe(7)
    // TC 9 → tc - 1 = 8, clamp to [1, 8] → 8
    expect(suggestedBetUnits(9)).toBe(8)
    // TC 10 → tc - 1 = 9, clamp to [1, 8] → 8
    expect(suggestedBetUnits(10)).toBe(8)
    // TC 11 → tc - 1 = 10, clamp to [1, 8] → 8
    expect(suggestedBetUnits(11)).toBe(8)
    // TC 12 → tc - 1 = 11, clamp to [1, 8] → 8
    expect(suggestedBetUnits(12)).toBe(8)
  })
})
