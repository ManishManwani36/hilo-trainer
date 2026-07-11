import { describe, expect, it } from 'vitest'
import type { Card, Rank, Suit } from './cards.ts'
import {
  act,
  availableActions,
  deal,
  handValue,
  isBlackjack,
  isBust,
  newGame,
  nextRound,
  visibleCards,
} from './blackjack.ts'
import type { GameState } from './blackjack.ts'

function card(rank: Rank, suit: Suit = 'spades'): Card {
  return { rank, suit }
}

/** A 1-deck game with default bankroll/unit, shoe replaced by an exact draw sequence. */
function stateWithShoe(shoe: Card[]): GameState {
  return { ...newGame({ decks: 1 }), shoe }
}

describe('handValue', () => {
  it('sums non-ace cards, 10-value ranks count as 10', () => {
    expect(handValue([card('7'), card('7')])).toEqual({ total: 14, soft: false })
    expect(handValue([card('K'), card('Q')])).toEqual({ total: 20, soft: false })
  })

  it('counts a single ace as 11 (soft) when it fits', () => {
    expect(handValue([card('A'), card('K')])).toEqual({ total: 21, soft: true })
  })

  it('demotes an ace to 1 when 11 would bust', () => {
    // A,6,6 = 11+6+6=23 → demote ace → 13, hard
    expect(handValue([card('A'), card('6'), card('6')])).toEqual({ total: 13, soft: false })
  })

  it('A,A is soft 12 (one ace demoted immediately)', () => {
    expect(handValue([card('A'), card('A')])).toEqual({ total: 12, soft: true })
  })

  it('bust totals are still reported (soft:false once every ace is demoted)', () => {
    expect(handValue([card('K'), card('Q'), card('5')])).toEqual({ total: 25, soft: false })
  })
})

describe('isBlackjack', () => {
  it('true for a 2-card 21', () => {
    expect(isBlackjack([card('A'), card('K')])).toBe(true)
  })

  it('false for a non-21 2-card hand', () => {
    expect(isBlackjack([card('10'), card('10')])).toBe(false)
  })

  it('false for a 3-card 21 (not a natural)', () => {
    expect(isBlackjack([card('7'), card('7'), card('7')])).toBe(false)
  })
})

describe('isBust', () => {
  it('true over 21', () => {
    expect(isBust([card('10'), card('9'), card('5')])).toBe(true)
  })

  it('false at or under 21', () => {
    expect(isBust([card('10'), card('9')])).toBe(false)
    expect(isBust([card('10'), card('A')])).toBe(false)
  })
})

describe('newGame', () => {
  it('defaults to a 6-deck shoe, 1000 bankroll, 25 unit, betting phase', () => {
    const state = newGame()
    expect(state.shoe).toHaveLength(312)
    expect(state.bankroll).toBe(1000)
    expect(state.unit).toBe(25)
    expect(state.phase).toBe('betting')
    expect(state.hands).toEqual([])
    expect(state.dealer).toEqual([])
    expect(state.dealt).toBe(0)
    expect(state.roundsPlayed).toBe(0)
    expect(state.needsShuffle).toBe(false)
    expect(state.results).toBeNull()
    expect(state.holeRevealed).toBe(false)
    expect(state.activeHand).toBe(0)
  })

  it('honors opts overrides', () => {
    const state = newGame({ decks: 2, bankroll: 500, unit: 10 })
    expect(state.shoe).toHaveLength(104)
    expect(state.bankroll).toBe(500)
    expect(state.unit).toBe(10)
  })
})

