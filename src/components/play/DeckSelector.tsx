import type { DeckCount } from '@/lib/settings'
import { cn } from '@/lib/utils'

const DECK_OPTIONS: readonly DeckCount[] = [1, 2, 4, 6, 8]

/** A1 difficulty labels — reused by the mid-shoe change confirm. */
export const DECK_LABELS: Record<DeckCount, string> = {
  1: 'Single deck · easiest',
  2: 'Double deck',
  4: 'Four decks',
  6: 'Vegas shoe',
  8: 'Grinder',
}

/** Compact 1/2/4/6/8 pill row + the label of the selected count (SPEC A3). */
export function DeckSelector({
  decks,
  onSelect,
}: {
  decks: DeckCount
  onSelect: (d: DeckCount) => void
}) {
  return (
    <div className="mt-5 w-full">
      <div className="flex items-center justify-center gap-1.5">
        {DECK_OPTIONS.map((d) => {
          const active = d === decks
          return (
            <button
              key={d}
              type="button"
              onClick={() => onSelect(d)}
              aria-pressed={active}
              aria-label={`${d} deck${d === 1 ? '' : 's'}`}
              className={cn(
                'stat-num flex h-11 w-11 items-center justify-center rounded-xl text-sm font-semibold ring-1 transition active:translate-y-px',
                active
                  ? 'bg-gold/15 text-gold ring-gold/40'
                  : 'bg-secondary/60 text-muted-foreground ring-border hover:text-foreground',
              )}
            >
              {d}
            </button>
          )
        })}
      </div>
      <p className="mt-2 text-center text-[0.66rem] tracking-wide text-muted-foreground">
        {DECK_LABELS[decks]}
      </p>
    </div>
  )
}
