import { describe, expect, it } from 'vitest'
import type { Card, Rank, Suit } from './cards.ts'
import { basicStrategy } from './strategy.ts'

function card(rank: Rank, suit: Suit = 'spades'): Card {
  return { rank, suit }
}

const FULL = { canDouble: true, canSplit: true }

describe('basicStrategy — required spot checks (SPEC section 7)', () => {
  it('16 v 10 → hit', () => {
    expect(basicStrategy([card('K'), card('6')], card('10'), FULL)).toBe('hit')
  })

  it('12 v 4 → stand', () => {
    expect(basicStrategy([card('10'), card('2')], card('4'), FULL)).toBe('stand')
  })

  it('12 v 2 → hit', () => {
    expect(basicStrategy([card('10'), card('2')], card('2'), FULL)).toBe('hit')
  })

  it('11 v 6 → double', () => {
    expect(basicStrategy([card('6'), card('5')], card('6'), FULL)).toBe('double')
  })

  it('11 v A → hit', () => {
    expect(basicStrategy([card('6'), card('5')], card('A'), FULL)).toBe('hit')
  })

  it('A7 v 9 → hit', () => {
    expect(basicStrategy([card('A'), card('7')], card('9'), FULL)).toBe('hit')
  })

  it('A7 v 3 → double', () => {
    expect(basicStrategy([card('A'), card('7')], card('3'), FULL)).toBe('double')
  })

  it('8,8 v A → split', () => {
    expect(basicStrategy([card('8'), card('8')], card('A'), FULL)).toBe('split')
  })

  it('9,9 v 7 → stand', () => {
    expect(basicStrategy([card('9'), card('9')], card('7'), FULL)).toBe('stand')
  })

  it('5,5 v 6 → double (played as hard 10, never split)', () => {
    expect(basicStrategy([card('5'), card('5')], card('6'), FULL)).toBe('double')
  })
})

describe('basicStrategy — hard totals', () => {
  it('5-8 always hit', () => {
    expect(basicStrategy([card('2'), card('3')], card('6'), FULL)).toBe('hit')
    expect(basicStrategy([card('4'), card('4')], card('2'), FULL)).toBe('hit') // not split-eligible bucket
  })

  it('9: double vs 3-6, else hit', () => {
    expect(basicStrategy([card('4'), card('5')], card('5'), FULL)).toBe('double')
    expect(basicStrategy([card('4'), card('5')], card('2'), FULL)).toBe('hit')
    expect(basicStrategy([card('4'), card('5')], card('7'), FULL)).toBe('hit')
  })

  it('10: double vs 2-9, else hit', () => {
    expect(basicStrategy([card('6'), card('4')], card('9'), FULL)).toBe('double')
    expect(basicStrategy([card('6'), card('4')], card('10'), FULL)).toBe('hit')
  })

  it('13-16: stand vs 2-6, else hit', () => {
    expect(basicStrategy([card('9'), card('4')], card('6'), FULL)).toBe('stand')
    expect(basicStrategy([card('9'), card('4')], card('7'), FULL)).toBe('hit')
  })

  it('17+: always stand', () => {
    expect(basicStrategy([card('10'), card('7')], card('A'), FULL)).toBe('stand')
  })
})

describe('basicStrategy — soft totals', () => {
  it('A2/A3: double vs 5-6, else hit', () => {
    expect(basicStrategy([card('A'), card('2')], card('5'), FULL)).toBe('double')
    expect(basicStrategy([card('A'), card('3')], card('4'), FULL)).toBe('hit')
  })

  it('A4/A5: double vs 4-6, else hit', () => {
    expect(basicStrategy([card('A'), card('4')], card('4'), FULL)).toBe('double')
    expect(basicStrategy([card('A'), card('5')], card('3'), FULL)).toBe('hit')
  })

  it('A6: double vs 3-6, else hit', () => {
    expect(basicStrategy([card('A'), card('6')], card('3'), FULL)).toBe('double')
    expect(basicStrategy([card('A'), card('6')], card('2'), FULL)).toBe('hit')
  })

  it('A8/A9: always stand', () => {
    expect(basicStrategy([card('A'), card('8')], card('6'), FULL)).toBe('stand')
    expect(basicStrategy([card('A'), card('9')], card('A'), FULL)).toBe('stand')
  })

  it('A7: stand vs 2/7/8', () => {
    expect(basicStrategy([card('A'), card('7')], card('2'), FULL)).toBe('stand')
    expect(basicStrategy([card('A'), card('7')], card('7'), FULL)).toBe('stand')
    expect(basicStrategy([card('A'), card('7')], card('8'), FULL)).toBe('stand')
  })
})

