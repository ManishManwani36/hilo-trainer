import { describe, expect, it } from 'vitest'
import type { Card, Rank, Suit } from './cards.ts'
import type { Action } from './blackjack.ts'
import { basicStrategy } from './strategy.ts'

function card(rank: Rank, suit: Suit = 'spades'): Card {
  return { rank, suit }
}

interface StrategyOpts {
  canDouble: boolean
  canSplit: boolean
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

// ---------------------------------------------------------------------------
// Exhaustive chart, transcribed directly from SPEC.md section 5.
//
// Columns are always the 10 dealer-upcard buckets in order [2,3,4,5,6,7,8,9,10,A].
// Cell codes:
//   H = hit
//   S = stand
//   D = double, falls back to HIT when canDouble is false
//   Z = double, falls back to STAND when canDouble is false (soft A7 vs 3-6 only —
//       SPEC: "A7: double vs 3-6 (fallback stand)")
// `resolveCell` is the only place flag-state gating happens; everything else below is
// a literal transcription of the table in SPEC section 5.
// ---------------------------------------------------------------------------

type Cell = 'H' | 'S' | 'D' | 'Z'

const DEALER_BUCKETS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const

function bucketLabel(bucket: number): Rank {
  if (bucket === 11) return 'A'
  if (bucket === 10) return '10'
  return String(bucket) as Rank
}

function dealerCard(bucket: number): Card {
  return card(bucketLabel(bucket))
}

function resolveCell(cell: Cell, canDouble: boolean): Action {
  switch (cell) {
    case 'H':
      return 'hit'
    case 'S':
      return 'stand'
    case 'D':
      return canDouble ? 'double' : 'hit'
    case 'Z':
      return canDouble ? 'double' : 'stand'
  }
}

// Hard totals (no usable ace). SPEC: "5–8: hit. 9: double vs 3-6, else hit. 10: double
// vs 2-9, else hit. 11: double vs 2-10, hit vs A. 12: stand vs 4-6, else hit. 13-16:
// stand vs 2-6, else hit. 17+: stand."
//
// Row 4 is one total below the SPEC's stated 5-8 band. It's only reachable via the
// 2,2 pair fallback (unsplit 2,2 = hard 4) — trivially "hit" like the rest of that
// band, since standing on a hard 4 is never sound and the SPEC's hit-only zone has no
// upper-bust risk that would change below 5.
const HARD_CHART: Record<number, Cell[]> = {
  4: ['H', 'H', 'H', 'H', 'H', 'H', 'H', 'H', 'H', 'H'],
  5: ['H', 'H', 'H', 'H', 'H', 'H', 'H', 'H', 'H', 'H'],
  6: ['H', 'H', 'H', 'H', 'H', 'H', 'H', 'H', 'H', 'H'],
  7: ['H', 'H', 'H', 'H', 'H', 'H', 'H', 'H', 'H', 'H'],
  8: ['H', 'H', 'H', 'H', 'H', 'H', 'H', 'H', 'H', 'H'],
  9: ['H', 'D', 'D', 'D', 'D', 'H', 'H', 'H', 'H', 'H'],
  10: ['D', 'D', 'D', 'D', 'D', 'D', 'D', 'D', 'H', 'H'],
  11: ['D', 'D', 'D', 'D', 'D', 'D', 'D', 'D', 'D', 'H'],
  12: ['H', 'H', 'S', 'S', 'S', 'H', 'H', 'H', 'H', 'H'],
  13: ['S', 'S', 'S', 'S', 'S', 'H', 'H', 'H', 'H', 'H'],
  14: ['S', 'S', 'S', 'S', 'S', 'H', 'H', 'H', 'H', 'H'],
  15: ['S', 'S', 'S', 'S', 'S', 'H', 'H', 'H', 'H', 'H'],
  16: ['S', 'S', 'S', 'S', 'S', 'H', 'H', 'H', 'H', 'H'],
  17: ['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S'],
  18: ['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S'],
  19: ['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S'],
  20: ['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S'],
  21: ['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S'],
}

// Soft totals (ace counted as 11). SPEC: "A2/A3: double vs 5-6, else hit. A4/A5: double
// vs 4-6, else hit. A6: double vs 3-6, else hit. A7: double vs 3-6 (fallback stand),
// stand vs 2/7/8, hit vs 9/10/A. A8/A9: stand."
//
// Row 12 (soft 12) is one total below the SPEC's stated soft table, which starts at
// A2 = 13. It's only reachable via the A,A pair fallback when canSplit is false
// (unsplit A,A = soft 12). Not SPEC-mandated as such, but the only defensible reading:
// it's the weakest possible soft hand, strictly worse than A2, so it takes the same
// "else hit" action every total in the table falls back to. strategy.ts's own comment
// makes the identical call.
const SOFT_CHART: Record<number, Cell[]> = {
  12: ['H', 'H', 'H', 'H', 'H', 'H', 'H', 'H', 'H', 'H'],
  13: ['H', 'H', 'H', 'D', 'D', 'H', 'H', 'H', 'H', 'H'], // A2
  14: ['H', 'H', 'H', 'D', 'D', 'H', 'H', 'H', 'H', 'H'], // A3
  15: ['H', 'H', 'D', 'D', 'D', 'H', 'H', 'H', 'H', 'H'], // A4
  16: ['H', 'H', 'D', 'D', 'D', 'H', 'H', 'H', 'H', 'H'], // A5
  17: ['H', 'D', 'D', 'D', 'D', 'H', 'H', 'H', 'H', 'H'], // A6
  18: ['S', 'Z', 'Z', 'Z', 'Z', 'S', 'S', 'H', 'H', 'H'], // A7
  19: ['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S'], // A8
  20: ['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S'], // A9
}

function expectedHard(total: number, bucket: number, canDouble: boolean): Action {
  const row = HARD_CHART[total]
  if (!row) throw new Error(`no HARD_CHART row for total ${total}`)
  return resolveCell(row[bucket - 2]!, canDouble)
}

function expectedSoft(total: number, bucket: number, canDouble: boolean): Action {
  const row = SOFT_CHART[total]
  if (!row) throw new Error(`no SOFT_CHART row for total ${total}`)
  return resolveCell(row[bucket - 2]!, canDouble)
}

// Pairs. SPEC: "A,A / 8,8: always split. 10s: never. 9,9: split vs 2-6 and 8-9; stand
// vs 7/10/A. 7,7: split vs 2-7. 6,6: split vs 2-6. 5,5: never (play as hard 10). 4,4:
// split vs 5-6. 3,3 / 2,2: split vs 2-7." A pair that doesn't split (either because
// canSplit is false, or the dealer bucket is outside its split range) is played as its
// plain hard/soft total — the SPEC says so explicitly for 5,5 ("play as hard 10") and
// the same logic is the only sane reading for every other non-splitting pair.
const PAIR_RULES: Record<string, { split: 'always' | number[]; fallbackTotal: number; fallbackSoft: boolean }> = {
  '2': { split: [2, 3, 4, 5, 6, 7], fallbackTotal: 4, fallbackSoft: false },
  '3': { split: [2, 3, 4, 5, 6, 7], fallbackTotal: 6, fallbackSoft: false },
  '4': { split: [5, 6], fallbackTotal: 8, fallbackSoft: false },
  '5': { split: [], fallbackTotal: 10, fallbackSoft: false },
  '6': { split: [2, 3, 4, 5, 6], fallbackTotal: 12, fallbackSoft: false },
  '7': { split: [2, 3, 4, 5, 6, 7], fallbackTotal: 14, fallbackSoft: false },
  '8': { split: 'always', fallbackTotal: 16, fallbackSoft: false },
  '9': { split: [2, 3, 4, 5, 6, 8, 9], fallbackTotal: 18, fallbackSoft: false },
  '10': { split: [], fallbackTotal: 20, fallbackSoft: false },
  A: { split: 'always', fallbackTotal: 12, fallbackSoft: true },
}

const PAIR_RANKS: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'A']

