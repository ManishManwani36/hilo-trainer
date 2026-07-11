// Blackjack engine: single player seat vs dealer, 6-deck S17 shoe.
// Pure, immutable state transitions — see SPEC.md section 4 (API contract) and
// the "Engine notes" beneath it for exact settlement/reveal semantics.

import type { Card, Rank } from './cards.ts'
import { buildShoe, shuffle } from './cards.ts'

export type Action = 'hit' | 'stand' | 'double' | 'split'
export type Phase = 'betting' | 'player' | 'settled'

export interface HandValue {
  total: number
  soft: boolean
}

export interface PlayerHand {
  cards: Card[]
  bet: number
  doubled: boolean
  done: boolean
  fromSplit: boolean
}

export type Outcome = 'win' | 'lose' | 'push' | 'blackjack'

export interface RoundResult {
  outcome: Outcome
  delta: number
}

export interface GameState {
  shoe: Card[]
  dealt: number
  phase: Phase
  dealer: Card[]
  holeRevealed: boolean
  hands: PlayerHand[]
  activeHand: number
  bankroll: number
  unit: number
  roundsPlayed: number
  needsShuffle: boolean
  results: RoundResult[] | null
  seen: Card[]                 // every card seen since the last shuffle, folded in from settled rounds — RC carries across rounds (SPEC §1)
  rng: () => number            // injected randomness, reused for the mid-shoe reshuffle (SPEC §4 "injectable everywhere")
}

const PENETRATION = 0.75
const DEALER_STAND = 17

function isTenValue(rank: Rank): boolean {
  return rank === '10' || rank === 'J' || rank === 'Q' || rank === 'K'
}

/** Rank grouping used to detect a splittable pair — all 10-value cards are equivalent. */
function pairKey(card: Card): string {
  return isTenValue(card.rank) ? 'T' : card.rank
}

function isPair(cards: readonly Card[]): boolean {
  return cards.length === 2 && pairKey(cards[0]!) === pairKey(cards[1]!)
}

export function handValue(cards: readonly Card[]): HandValue {
  let total = 0
  let softAces = 0
  for (const card of cards) {
    if (card.rank === 'A') {
      total += 11
      softAces += 1
    } else if (isTenValue(card.rank)) {
      total += 10
    } else {
      total += Number(card.rank)
    }
  }
  while (total > 21 && softAces > 0) {
    total -= 10
    softAces -= 1
  }
  return { total, soft: softAces > 0 }
}

export function isBlackjack(cards: readonly Card[]): boolean {
  return cards.length === 2 && handValue(cards).total === 21
}

export function isBust(cards: readonly Card[]): boolean {
  return handValue(cards).total > 21
}

function draw(shoe: readonly Card[]): { card: Card; rest: Card[] } {
  const card = shoe[0]
  if (!card) throw new Error('Shoe exhausted')
  return { card, rest: shoe.slice(1) }
}

function replaceHand(hands: readonly PlayerHand[], index: number, hand: PlayerHand): PlayerHand[] {
  const copy = hands.slice()
  copy[index] = hand
  return copy
}

export function newGame(opts?: { decks?: number; bankroll?: number; unit?: number; rng?: () => number }): GameState {
  const decks = opts?.decks ?? 6
  const bankroll = opts?.bankroll ?? 1000
  const unit = opts?.unit ?? 25
  const rng = opts?.rng ?? Math.random
  return {
    shoe: shuffle(buildShoe(decks), rng),
    dealt: 0,
    phase: 'betting',
    dealer: [],
    holeRevealed: false,
    hands: [],
    activeHand: 0,
    bankroll,
    unit,
    roundsPlayed: 0,
    needsShuffle: false,
    results: null,
    seen: [],
    rng,
  }
}

/**
 * Resolves the round: dealer draws to 17+ if `dealerShouldPlay` (skipped when every
 * player hand already busted, or when a natural blackjack settled the round at deal()
 * time), then computes outcome + delta per hand. Hole card always flips here — this is
 * the only path that reaches phase 'settled'.
 */