describe('deal', () => {
  it('deals player/dealer 2 cards each in order, moves to player phase', () => {
    const state = stateWithShoe([card('9'), card('6'), card('7'), card('5')])
    const result = deal(state, 2)

    expect(result.phase).toBe('player')
    expect(result.dealt).toBe(4)
    expect(result.hands).toHaveLength(1)
    expect(result.hands[0]).toEqual({
      cards: [card('9'), card('7')],
      bet: 50, // 2 units * 25
      doubled: false,
      done: false,
      fromSplit: false,
    })
    expect(result.dealer).toEqual([card('6'), card('5')])
    expect(result.holeRevealed).toBe(false)
    expect(result.activeHand).toBe(0)
    expect(result.results).toBeNull()
    expect(result.bankroll).toBe(1000)
    expect(result.needsShuffle).toBe(false)
  })

  it('throws outside the betting phase', () => {
    const state = deal(stateWithShoe([card('9'), card('6'), card('7'), card('5')]), 1)
    expect(() => deal(state, 1)).toThrow()
  })

  it('player natural blackjack settles immediately, pays 3:2, dealer does not draw further', () => {
    // padded to a full 52-card shoe so 4 dealt cards stays nowhere near the 75% cut card
    const state = stateWithShoe([card('A'), card('5'), card('K'), card('9'), ...Array.from({ length: 48 }, () => card('2'))])
    const result = deal(state, 2) // bet = 50

    expect(result.phase).toBe('settled')
    expect(result.holeRevealed).toBe(true)
    expect(result.dealer).toEqual([card('5'), card('9')]) // unchanged — dealer never drew
    expect(result.results).toEqual([{ outcome: 'blackjack', delta: 75 }])
    expect(result.bankroll).toBe(1075)
    expect(result.roundsPlayed).toBe(1)
    expect(result.needsShuffle).toBe(false)
  })

  it('dealer natural blackjack settles immediately, player loses', () => {
    const state = stateWithShoe([card('9'), card('A'), card('7'), card('K')])
    const result = deal(state, 2) // bet = 50

    expect(result.phase).toBe('settled')
    expect(result.holeRevealed).toBe(true)
    expect(result.dealer).toEqual([card('A'), card('K')])
    expect(result.results).toEqual([{ outcome: 'lose', delta: -50 }])
    expect(result.bankroll).toBe(950)
  })

  it('both natural → push', () => {
    const state = stateWithShoe([card('A'), card('A'), card('K'), card('K')])
    const result = deal(state, 2)

    expect(result.phase).toBe('settled')
    expect(result.results).toEqual([{ outcome: 'push', delta: 0 }])
    expect(result.bankroll).toBe(1000)
  })
})

describe('act — S17 (dealer stands on soft 17)', () => {
  it('dealer with soft 17 does not draw a third card', () => {
    // player 9,7=16 (not natural); dealer up=6, hole=A → soft 17
    const state = stateWithShoe([card('9'), card('6'), card('7'), card('A')])
    const dealt = deal(state, 1) // bet = 25
    expect(dealt.phase).toBe('player')

    const settled = act(dealt, 'stand')

    expect(settled.phase).toBe('settled')
    expect(settled.dealer).toEqual([card('6'), card('A')]) // no third card drawn
    expect(handValue(settled.dealer)).toEqual({ total: 17, soft: true })
    expect(settled.results).toEqual([{ outcome: 'lose', delta: -25 }]) // 16 < 17
    expect(settled.bankroll).toBe(975)
  })
})

describe('act — bust settles -bet, dealer still reveals without drawing', () => {
  it('all-bust hands settle without the dealer taking another card', () => {
    // player 9,7=16; dealer up=6, hole=2 (=8, would need to draw if hand were alive)
    const state = stateWithShoe([card('9'), card('6'), card('7'), card('2'), card('K')])
    const dealt = deal(state, 1) // bet = 25
    const busted = act(dealt, 'hit') // 9,7,K = 26 → bust

    expect(busted.phase).toBe('settled')
    expect(busted.hands[0]?.done).toBe(true)
    expect(isBust(busted.hands[0]!.cards)).toBe(true)
    expect(busted.dealer).toEqual([card('6'), card('2')]) // unchanged — dealer never drew
    expect(busted.holeRevealed).toBe(true) // still reveals despite not drawing
    expect(busted.results).toEqual([{ outcome: 'lose', delta: -25 }])
    expect(busted.bankroll).toBe(975)
  })
})