function expectedPair(rank: Rank, bucket: number, opts: StrategyOpts): Action {
  const rule = PAIR_RULES[rank]!
  const splits = rule.split === 'always' || rule.split.includes(bucket)
  if (opts.canSplit && splits) return 'split'
  return rule.fallbackSoft
    ? expectedSoft(rule.fallbackTotal, bucket, opts.canDouble)
    : expectedHard(rule.fallbackTotal, bucket, opts.canDouble)
}

const FLAG_COMBOS: { label: string; opts: StrategyOpts }[] = [
  { label: 'canDouble+canSplit', opts: { canDouble: true, canSplit: true } },
  { label: 'canDouble only', opts: { canDouble: true, canSplit: false } },
  { label: 'canSplit only', opts: { canDouble: false, canSplit: true } },
  { label: 'neither flag', opts: { canDouble: false, canSplit: false } },
]

// Two (or, where a 2-card combo would collide with a pair, three) non-pair cards
// summing to `total`, hard (no ace). Kept deliberately off any matching-rank pair so
// pair-detection never fires regardless of canSplit.
const HARD_HAND_RANKS: Record<number, Rank[]> = {
  5: ['2', '3'],
  6: ['2', '4'],
  7: ['2', '5'],
  8: ['2', '6'],
  9: ['4', '5'],
  10: ['4', '6'],
  11: ['5', '6'],
  12: ['10', '2'],
  13: ['10', '3'],
  14: ['10', '4'],
  15: ['10', '5'],
  16: ['10', '6'],
  17: ['10', '7'],
  18: ['10', '8'],
  19: ['10', '9'],
  20: ['5', '7', '8'],
  21: ['6', '7', '8'],
}

