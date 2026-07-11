import { describe, expect, it } from 'vitest'
import { buildDeck, buildShoe } from './cards.ts'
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
})

describe('runningCount', () => {
  it('a full deck nets to exactly 0 (balanced count)', () => {
    expect(runningCount(buildDeck())).toBe(0)
  })

  it('a full 6-deck shoe also nets to exactly 0', () => {
    expect(runningCount(buildShoe(6))).toBe(0)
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

describe('suggestedBetUnits', () => {
  it('clamps to [1, 8] via tc - 1', () => {
    expect(suggestedBetUnits(2)).toBe(1)
    expect(suggestedBetUnits(5)).toBe(4)
    expect(suggestedBetUnits(0)).toBe(1)
    expect(suggestedBetUnits(-10)).toBe(1)
    expect(suggestedBetUnits(9)).toBe(8)
    expect(suggestedBetUnits(100)).toBe(8)
  })
})
