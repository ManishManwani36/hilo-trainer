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

  it('multi-deck shoes maintain consistent structure', () => {
    // Verify that each deck in a multi-deck shoe is identical
    const shoe = buildShoe(3)
    const baseDeck = buildDeck()

    for (let deckIdx = 0; deckIdx < 3; deckIdx++) {
      const offset = deckIdx * 52
      for (let i = 0; i < 52; i++) {
        const shoeCard = shoe[offset + i]
        const baseCard = baseDeck[i]
        expect(shoeCard).toEqual(baseCard)
      }
    }
  })

  it('handles large multi-deck shoes (up to 13 decks)', () => {
    const shoe = buildShoe(13)
    expect(shoe).toHaveLength(13 * 52)

    // Verify all cards are present
    const cards = new Map<string, number>()
    for (const c of shoe) {
      const id = `${c.rank}-${c.suit}`
      cards.set(id, (cards.get(id) ?? 0) + 1)
    }

    // Each card should appear exactly 13 times
    expect(cards.size).toBe(52)
    for (const count of cards.values()) {
      expect(count).toBe(13)
    }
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

  it('is deterministic: same seeded rng produces identical shuffles', () => {
    const deck = buildDeck()
    const rng1 = seedableRng(12345)
    const rng2 = seedableRng(12345)

    const shuffle1 = shuffle(deck, () => rng1())
    const shuffle2 = shuffle(deck, () => rng2())

    expect(shuffle1).toEqual(shuffle2)
  })

  it('produces different shuffles with different seeds', () => {
    const deck = buildDeck()
    const rng1 = seedableRng(11111)
    const rng2 = seedableRng(22222)

    const shuffle1 = shuffle(deck, () => rng1())
    const shuffle2 = shuffle(deck, () => rng2())

    // They should both be valid permutations
    expect(shuffle1).toHaveLength(52)
    expect(shuffle2).toHaveLength(52)
    // But different (extremely unlikely to be the same by chance)
    expect(shuffle1).not.toEqual(shuffle2)
  })

  it('produces a valid permutation (no duplicates, no missing elements)', () => {
    const deck = buildDeck()
    const rng = seedableRng(42)
    const shuffled = shuffle(deck, () => rng())

    // Every card should appear exactly once
    const cardIds = new Map<string, number>()
    for (const card of shuffled) {
      const id = `${card.rank}-${card.suit}`
      cardIds.set(id, (cardIds.get(id) ?? 0) + 1)
    }

    expect(cardIds.size).toBe(52)
    for (const count of cardIds.values()) {
      expect(count).toBe(1)
    }
  })
})

/**
 * Minimal seeded RNG for deterministic shuffle testing.
 * Uses linear congruential generator: (seed * 1103515245 + 12345) % 2^31
 */
function seedableRng(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff
    return state / 0x7fffffff
  }
}