function hardHandCards(total: number): Card[] {
  const ranks = HARD_HAND_RANKS[total]
  if (!ranks) throw new Error(`no hard-hand fixture for total ${total}`)
  return ranks.map((r) => card(r))
}

function softHandCards(total: number): Card[] {
  // A2..A9 → total 13..20
  const other = String(total - 11) as Rank
  return [card('A'), card(other)]
}

type Case = [string, Card[], Card, StrategyOpts, Action]

const hardCases: Case[] = []
for (const total of Object.keys(HARD_HAND_RANKS).map(Number)) {
  for (const bucket of DEALER_BUCKETS) {
    for (const flags of FLAG_COMBOS) {
      const expected = expectedHard(total, bucket, flags.opts.canDouble)
      hardCases.push([`hard ${total} vs ${bucketLabel(bucket)} (${flags.label}) → ${expected}`, hardHandCards(total), dealerCard(bucket), flags.opts, expected])
    }
  }
}

const softCases: Case[] = []
for (let total = 13; total <= 20; total++) {
  for (const bucket of DEALER_BUCKETS) {
    for (const flags of FLAG_COMBOS) {
      const expected = expectedSoft(total, bucket, flags.opts.canDouble)
      softCases.push([`soft A,${total - 11} vs ${bucketLabel(bucket)} (${flags.label}) → ${expected}`, softHandCards(total), dealerCard(bucket), flags.opts, expected])
    }
  }
}

const pairCases: Case[] = []
for (const rank of PAIR_RANKS) {
  for (const bucket of DEALER_BUCKETS) {
    for (const flags of FLAG_COMBOS) {
      const expected = expectedPair(rank, bucket, flags.opts)
      pairCases.push([`pair ${rank},${rank} vs ${bucketLabel(bucket)} (${flags.label}) → ${expected}`, [card(rank), card(rank)], dealerCard(bucket), flags.opts, expected])
    }
  }
}

describe('basicStrategy — full hard-totals chart (SPEC section 5), every dealer upcard × flag state', () => {
  it.each(hardCases)('%s', (_name, cards, dealerUp, opts, expected) => {
    expect(basicStrategy(cards, dealerUp, opts)).toBe(expected)
  })
})

describe('basicStrategy — full soft-totals chart (SPEC section 5), every dealer upcard × flag state', () => {
  it.each(softCases)('%s', (_name, cards, dealerUp, opts, expected) => {
    expect(basicStrategy(cards, dealerUp, opts)).toBe(expected)
  })
})

describe('basicStrategy — full pairs chart (SPEC section 5), every dealer upcard × flag state', () => {
  it.each(pairCases)('%s', (_name, cards, dealerUp, opts, expected) => {
    expect(basicStrategy(cards, dealerUp, opts)).toBe(expected)
  })
})

describe('basicStrategy — 10-value ranks (10/J/Q/K) are equivalent everywhere (SPEC section 5, closing note)', () => {
  const tenValueRanks: Rank[] = ['10', 'J', 'Q', 'K']

  it('as dealer upcard: hard 16 vs any 10-value upcard → hit, identically', () => {
    for (const rank of tenValueRanks) {
      expect(basicStrategy([card('9'), card('7')], card(rank), FULL)).toBe('hit')
    }
  })

  it('as a player pair, any two 10-value ranks never split (played as hard 20 → stand)', () => {
    for (const a of tenValueRanks) {
      for (const b of tenValueRanks) {
        expect(basicStrategy([card(a), card(b)], card('6'), FULL)).toBe('stand')
      }
    }
  })
})