describe('act — double', () => {
  it('doubles the bet, draws exactly one card, ends the hand', () => {
    // player 6,5=11; dealer up=5, hole=9=14 (must draw); double-draw=K → 21; dealer draws 4 → 18
    const state = stateWithShoe([card('6'), card('5'), card('5'), card('9'), card('K'), card('4')])
    const dealt = deal(state, 1) // bet = 25
    expect(availableActions(dealt)).toEqual(['hit', 'stand', 'double'])

    const result = act(dealt, 'double')

    expect(result.phase).toBe('settled')
    expect(result.hands[0]).toMatchObject({ bet: 50, doubled: true, done: true })
    expect(result.hands[0]?.cards).toEqual([card('6'), card('5'), card('K')])
    expect(result.dealer).toEqual([card('5'), card('9'), card('4')])
    expect(result.results).toEqual([{ outcome: 'win', delta: 50 }])
    expect(result.bankroll).toBe(1050)
  })

  it('is unavailable once a hand has more than 2 cards', () => {
    const state = stateWithShoe([card('2'), card('6'), card('3'), card('5'), card('4')])
    const dealt = deal(state, 1)
    const hit = act(dealt, 'hit')
    expect(availableActions(hit)).toEqual(['hit', 'stand'])
    expect(() => act(hit, 'double')).toThrow()
  })
})

describe('act — split', () => {
  it('splits a pair into two independently-played hands', () => {
    // player 8,8; dealer up=6, hole=9=15 (must draw); split draws 3 and 4; dealer draws 2 → 17
    const state = stateWithShoe([
      card('8'),
      card('6'),
      card('8'),
      card('9'),
      card('3'),
      card('4'),
      card('2'),
    ])
    const dealt = deal(state, 1) // bet = 25
    expect(availableActions(dealt)).toEqual(['hit', 'stand', 'double', 'split'])

    const split = act(dealt, 'split')
    expect(split.hands).toHaveLength(2)
    expect(split.hands[0]).toEqual({ cards: [card('8'), card('3')], bet: 25, doubled: false, done: false, fromSplit: true })
    expect(split.hands[1]).toEqual({ cards: [card('8'), card('4')], bet: 25, doubled: false, done: false, fromSplit: true })
    expect(split.activeHand).toBe(0)
    expect(availableActions(split)).toEqual(['hit', 'stand', 'double']) // no resplit

    const hand1Done = act(split, 'stand')
    expect(hand1Done.activeHand).toBe(1) // moved to second hand
    expect(hand1Done.phase).toBe('player')

    const settled = act(hand1Done, 'stand')
    expect(settled.phase).toBe('settled')
    expect(settled.dealer).toEqual([card('6'), card('9'), card('2')]) // drew once, 15→17
    // hand1 = 8,3=11 vs dealer 17 → lose; hand2 = 8,4=12 vs dealer 17 → lose
    expect(settled.results).toEqual([
      { outcome: 'lose', delta: -25 },
      { outcome: 'lose', delta: -25 },
    ])
    expect(settled.bankroll).toBe(950)
  })

  it('split aces get exactly one card each, auto-stand, and forfeit the natural bonus', () => {
    // player A,A; dealer up=7, hole=9=16 (must draw); split draws K and 4; dealer draws 2 → 18
    const state = stateWithShoe([card('A'), card('7'), card('A'), card('9'), card('K'), card('4'), card('2')])
    const dealt = deal(state, 1) // bet = 25 — not a natural (A,A is soft 12, not 21)
    expect(dealt.phase).toBe('player')

    const result = act(dealt, 'split') // both split-ace hands auto-done → settles in one call

    expect(result.phase).toBe('settled')
    expect(result.hands[0]).toEqual({ cards: [card('A'), card('K')], bet: 25, doubled: false, done: true, fromSplit: true })
    expect(result.hands[1]).toEqual({ cards: [card('A'), card('4')], bet: 25, doubled: false, done: true, fromSplit: true })
    // hand1 is A,K = 21 but fromSplit → plain win (1:1), NOT a 1.5x blackjack bonus
    expect(result.results).toEqual([
      { outcome: 'win', delta: 25 },
      { outcome: 'lose', delta: -25 },
    ])
    expect(result.bankroll).toBe(1000)
  })

  it('is unavailable on an already-split hand (no resplit)', () => {
    const state: GameState = {
      ...newGame({ decks: 1 }),
      phase: 'player',
      dealer: [card('6'), card('9')],
      hands: [{ cards: [card('8'), card('8')], bet: 25, doubled: false, done: false, fromSplit: true }],
      activeHand: 0,
    }
    expect(availableActions(state)).toEqual(['hit', 'stand', 'double'])
  })

  it('treats all 10-value ranks as a splittable pair', () => {
    const state: GameState = {
      ...newGame({ decks: 1 }),
      phase: 'player',
      dealer: [card('6'), card('9')],
      hands: [{ cards: [card('K'), card('10')], bet: 25, doubled: false, done: false, fromSplit: false }],
      activeHand: 0,
    }
    expect(availableActions(state)).toContain('split')
  })
})

