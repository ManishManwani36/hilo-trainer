import { useEffect, useReducer, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { Action, GameState } from '@/lib/blackjack'
import { act, availableActions, deal, newGame, nextRound, visibleCards } from '@/lib/blackjack'
import { basicStrategy } from '@/lib/strategy'
import { decksRemaining, runningCount, suggestedBetUnits, trueCount } from '@/lib/hilo'
import { updateStats } from '@/lib/stats'
import { PlayHeader, type PeekInfo } from '@/components/play/PlayHeader'
import { PlayTable } from '@/components/play/PlayTable'
import { BetPanel } from '@/components/play/BetPanel'
import { PlayerActions } from '@/components/play/PlayerActions'
import { SettlePanel } from '@/components/play/SettlePanel'
import { CountCheckDialog } from '@/components/play/CountCheckDialog'

const ACTION_LABEL: Record<Action, string> = {
  hit: 'Hit',
  stand: 'Stand',
  double: 'Double',
  split: 'Split',
}

type GameEvent = { type: 'set'; state: GameState } | { type: 'reset' }

// PlayScreen unmounts whenever another tab is selected (App.tsx conditionally renders
// tabs). Without this, remounting would re-run the lazy useReducer initializer and wipe
// bankroll/shoe/count/in-progress hand. Mirroring state into a module-level variable
// lets a later mount pick the in-progress game back up instead of starting fresh.
let savedGame: GameState | null = null

function reducer(_state: GameState, event: GameEvent): GameState {
  const next = event.type === 'reset' ? newGame() : event.state
  savedGame = next
  return next
}

function countInfo(state: GameState): PeekInfo {
  const rc = runningCount(visibleCards(state))
  const remaining = state.shoe.length
  return { rc, tc: trueCount(rc, remaining), decks: decksRemaining(remaining) }
}

export function PlayScreen() {
  const [game, dispatch] = useReducer(reducer, undefined, () => savedGame ?? newGame())
  const [betUnits, setBetUnits] = useState(1)
  const [coachOn, setCoachOn] = useState(true)
  const [hintOn, setHintOn] = useState(true)
  const [peek, setPeek] = useState<PeekInfo | null>(null)
  const [countCheck, setCountCheck] = useState<{ correctRC: number } | null>(null)
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (peekTimer.current) clearTimeout(peekTimer.current)
    }
  }, [])

  const maxUnits = Math.max(1, Math.min(8, Math.floor(game.bankroll / game.unit)))
  const effBet = Math.min(betUnits, maxUnits)
  const canDeal = game.bankroll >= game.unit

  function onSettle(next: GameState) {
    const round = (next.results ?? []).reduce((sum, r) => sum + r.delta, 0)
    updateStats((s) => {
      s.play.hands += next.hands.length
      s.play.bankrollDelta += round
    })
    if (next.roundsPlayed > 0 && next.roundsPlayed % 3 === 0) {
      setCountCheck({ correctRC: runningCount(visibleCards(next)) })
    }
  }

  function handleDeal() {
    const next = deal(game, effBet)
    dispatch({ type: 'set', state: next })
    if (next.phase === 'settled') onSettle(next)
  }

  function handleAct(action: Action) {
    const actions = availableActions(game)
    const hand = game.hands[game.activeHand]
    const book = basicStrategy(hand.cards, game.dealer[0], {
      canDouble: actions.includes('double'),
      canSplit: actions.includes('split'),
    })
    const byBook = book === action
    updateStats((s) => {
      s.play.strategyDecisions += 1
      if (byBook) s.play.strategyCorrect += 1
    })
    if (coachOn && !byBook) {
      toast(`Book says: ${ACTION_LABEL[book]}`, {
        description: `You chose ${ACTION_LABEL[action]}`,
      })
    }
    const next = act(game, action)
    dispatch({ type: 'set', state: next })
    if (next.phase === 'settled') onSettle(next)
  }

  function handleNext() {
    dispatch({ type: 'set', state: nextRound(game) })
  }

  function handlePeek() {
    updateStats((s) => {
      s.play.peeks += 1
    })
    setPeek(countInfo(game))
    if (peekTimer.current) clearTimeout(peekTimer.current)
    peekTimer.current = setTimeout(() => setPeek(null), 2000)
  }

  function onCountResult(correct: boolean) {
    updateStats((s) => {
      s.play.countChecks += 1
      if (correct) s.play.countChecksCorrect += 1
    })
  }

  const suggested = suggestedBetUnits(countInfo(game).tc)

  // Double/split each stake the active hand's bet again; availableActions() offers them
  // on hand shape alone with no bankroll check. bankroll isn't decremented until
  // settle(), so the real affordability test is "would every hand's bet, after this
  // action, still fit inside the untouched bankroll" — not just the active hand's own
  // bet, since a sibling split hand's bet is already committed too.
  const activeHand = game.hands[game.activeHand]
  const totalCommitted = game.hands.reduce((sum, h) => sum + h.bet, 0)
  const playerActions = activeHand
    ? availableActions(game).filter((a) =>
        a === 'double' || a === 'split'
          ? game.bankroll >= totalCommitted + activeHand.bet
          : true,
      )
    : availableActions(game)

  return (
    <div className="flex min-h-[calc(100dvh_-_9rem)] flex-col">
      <PlayHeader
        bankroll={game.bankroll}
        round={game.roundsPlayed + (game.phase === 'settled' ? 0 : 1)}
        coachOn={coachOn}
        hintOn={hintOn}
        onToggleCoach={setCoachOn}
        onToggleHint={setHintOn}
        onPeek={handlePeek}
        peek={peek}
      />

      <div className="mt-4 flex-1">
        {game.phase !== 'betting' && <PlayTable state={game} />}
      </div>

      <div className="mt-4 pb-4">
        {game.phase === 'betting' && (
          <BetPanel
            betUnits={effBet}
            maxUnits={maxUnits}
            unit={game.unit}
            onChange={setBetUnits}
            onDeal={handleDeal}
            onReset={() => {
              dispatch({ type: 'reset' })
              setBetUnits(1)
            }}
            canDeal={canDeal}
            hintOn={hintOn}
            suggestedUnits={suggested}
          />
        )}
        {game.phase === 'player' && <PlayerActions actions={playerActions} onAct={handleAct} />}
        {game.phase === 'settled' && <SettlePanel state={game} onNext={handleNext} />}
      </div>

      <CountCheckDialog
        open={countCheck !== null}
        correctRC={countCheck?.correctRC ?? 0}
        onResult={onCountResult}
        onClose={() => setCountCheck(null)}
      />
    </div>
  )
}
