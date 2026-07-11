import type { GameState, Outcome } from '@/lib/blackjack'
import { handValue, isBlackjack, isBust } from '@/lib/blackjack'
import { CardHand, type CardSlot } from '@/components/CardHand'
import type { Card } from '@/lib/cards'
import { cn } from '@/lib/utils'

const OUTCOME: Record<Outcome, { label: string; tone: 'gold' | 'red' | 'muted' }> = {
  blackjack: { label: 'Blackjack 3:2', tone: 'gold' },
  win: { label: 'Win', tone: 'gold' },
  push: { label: 'Push', tone: 'muted' },
  lose: { label: 'Lose', tone: 'red' },
}

function ValuePill({ text, tone = 'default' }: { text: string; tone?: 'default' | 'gold' | 'red' }) {
  return (
    <span
      className={cn(
        'stat-num inline-flex items-center rounded-md px-2 py-0.5 text-sm font-semibold ring-1',
        tone === 'default' && 'bg-secondary/70 text-foreground ring-border/70',
        tone === 'gold' && 'bg-gold/15 text-gold ring-gold/30',
        tone === 'red' && 'bg-suit-red/15 text-suit-red ring-suit-red/30',
      )}
    >
      {text}
    </span>
  )
}

function handStatus(cards: readonly Card[]): { text: string; tone: 'default' | 'gold' | 'red'; soft: boolean } {
  if (isBlackjack(cards)) return { text: 'BJ', tone: 'gold', soft: false }
  if (isBust(cards)) return { text: `Bust ${handValue(cards).total}`, tone: 'red', soft: false }
  const { total, soft } = handValue(cards)
  return { text: String(total), tone: 'default', soft: soft && total < 21 }
}

function fmtChips(n: number): string {
  const sign = n > 0 ? '+' : n < 0 ? '−' : ''
  return `${sign}${Math.abs(n)}`
}

export function PlayTable({ state }: { state: GameState }) {
  const settled = state.phase === 'settled'
  const dealerSlots: CardSlot[] = state.dealer.map((c, i) => ({
    card: c,
    faceDown: i === 1 && !state.holeRevealed,
  }))

  const dealerText = state.holeRevealed
    ? isBlackjack(state.dealer)
      ? 'BJ'
      : String(handValue(state.dealer).total)
    : String(handValue([state.dealer[0]]).total)
  const dealerBust = state.holeRevealed && isBust(state.dealer)

  return (
    <div className="felt-panel rounded-3xl px-4 pt-4 pb-5">
      {/* Dealer */}
      <div className="flex flex-col items-center gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[0.68rem] font-medium tracking-[0.15em] text-muted-foreground uppercase">
            Dealer
          </span>
          <ValuePill text={dealerText} tone={dealerBust ? 'red' : 'default'} />
        </div>
        <CardHand slots={dealerSlots} size="md" />
      </div>

      <div className="my-4 flex items-center gap-3">
        <span className="h-px flex-1 bg-border/50" />
        <span className="text-[0.6rem] tracking-[0.2em] text-muted-foreground/60 uppercase">
          vs
        </span>
        <span className="h-px flex-1 bg-border/50" />
      </div>

      {/* Player hands */}
      <div className={cn('flex justify-center gap-4', state.hands.length > 1 && 'gap-3')}>
        {state.hands.map((hand, i) => {
          const status = handStatus(hand.cards)
          const active = !settled && i === state.activeHand
          const result = settled && state.results ? state.results[i] : null
          const slots: CardSlot[] = hand.cards.map((c) => ({ card: c }))
          return (
            <div
              key={i}
              className={cn(
                'flex flex-col items-center gap-2 rounded-2xl px-3 py-2.5 transition',
                active && 'bg-gold/8 ring-1 ring-gold/40',
                state.hands.length > 1 && !active && 'opacity-80',
              )}
            >
              <CardHand slots={slots} size={state.hands.length > 1 ? 'sm' : 'md'} />
              <div className="flex items-center gap-1.5">
                <ValuePill text={status.text} tone={status.tone} />
                {status.soft && (
                  <span className="text-[0.6rem] tracking-wide text-muted-foreground uppercase">
                    soft
                  </span>
                )}
                {hand.doubled && (
                  <span className="text-[0.6rem] tracking-wide text-gold/80 uppercase">2×</span>
                )}
              </div>
              {result ? (
                <span
                  className={cn(
                    'stat-num text-xs font-semibold',
                    OUTCOME[result.outcome].tone === 'gold' && 'text-gold',
                    OUTCOME[result.outcome].tone === 'red' && 'text-suit-red',
                    OUTCOME[result.outcome].tone === 'muted' && 'text-muted-foreground',
                  )}
                >
                  {OUTCOME[result.outcome].label} {fmtChips(result.delta)}
                </span>
              ) : (
                <span className="stat-num text-[0.7rem] text-muted-foreground">
                  {hand.bet} chips
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
