import { Coins, Shuffle } from 'lucide-react'
import { Stepper } from '@/components/Stepper'
import { Button } from '@/components/ui/button'
import type { DeckCount } from '@/lib/settings'
import { DeckSelector } from './DeckSelector'

interface BetPanelProps {
  betUnits: number
  maxUnits: number
  unit: number
  onChange: (n: number) => void
  onDeal: () => void
  onReset: () => void
  canDeal: boolean
  hintOn: boolean
  suggestedUnits: number
  justShuffled: boolean
  decks: DeckCount
  onSelectDecks: (d: DeckCount) => void
  showDeckSelector: boolean
}

export function BetPanel({
  betUnits,
  maxUnits,
  unit,
  onChange,
  onDeal,
  onReset,
  canDeal,
  hintOn,
  suggestedUnits,
  justShuffled,
  decks,
  onSelectDecks,
  showDeckSelector,
}: BetPanelProps) {
  const wager = betUnits * unit

  return (
    <div className="animate-rise-in flex flex-col items-center rounded-3xl bg-card/60 px-5 py-6 ring-1 ring-border/60">
      {justShuffled && (
        <div className="animate-flash-in mb-4 flex items-center gap-1.5 rounded-full bg-gold/10 px-3 py-1.5 text-[0.72rem] text-gold ring-1 ring-gold/25">
          <Shuffle className="size-3.5" />
          New shoe — count resets to 0
        </div>
      )}

      <span className="text-[0.68rem] font-medium tracking-[0.15em] text-muted-foreground uppercase">
        Place your bet
      </span>

      <div className="mt-4">
        <Stepper value={betUnits} min={1} max={Math.max(1, maxUnits)} onChange={onChange} suffix="u" />
      </div>

      <div className="stat-num mt-3 flex items-center gap-1.5 text-sm text-muted-foreground">
        <Coins className="size-3.5 text-gold/70" />
        {wager} chips
        <span className="text-muted-foreground/50">·</span>
        {unit}/unit
      </div>

      {hintOn && (
        <div className="mt-4 rounded-full bg-gold/10 px-3 py-1 text-[0.72rem] ring-1 ring-gold/20">
          <span className="text-muted-foreground">Suggested </span>
          <span className="stat-num font-semibold text-gold">{suggestedUnits}u</span>
          <span className="text-muted-foreground/80"> · guideline</span>
        </div>
      )}

      {canDeal ? (
        <Button className="mt-6 w-full" size="lg" onClick={onDeal}>
          Deal
        </Button>
      ) : (
        <div className="mt-6 flex w-full flex-col items-center gap-2">
          {/* text-suit-red (hsl(355 68% 55%)) is 4.40:1 on the felt background — fails
              WCAG AA 4.5:1 at this size/weight. Lightened locally since the shared token
              lives in index.css, out of this component's ownership. */}
          <p className="text-center text-xs text-[hsl(355_68%_58%)]">
            Out of chips for a full bet.
          </p>
          <Button className="w-full" size="lg" variant="secondary" onClick={onReset}>
            Rebuy for 1,000
          </Button>
        </div>
      )}

      {showDeckSelector && <DeckSelector decks={decks} onSelect={onSelectDecks} />}
    </div>
  )
}
