import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { Action, GameState } from '@/lib/blackjack'
import { act, availableActions, deal, newGame, nextRound, visibleCards } from '@/lib/blackjack'
import { basicStrategy } from '@/lib/strategy'
import { decksRemaining, runningCount, suggestedBetUnits, trueCount } from '@/lib/hilo'
import { updateStats } from '@/lib/stats'
import { emit } from '@/lib/events'
import { loadSettings, saveSettings, type DeckCount, type Settings } from '@/lib/settings'
import { PlayHeader, type PeekInfo } from '@/components/play/PlayHeader'
import { PlayTable } from '@/components/play/PlayTable'
import { BetPanel } from '@/components/play/BetPanel'
import { PlayerActions } from '@/components/play/PlayerActions'
import { SettlePanel } from '@/components/play/SettlePanel'
import { CountCheckDialog } from '@/components/play/CountCheckDialog'
import { DeckChangeConfirm } from '@/components/play/DeckChangeConfirm'

const ACTION_LABEL: Record<Action, string> = {
  hit: 'Hit',
  stand: 'Stand',
  double: 'Double',
  split: 'Split',
}

// The solo game lives module-level so switching tabs (or bouncing through a campaign
// level) never wipes the in-progress bankroll/shoe/count. Campaign runs a SEPARATE
// in-memory game (SPEC A5) and must never touch this — the effect below only mirrors
// the solo game.
let savedGame: GameState | null = null

function countInfo(state: GameState): PeekInfo {
  const rc = runningCount(visibleCards(state))
  const remaining = state.shoe.length
  return { rc, tc: trueCount(rc, remaining), decks: decksRemaining(remaining) }
}

interface PlayScreenProps {
  /** When present: forces the deck count, hides the deck selector, and shows Quit. */
  campaign?: { decks: DeckCount; onExit: () => void }
}