describe('basicStrategy — pairs', () => {
  it('A,A always splits regardless of dealer upcard', () => {
    expect(basicStrategy([card('A'), card('A')], card('2'), FULL)).toBe('split')
    expect(basicStrategy([card('A'), card('A')], card('A'), FULL)).toBe('split')
  })

  it('10-value pairs never split (played as hard 20 → stand)', () => {
    expect(basicStrategy([card('10'), card('K')], card('6'), FULL)).toBe('stand')
    expect(basicStrategy([card('Q'), card('J')], card('A'), FULL)).toBe('stand')
  })

  it('7,7: split vs 2-7, else hit as hard 14', () => {
    expect(basicStrategy([card('7'), card('7')], card('7'), FULL)).toBe('split')
    expect(basicStrategy([card('7'), card('7')], card('8'), FULL)).toBe('hit')
  })

  it('6,6: split vs 2-6, else hit as hard 12', () => {
    expect(basicStrategy([card('6'), card('6')], card('6'), FULL)).toBe('split')
    expect(basicStrategy([card('6'), card('6')], card('7'), FULL)).toBe('hit')
  })

  it('4,4: split vs 5-6, else hit as hard 8', () => {
    expect(basicStrategy([card('4'), card('4')], card('5'), FULL)).toBe('split')
    expect(basicStrategy([card('4'), card('4')], card('7'), FULL)).toBe('hit')
  })

  it('3,3 / 2,2: split vs 2-7, else hit', () => {
    expect(basicStrategy([card('3'), card('3')], card('7'), FULL)).toBe('split')
    expect(basicStrategy([card('2'), card('2')], card('8'), FULL)).toBe('hit')
  })

  it('canSplit false never splits, even a pair (falls through to hard-total logic)', () => {
    // 8,8 as hard 16 vs dealer 6 → stand (13-16: stand vs 2-6)
    expect(basicStrategy([card('8'), card('8')], card('6'), { canDouble: true, canSplit: false })).toBe('stand')
    // 8,8 as hard 16 vs dealer 9 → hit (outside 2-6)
    expect(basicStrategy([card('8'), card('8')], card('9'), { canDouble: true, canSplit: false })).toBe('hit')
  })
})

describe('basicStrategy — fallbacks when double unavailable', () => {
  const noDouble = { canDouble: false, canSplit: true }

  it('hard 9/10/11 → hit', () => {
    expect(basicStrategy([card('4'), card('5')], card('5'), noDouble)).toBe('hit') // 9 v 5
    expect(basicStrategy([card('6'), card('4')], card('5'), noDouble)).toBe('hit') // 10 v 5
    expect(basicStrategy([card('6'), card('5')], card('6'), noDouble)).toBe('hit') // 11 v 6
  })

  it('soft A2-A6 → hit', () => {
    expect(basicStrategy([card('A'), card('2')], card('5'), noDouble)).toBe('hit')
    expect(basicStrategy([card('A'), card('6')], card('3'), noDouble)).toBe('hit')
  })

  it('A7 → stand vs 3-6 (not hit)', () => {
    expect(basicStrategy([card('A'), card('7')], card('4'), noDouble)).toBe('stand')
    expect(basicStrategy([card('A'), card('7')], card('9'), noDouble)).toBe('hit')
  })
})
