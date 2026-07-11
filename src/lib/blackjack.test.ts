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
import { runningCount } from './hilo.ts'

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
    // Player natural, dealer upcard 5 didn't peek to blackjack → dealer mucks the hole
    // face-down. The player never sees it, so it stays out of the running count.
    expect(result.holeRevealed).toBe(false)
    expect(result.dealer).toEqual([card('5'), card('9')]) // unchanged — dealer never drew
    expect(visibleCards(result)).toEqual([card('A'), card('K'), card('5')]) // hole 9 excluded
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

  it('dealer natural on a 10-value upcard (peek) settles immediately, player loses', () => {
    // exercises the isTenValue() disjunct of the peek condition — dUp=K, hole=A
    const state = stateWithShoe([card('9'), card('K'), card('7'), card('A')])
    const result = deal(state, 2) // bet = 50

    expect(result.phase).toBe('settled')
    expect(result.holeRevealed).toBe(true)
    expect(result.dealer).toEqual([card('K'), card('A')]) // unchanged — dealer never drew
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

describe('deal — dealer peek finds no natural (A-up and 10-up)', () => {
  it('A up, hole not a ten-value — peeks, finds no blackjack, continues to player phase', () => {
    const state = stateWithShoe([card('9'), card('A'), card('7'), card('9')])
    const dealt = deal(state, 1) // bet = 25

    expect(dealt.phase).toBe('player') // peeked, no natural, round proceeds normally
    expect(dealt.holeRevealed).toBe(false)
    expect(dealt.dealer).toEqual([card('A'), card('9')])
    expect(dealt.results).toBeNull()
    expect(visibleCards(dealt)).toEqual([card('9'), card('7'), card('A')]) // hole 9 excluded

    const settled = act(dealt, 'stand') // dealer A,9=20 already ≥17, no draw
    expect(settled.phase).toBe('settled')
    expect(settled.dealer).toEqual([card('A'), card('9')])
    expect(settled.holeRevealed).toBe(true) // reveals now that the dealer had to show
    expect(settled.results).toEqual([{ outcome: 'lose', delta: -25 }]) // player 16 < dealer 20
  })

  it('10-value up, hole not an ace — peeks, finds no blackjack, continues to player phase', () => {
    const state = stateWithShoe([card('9'), card('K'), card('7'), card('9')])
    const dealt = deal(state, 1) // bet = 25

    expect(dealt.phase).toBe('player')
    expect(dealt.holeRevealed).toBe(false)
    expect(dealt.dealer).toEqual([card('K'), card('9')])
    expect(dealt.results).toBeNull()
    expect(visibleCards(dealt)).toEqual([card('9'), card('7'), card('K')]) // hole 9 excluded

    const settled = act(dealt, 'stand') // dealer K,9=19 already ≥17, no draw
    expect(settled.phase).toBe('settled')
    expect(settled.dealer).toEqual([card('K'), card('9')])
    expect(settled.holeRevealed).toBe(true)
    expect(settled.results).toEqual([{ outcome: 'lose', delta: -25 }]) // player 16 < dealer 19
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

  it('a doubled hand that busts loses the DOUBLED bet', () => {
    // player 9,3 = 12; double-draw K → 22 bust; dealer 5,6 never plays (only hand busted)
    const state = stateWithShoe([card('9'), card('5'), card('3'), card('6'), card('K'), card('2'), card('2')])
    const dealt = deal(state, 1) // bet = 25
    const result = act(dealt, 'double')

    expect(result.phase).toBe('settled')
    expect(result.hands[0]).toEqual({
      cards: [card('9'), card('3'), card('K')],
      bet: 50, // doubled before settlement
      doubled: true,
      done: true,
      fromSplit: false,
    })
    expect(isBust(result.hands[0]!.cards)).toBe(true)
    expect(result.dealer).toEqual([card('5'), card('6')]) // all-bust → reveals but never draws
    expect(result.holeRevealed).toBe(true)
    expect(result.results).toEqual([{ outcome: 'lose', delta: -50 }]) // loses the doubled bet, not the original 25
    expect(result.bankroll).toBe(950)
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

  it('allows double after split — doubles only that hand’s bet, independent of its sibling', () => {
    // player 8,8; dealer up=6, hole=10 (=16, must draw). Split → hand1 8,3; hand2 8,9.
    // Double hand1 (11) → draws K = 21. Stand hand2 (17). Dealer draws 2 → 18.
    const state = stateWithShoe([
      card('8'),
      card('6'),
      card('8'),
      card('10'),
      card('3'),
      card('9'),
      card('K'),
      card('2'),
      card('5'),
      card('5'),
    ])
    const dealt = deal(state, 1) // bet = 25
    const split = act(dealt, 'split')
    expect(availableActions(split)).toEqual(['hit', 'stand', 'double']) // DAS offered on the split hand

    const doubled = act(split, 'double') // doubles hand1 only
    expect(doubled.phase).toBe('player') // hand2 still to play
    expect(doubled.activeHand).toBe(1)
    expect(doubled.hands[0]).toEqual({
      cards: [card('8'), card('3'), card('K')],
      bet: 50, // doubled independently of the sibling
      doubled: true,
      done: true,
      fromSplit: true,
    })
    expect(doubled.hands[1]).toMatchObject({ bet: 25, doubled: false, fromSplit: true }) // sibling untouched

    const settled = act(doubled, 'stand') // hand2 stands
    expect(settled.phase).toBe('settled')
    expect(settled.dealer).toEqual([card('6'), card('10'), card('2')]) // 16 → 18
    // hand1 21 vs 18 → win (+50 doubled); hand2 17 vs 18 → lose (−25)
    expect(settled.results).toEqual([
      { outcome: 'win', delta: 50 },
      { outcome: 'lose', delta: -25 },
    ])
    expect(settled.bankroll).toBe(1025) // 1000 + 50 − 25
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

describe('act — multi-hand settlement sums deltas correctly into bankroll', () => {
  it('a push on one split hand and a win on the other only credits the win, not both as wins', () => {
    // player 6,6; dealer up=5, hole=9=14 (must draw). Split: hand1 draws A (6,A=17 soft,
    // stand); hand2 draws 8 (6,8=14), hits a 6 → 20, stands. Dealer draws 3 → 5,9,3=17.
    // hand1 17 vs dealer 17 → push (delta 0). hand2 20 vs dealer 17 → win (delta +bet).
    const state = stateWithShoe([
      card('6'), card('5'), card('6'), card('9'), // deal: p1,dUp,p2,dHole
      card('A'), card('8'), // split draws: hand1, hand2
      card('6'), // hand2's hit
      card('3'), // dealer's hit
    ])
    const dealt = deal(state, 1) // bet = 25
    const split = act(dealt, 'split')
    expect(split.hands[0]).toMatchObject({ cards: [card('6'), card('A')], fromSplit: true })
    expect(split.hands[1]).toMatchObject({ cards: [card('6'), card('8')], fromSplit: true })

    const hand1Done = act(split, 'stand') // hand1 stands at soft 17
    expect(hand1Done.activeHand).toBe(1)
    const hand2Hit = act(hand1Done, 'hit') // hand2 → 6,8,6 = 20
    expect(hand2Hit.hands[1]?.cards).toEqual([card('6'), card('8'), card('6')])
    expect(hand2Hit.phase).toBe('player') // still needs an explicit stand

    const settled = act(hand2Hit, 'stand')

    expect(settled.phase).toBe('settled')
    expect(settled.dealer).toEqual([card('5'), card('9'), card('3')]) // drew exactly once, 14→17
    expect(settled.results).toEqual([
      { outcome: 'push', delta: 0 },
      { outcome: 'win', delta: 25 },
    ])
    // Sums, not overwrites: 1000 + 0 + 25, not e.g. 1000 + 25 + 25 or 1000 + 25 (last write wins)
    expect(settled.bankroll).toBe(1025)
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

  it('needsShuffle triggers exactly at the 75% boundary, not only past it', () => {
    // 1-deck shoe (52 total, cut at 39): dealt starts at 35; dealer is already 19 (no
    // draw needed) so the round consumes exactly 4 cards, landing dealt at 39 exactly.
    const shoe = [card('9'), card('K'), card('2'), card('9'), ...Array.from({ length: 13 }, () => card('2'))]
    const state: GameState = { ...newGame({ decks: 1 }), shoe, dealt: 35 }

    const dealt = deal(state, 1) // player 9,2=11 (no natural); dealer K,9=19 (peeked, no natural)
    expect(dealt.dealt).toBe(39)

    const settled = act(dealt, 'stand') // dealer already ≥17, no further draw
    expect(settled.dealer).toEqual([card('K'), card('9')])
    expect(settled.dealt).toBe(39)
    expect(settled.needsShuffle).toBe(true) // >= threshold, exactly at it
  })

  it('does not trigger needsShuffle one card short of the boundary', () => {
    // Same shape as above but dealt starts one card earlier, landing at 38 (< 39 cut).
    const shoe = [card('9'), card('K'), card('2'), card('9'), ...Array.from({ length: 14 }, () => card('2'))]
    const state: GameState = { ...newGame({ decks: 1 }), shoe, dealt: 34 }

    const dealt = deal(state, 1)
    expect(dealt.dealt).toBe(38)

    const settled = act(dealt, 'stand')
    expect(settled.dealt).toBe(38)
    expect(settled.needsShuffle).toBe(false)
  })

  it('reshuffles to the same deck count when a multi-deck shoe crosses penetration', () => {
    // 2-deck shoe (104 total, cut at 78): dealt starts at 74; the round's deal (4) plus
    // the dealer's hits to reach 17 push dealt past the boundary.
    const shoe = [card('9'), card('6'), card('7'), card('5'), ...Array.from({ length: 26 }, () => card('2'))]
    const state: GameState = { ...newGame({ decks: 2 }), shoe, dealt: 74 }

    const dealtState = deal(state, 1) // player 9,7=16; dealer 6,5=11 (must draw)
    const settled = act(dealtState, 'stand')

    expect(settled.needsShuffle).toBe(true)
    expect(settled.dealer.length).toBeGreaterThan(2) // dealer drew to reach 17+

    const reshuffled = nextRound(settled)
    expect(reshuffled.needsShuffle).toBe(false)
    expect(reshuffled.dealt).toBe(0)
    expect(reshuffled.shoe).toHaveLength(104) // fresh full 2-deck shoe, not defaulted to 1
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

describe('running count carries across rounds (SPEC §1)', () => {
  it('accumulates seen cards across nextRound() instead of resetting each round', () => {
    const shoe = [
      card('10'), card('9'), card('7'), card('8'), // round 1: player 10,7 vs dealer 9,8 (both 17)
      card('Q'), card('K'), card('9'), card('8'), //  round 2: player Q,9 vs dealer K,8
      ...Array.from({ length: 44 }, () => card('2')),
    ]

    const r1 = act(deal(stateWithShoe(shoe), 1), 'stand')
    expect(r1.phase).toBe('settled')
    expect(runningCount(visibleCards(r1))).toBe(-1) // 10,7,9,8 → -1

    const betting = nextRound(r1)
    expect(betting.phase).toBe('betting')
    expect(betting.hands).toEqual([])
    expect(betting.dealer).toEqual([])
    // The core bug: hands/dealer are wiped for the new round, yet the count must survive.
    expect(runningCount(visibleCards(betting))).toBe(-1)

    const r2 = act(deal(betting, 1), 'stand')
    expect(r2.phase).toBe('settled')
    // cumulative since the shuffle: round 1 (10,7,9,8) + round 2 (Q,9,K,8) = -3
    expect(runningCount(visibleCards(r2))).toBe(-3)
  })

  it('resets the running count to 0 on the mid-shoe reshuffle', () => {
    // 1-deck shoe with dealt already near the 39-card (75%) cut; this round crosses it.
    const shoe = [card('9'), card('6'), card('7'), card('5'), card('6'), ...Array.from({ length: 11 }, () => card('2'))]
    const state: GameState = { ...newGame({ decks: 1 }), shoe, dealt: 36 }

    const settled = act(deal(state, 1), 'stand')
    expect(settled.needsShuffle).toBe(true)
    expect(runningCount(visibleCards(settled))).not.toBe(0) // a real count exists before the shuffle

    const fresh = nextRound(settled)
    expect(fresh.dealt).toBe(0)
    expect(fresh.seen).toEqual([])
    expect(visibleCards(fresh)).toEqual([])
    expect(runningCount(visibleCards(fresh))).toBe(0)
  })
})

describe('shoe integrity', () => {
  it('conserves total card count (shoe.length + dealt) across deal, act, and nextRound', () => {
    let state = newGame({ decks: 2 })
    const total = state.shoe.length + state.dealt
    expect(total).toBe(104)

    for (let round = 0; round < 6; round++) {
      state = deal(state, 1)
      expect(state.shoe.length + state.dealt).toBe(total)

      while (state.phase === 'player') {
        state = act(state, 'stand') // never split — keeps this a single-hand round
        expect(state.shoe.length + state.dealt).toBe(total)
      }

      expect(state.phase).toBe('settled')
      expect(state.shoe.length + state.dealt).toBe(total)

      if (state.needsShuffle) break
      state = nextRound(state)
      expect(state.shoe.length + state.dealt).toBe(total) // reshuffle preserves deck count too
    }
  })

  it('never deals the same physical card twice within a single (unshuffled) shoe', () => {
    // A real 1-deck shoe has exactly one copy of each rank+suit — any repeat within the
    // same shoe lifetime (before a reshuffle) means a card was duplicated, not drawn once.
    let state = newGame({ decks: 1 })
    const seen = new Set<string>()
    let rounds = 0

    while (rounds < 20) {
      state = deal(state, 1)
      if (state.phase === 'player') {
        state = act(state, 'stand') // never split — keeps traversal simple
      }
      expect(state.phase).toBe('settled')

      for (const c of [...state.dealer, ...state.hands.flatMap((h) => h.cards)]) {
        const key = `${c.rank}-${c.suit}`
        expect(seen.has(key)).toBe(false)
        seen.add(key)
      }

      rounds += 1
      if (state.needsShuffle) break
      state = nextRound(state)
    }

    expect(state.needsShuffle).toBe(true) // sanity: the loop actually ran the shoe down to the cut card
    expect(seen.size).toBeLessThanOrEqual(52) // never exceeds the deck's physical card count
  })
})