function settle(state: GameState, dealerShouldPlay: boolean): GameState {
  const dealerNatural = isBlackjack(state.dealer)
  let dealer = state.dealer
  let shoe = state.shoe
  let dealt = state.dealt

  if (dealerShouldPlay && !dealerNatural) {
    while (handValue(dealer).total < DEALER_STAND) {
      const d = draw(shoe)
      dealer = [...dealer, d.card]
      shoe = d.rest
      dealt += 1
    }
  }

  const dealerValue = handValue(dealer)
  const dealerBust = dealerValue.total > 21

  const results: RoundResult[] = state.hands.map((hand) => {
    if (isBust(hand.cards)) {
      return { outcome: 'lose', delta: -hand.bet }
    }

    // A 2-card 21 only counts as a natural blackjack (3:2) when it wasn't reached via
    // split — split hands that hit 21 are a plain win, per standard house rules.
    const playerNatural = !hand.fromSplit && isBlackjack(hand.cards)

    if (playerNatural && dealerNatural) return { outcome: 'push', delta: 0 }
    if (playerNatural) return { outcome: 'blackjack', delta: hand.bet * 1.5 }
    if (dealerNatural) return { outcome: 'lose', delta: -hand.bet }
    if (dealerBust) return { outcome: 'win', delta: hand.bet }

    const playerValue = handValue(hand.cards)
    if (playerValue.total > dealerValue.total) return { outcome: 'win', delta: hand.bet }
    if (playerValue.total < dealerValue.total) return { outcome: 'lose', delta: -hand.bet }
    return { outcome: 'push', delta: 0 }
  })

  const bankrollDelta = results.reduce((sum, r) => sum + r.delta, 0)
  const totalCards = shoe.length + dealt
  const needsShuffle = state.needsShuffle || dealt >= totalCards * PENETRATION

  // The dealer exposes the hole only when it must: dealer blackjack, dealer play, or
  // every player hand busting (casinos still flip — keeps RC honest). A player natural
  // the dealer doesn't contest is paid and the hole is mucked face-down, never seen.
  const allHandsBust = state.hands.length > 0 && state.hands.every((h) => isBust(h.cards))
  const holeRevealed = dealerNatural || dealerShouldPlay || allHandsBust

  return {
    ...state,
    dealer,
    shoe,
    dealt,
    holeRevealed,
    phase: 'settled',
    results,
    bankroll: state.bankroll + bankrollDelta,
    roundsPlayed: state.roundsPlayed + 1,
    needsShuffle,
  }
}

export function deal(state: GameState, betUnits: number): GameState {
  if (state.phase !== 'betting') throw new Error('deal() is only valid in the betting phase')

  const p1 = draw(state.shoe)
  const dUp = draw(p1.rest)
  const p2 = draw(dUp.rest)
  const dHole = draw(p2.rest)

  const bet = betUnits * state.unit
  const hand: PlayerHand = { cards: [p1.card, p2.card], bet, doubled: false, done: false, fromSplit: false }
  const dealer = [dUp.card, dHole.card]

  const dealt: GameState = {
    ...state,
    shoe: dHole.rest,
    dealt: state.dealt + 4,
    phase: 'player',
    dealer,
    holeRevealed: false,
    hands: [hand],
    activeHand: 0,
    results: null,
  }

  // Dealer only ever CAN have a natural when the upcard is an ace or 10-value —
  // that's the peek condition. Player natural is checked regardless of upcard.
  const dealerMayHaveNatural = dUp.card.rank === 'A' || isTenValue(dUp.card.rank)
  const dealerNatural = dealerMayHaveNatural && isBlackjack(dealer)
  const playerNatural = isBlackjack(hand.cards)

  if (dealerNatural || playerNatural) {
    return settle(dealt, false)
  }

  return dealt
}

/** Moves to the next undone hand, or settles the round once every hand is done. */
function advance(state: GameState): GameState {
  const current = state.hands[state.activeHand]
  if (current && !current.done) {
    return state
  }

  let nextIndex = state.activeHand + 1
  while (nextIndex < state.hands.length && state.hands[nextIndex]!.done) {
    nextIndex += 1
  }
  if (nextIndex < state.hands.length) {
    return { ...state, activeHand: nextIndex }
  }

  const dealerShouldPlay = state.hands.some((h) => !isBust(h.cards))
  return settle(state, dealerShouldPlay)
}

