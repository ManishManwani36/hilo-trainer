import { describe, expect, it } from 'vitest'
import { buildDeck, buildShoe, RANKS, SUITS, shuffle } from './cards.ts'
import type { Card } from './cards.ts'

describe('RANKS / SUITS', () => {
  it('has 13 ranks and 4 suits', () => {
    expect(RANKS).toHaveLength(13)
    expect(SUITS).toHaveLength(4)
  })
})

describe('buildDeck', () => {
  it('returns 52 cards', () => {
    expect(buildDeck()).toHaveLength(52)
  })

  it('covers every rank/suit combination exactly once', () => {
    const deck = buildDeck()
    const keys = new Set(deck.map((c) => `${c.rank}-${c.suit}`))
    expect(keys.size).toBe(52)
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        expect(keys.has(`${rank}-${suit}`)).toBe(true)
      }
    }
  })
})

describe('buildShoe', () => {
  it('concatenates N decks', () => {
    expect(buildShoe(1)).toHaveLength(52)
    expect(buildShoe(6)).toHaveLength(312)
  })

  it('each deck within the shoe is a full 52-card deck', () => {
    const shoe = buildShoe(2)
    const firstDeck = shoe.slice(0, 52)
    const secondDeck = shoe.slice(52, 104)
    expect(new Set(firstDeck.map((c) => `${c.rank}-${c.suit}`)).size).toBe(52)
    expect(new Set(secondDeck.map((c) => `${c.rank}-${c.suit}`)).size).toBe(52)
  })
})

describe('shuffle', () => {
  it('does not mutate the input array', () => {
    const original: readonly Card[] = buildDeck()
    const originalCopy = original.slice()
    shuffle(original, () => 0.42)
    expect(original).toEqual(originalCopy)
  })

  it('returns a new array reference', () => {
    const original = [1, 2, 3, 4]
    const result = shuffle(original, () => 0)
    expect(result).not.toBe(original)
  })

  it('preserves the same multiset of elements', () => {
    const deck = buildDeck()
    const result = shuffle(deck, () => 0.7)
    expect(result).toHaveLength(deck.length)
    const originalKeys = deck.map((c) => `${c.rank}-${c.suit}`).sort()
    const resultKeys = result.map((c) => `${c.rank}-${c.suit}`).sort()
    expect(resultKeys).toEqual(originalKeys)
  })

  it('is deterministic Fisher-Yates given a fixed rng', () => {
    // rng always returning 0 forces j=0 at every step: with [1,2,3,4] this is a fully
    // worked-out permutation, verifying the exact algorithm (not just "some shuffle").
    expect(shuffle([1, 2, 3, 4], () => 0)).toEqual([2, 3, 4, 1])
  })

  it('produces a different deterministic permutation for a different rng', () => {
    // rng always returning just-under-1 forces j=i (no-op swap) at every step: identity.
    expect(shuffle([1, 2, 3, 4], () => 0.999999)).toEqual([1, 2, 3, 4])
  })
})