export function PlayScreen({ campaign }: PlayScreenProps = {}) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings())
  const [game, setGame] = useState<GameState>(() =>
    campaign ? newGame({ decks: campaign.decks }) : (savedGame ?? newGame({ decks: settings.decks })),
  )
  const [betUnits, setBetUnits] = useState(1)
  const [peek, setPeek] = useState<PeekInfo | null>(null)
  const [countCheck, setCountCheck] = useState<{ correctRC: number } | null>(null)
  const [checkDue, setCheckDue] = useState(false)
  const [justShuffled, setJustShuffled] = useState(false)
  const [pendingDecks, setPendingDecks] = useState<DeckCount | null>(null)
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  // Mirror only the solo game; the campaign game stays private to this mount.
  useEffect(() => {
    if (!campaign) savedGame = game
  }, [game, campaign])

  useEffect(() => {
    return () => {
      if (peekTimer.current) clearTimeout(peekTimer.current)
    }
  }, [])

  // The solo instance stays mounted (just CSS-hidden) while off-tab, so a settings write
  // from a separate campaign PlayScreen mount (same persisted key) can leave this
  // instance's cached state stale. Re-sync from storage whenever this instance becomes
  // visible again (e.g. switching back to the Play tab).
  useEffect(() => {
    if (campaign) return
    const el = rootRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setSettings(loadSettings())
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [campaign])

  const decks: DeckCount = campaign ? campaign.decks : settings.decks
  const coachOn = settings.coach
  const hintOn = settings.hint

  const maxUnits = Math.max(1, Math.min(8, Math.floor(game.bankroll / game.unit)))
  const effBet = Math.min(betUnits, maxUnits)
  const canDeal = game.bankroll >= game.unit
  const handNumber = game.roundsPlayed + (game.phase === 'settled' ? 0 : 1)

  function onSettle(next: GameState) {
    const round = (next.results ?? []).reduce((sum, r) => sum + r.delta, 0)
    updateStats((s) => {
      s.play.hands += next.hands.length
      s.play.bankrollDelta += round
    })
    emit({ type: 'handSettled', outcomes: (next.results ?? []).map((r) => r.outcome), decks })
    // Don't pop the check here — the hole card and dealer hits were just revealed and the
    // player needs time to fold them into their count. It opens on "Next hand" instead.
    if (next.roundsPlayed > 0 && next.roundsPlayed % 3 === 0) {
      setCheckDue(true)
    }
  }

  function handleDeal() {
    setJustShuffled(false)
    const next = deal(game, effBet)
    setGame(next)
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
    // Emit for every action regardless of the coach toggle — the campaign evaluator
    // needs the by-the-book signal even when the coach toast is silenced (SPEC A2).
    emit({ type: 'strategyDecision', followedBook: byBook })
    if (coachOn && !byBook) {
      toast(`Book says: ${ACTION_LABEL[book]}`, {
        description: `You chose ${ACTION_LABEL[action]}`,
      })
    }
    const next = act(game, action)
    setGame(next)
    if (next.phase === 'settled') onSettle(next)
  }

  function advanceRound() {
    const wasShuffle = game.needsShuffle
    setGame(nextRound(game))
    if (wasShuffle) {
      setJustShuffled(true)
      emit({ type: 'shoeShuffled' })
    }
  }

  function handleNext() {
    if (checkDue) {
      // The settled table is still on screen behind the dialog; answering advances.
      setCheckDue(false)
      setCountCheck({ correctRC: runningCount(visibleCards(game)) })
      return
    }
    advanceRound()
  }

  function handlePeek() {
    updateStats((s) => {
      s.play.peeks += 1
    })
    emit({ type: 'peek' })
    setPeek(countInfo(game))
    if (peekTimer.current) clearTimeout(peekTimer.current)
    peekTimer.current = setTimeout(() => setPeek(null), 2000)
  }

  function onCountResult(correct: boolean) {
    updateStats((s) => {
      s.play.countChecks += 1
      if (correct) s.play.countChecksCorrect += 1
    })
    // The game hasn't advanced since the dialog opened (advanceRound runs on close),
    // so this recomputes the same RC the check was graded against. Shoe depth + TC
    // price the check's difficulty for the reward engine (SPEC B2).
    const correctRC = runningCount(visibleCards(game))
    emit({
      type: 'countCheck',
      correct,
      decks,
      decksRemaining: game.shoe.length / 52,
      trueCount: trueCount(correctRC, game.shoe.length),
    })
  }

  function handleRebuy() {
    setGame(newGame({ decks }))
    setBetUnits(1)
    setJustShuffled(false)
  }

  function applyDeckChange(d: DeckCount) {
    setSettings(saveSettings({ decks: d }))
    setGame(newGame({ decks: d, bankroll: game.bankroll, unit: game.unit }))
    setBetUnits(1)
    setJustShuffled(false)
    setPendingDecks(null)
    emit({ type: 'shoeShuffled' })
  }

  // Fresh shoe (nothing dealt) → silent swap. Mid-shoe → confirm first (SPEC A3).
  function requestDeckChange(d: DeckCount) {
    if (d === decks) return
    if (game.dealt > 0) setPendingDecks(d)
    else applyDeckChange(d)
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
    <div ref={rootRef} className="flex min-h-[calc(100dvh_-_9rem)] flex-col">
      <PlayHeader
        bankroll={game.bankroll}
        hand={handNumber}
        decks={decks}
        decksLeft={decksRemaining(game.shoe.length)}
        coachOn={coachOn}
        hintOn={hintOn}
        onToggleCoach={(v) => setSettings(saveSettings({ coach: v }))}
        onToggleHint={(v) => setSettings(saveSettings({ hint: v }))}
        onPeek={handlePeek}
        peek={peek}
        onQuit={campaign?.onExit}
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
            onReset={handleRebuy}
            canDeal={canDeal}
            hintOn={hintOn}
            suggestedUnits={suggested}
            justShuffled={justShuffled}
            decks={decks}
            onSelectDecks={requestDeckChange}
            showDeckSelector={!campaign}
          />
        )}
        {game.phase === 'player' && <PlayerActions actions={playerActions} onAct={handleAct} />}
        {game.phase === 'settled' && <SettlePanel state={game} onNext={handleNext} />}
      </div>

      <CountCheckDialog
        open={countCheck !== null}
        correctRC={countCheck?.correctRC ?? 0}
        onResult={onCountResult}
        onClose={() => {
          setCountCheck(null)
          advanceRound()
        }}
      />

      <DeckChangeConfirm
        target={pendingDecks}
        onConfirm={() => pendingDecks !== null && applyDeckChange(pendingDecks)}
        onCancel={() => setPendingDecks(null)}
      />
    </div>
  )
}