export function availableActions(state: GameState): Action[] {
  if (state.phase !== 'player') return []
  const hand = state.hands[state.activeHand]
  if (!hand || hand.done) return []

  const actions: Action[] = ['hit', 'stand']
  if (hand.cards.length === 2) {
    actions.push('double')
    if (!hand.fromSplit && isPair(hand.cards)) {
      actions.push('split')
    }
  }
  return actions
}

export function act(state: GameState, action: Action): GameState {
  if (state.phase !== 'player') throw new Error('act() is only valid in the player phase')
  if (!availableActions(state).includes(action)) {
    throw new Error(`Action "${action}" is not available`)
  }

  const handIndex = state.activeHand
  const hand = state.hands[handIndex]!

  switch (action) {
    case 'hit': {
      const { card, rest } = draw(state.shoe)
      const cards = [...hand.cards, card]
      const updated: PlayerHand = { ...hand, cards, done: isBust(cards) }
      return advance({ ...state, shoe: rest, dealt: state.dealt + 1, hands: replaceHand(state.hands, handIndex, updated) })
    }
    case 'stand': {
      const updated: PlayerHand = { ...hand, done: true }
      return advance({ ...state, hands: replaceHand(state.hands, handIndex, updated) })
    }
    case 'double': {
      const { card, rest } = draw(state.shoe)
      const cards = [...hand.cards, card]
      const updated: PlayerHand = { ...hand, cards, bet: hand.bet * 2, doubled: true, done: true }
      return advance({ ...state, shoe: rest, dealt: state.dealt + 1, hands: replaceHand(state.hands, handIndex, updated) })
    }
    case 'split': {
      const [c0, c1] = hand.cards as [Card, Card]
      const d1 = draw(state.shoe)
      const d2 = draw(d1.rest)
      const isAceSplit = c0.rank === 'A'
      const hand1: PlayerHand = { cards: [c0, d1.card], bet: hand.bet, doubled: false, done: isAceSplit, fromSplit: true }
      const hand2: PlayerHand = { cards: [c1, d2.card], bet: hand.bet, doubled: false, done: isAceSplit, fromSplit: true }
      const hands = state.hands.slice()
      hands.splice(handIndex, 1, hand1, hand2)
      return advance({ ...state, shoe: d2.rest, dealt: state.dealt + 2, hands, activeHand: handIndex })
    }
  }
}

export function nextRound(state: GameState): GameState {
  if (state.phase !== 'settled') throw new Error('nextRound() is only valid in the settled phase')

  const reset = {
    ...state,
    phase: 'betting' as const,
    dealer: [],
    holeRevealed: false,
    hands: [],
    activeHand: 0,
    results: null,
    // Fold the just-settled round's seen cards into the cumulative count before the
    // table is cleared — this is what makes the running count carry across rounds.
    seen: [...state.seen, ...roundSeen(state)],
  }

  if (!state.needsShuffle) return reset

  const decks = (state.shoe.length + state.dealt) / 52
  return {
    ...reset,
    shoe: shuffle(buildShoe(decks), state.rng),
    dealt: 0,
    needsShuffle: false,
    seen: [], // fresh shoe → running count resets to 0
  }
}

/** Cards from the round on the table the player can see (hole gated by `holeRevealed`). */
function roundSeen(state: GameState): Card[] {
  const playerCards = state.hands.flatMap((h) => h.cards)
  const dealerCards = state.holeRevealed ? state.dealer : state.dealer.slice(0, 1)
  return [...playerCards, ...dealerCards]
}

/**
 * Every card the player has SEEN since the last shuffle — the single source for the
 * running count. `state.seen` holds cards folded in from prior settled rounds; the
 * in-progress round is read live off hands/dealer. The count carries across rounds
 * (SPEC §1) and resets only on the mid-shoe reshuffle.
 */
export function visibleCards(state: GameState): Card[] {
  return [...state.seen, ...roundSeen(state)]
}