describe('availableActions', () => {
  it('empty during betting', () => {
    expect(availableActions(newGame())).toEqual([])
  })

  it('empty once settled', () => {
    const state = stateWithShoe([card('A'), card('5'), card('K'), card('9')])
    const settled = deal(state, 1)
    expect(settled.phase).toBe('settled')
    expect(availableActions(settled)).toEqual([])
  })
})

describe('act — error handling', () => {
  it('throws outside the player phase', () => {
    expect(() => act(newGame(), 'hit')).toThrow()
  })

  it('throws for an action not currently available', () => {
    const state = stateWithShoe([card('9'), card('6'), card('7'), card('5')])
    const dealt = deal(state, 1)
    expect(() => act(dealt, 'split')).toThrow() // 9,7 is not a pair
  })
})

describe('nextRound', () => {
  it('throws outside the settled phase', () => {
    expect(() => nextRound(newGame())).toThrow()
  })

  it('resets to betting without reshuffling when the cut card has not been passed', () => {
    // padded to a full 52-card shoe so 4 dealt cards stays nowhere near the 75% cut card
    const state = stateWithShoe([card('A'), card('5'), card('K'), card('9'), ...Array.from({ length: 48 }, () => card('2'))])
    const settled = deal(state, 1)
    expect(settled.needsShuffle).toBe(false)
    const shoeBefore = settled.shoe

    const result = nextRound(settled)

    expect(result.phase).toBe('betting')
    expect(result.hands).toEqual([])
    expect(result.dealer).toEqual([])
    expect(result.holeRevealed).toBe(false)
    expect(result.results).toBeNull()
    expect(result.shoe).toBe(shoeBefore) // same shoe continues
    expect(result.dealt).toBe(settled.dealt)
  })

  it('reshuffles a fresh full shoe once the cut card (75% penetration) is passed', () => {
    // 1-deck shoe (52 cards), dealt already at 36 before this deal; the round crosses
    // the 39-card (75%) cut card once the dealer draws its extra card (dealt → 41).
    const shoe = [card('9'), card('6'), card('7'), card('5'), card('6'), ...Array.from({ length: 11 }, () => card('2'))]
    const state: GameState = { ...newGame({ decks: 1 }), shoe, dealt: 36 }

    const dealt = deal(state, 1) // dealt 36→40, still 4 cards under the 39-card cut
    expect(dealt.needsShuffle).toBe(false)
    const settled = act(dealt, 'stand') // dealer draws 6→17, dealt 40→41, crosses 39

    expect(settled.needsShuffle).toBe(true)

    const reshuffled = nextRound(settled)
    expect(reshuffled.needsShuffle).toBe(false)
    expect(reshuffled.dealt).toBe(0)
    expect(reshuffled.shoe).toHaveLength(52) // fresh full 1-deck shoe
    expect(reshuffled.phase).toBe('betting')
  })
})

describe('visibleCards', () => {
  it('empty before any deal', () => {
    expect(visibleCards(newGame())).toEqual([])
  })

  it('excludes the dealer hole card until revealed', () => {
    const state = stateWithShoe([card('9'), card('6'), card('7'), card('A')])
    const dealt = deal(state, 1)
    expect(dealt.holeRevealed).toBe(false)
    expect(visibleCards(dealt)).toEqual([card('9'), card('7'), card('6')])
  })

  it('includes every dealer card once revealed at settlement', () => {
    const state = stateWithShoe([card('9'), card('6'), card('7'), card('A')])
    const settled = act(deal(state, 1), 'stand')
    expect(settled.holeRevealed).toBe(true)
    expect(visibleCards(settled)).toEqual([card('9'), card('7'), card('6'), card('A')])
  })
})
