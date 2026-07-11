import type { Action } from '@/lib/blackjack'
import { cn } from '@/lib/utils'

const META: Record<Action, { label: string; hint: string }> = {
  hit: { label: 'Hit', hint: 'draw' },
  stand: { label: 'Stand', hint: 'hold' },
  double: { label: 'Double', hint: '2× · 1 card' },
  split: { label: 'Split', hint: 'two hands' },
}

// stable display order
const ORDER: Action[] = ['hit', 'stand', 'double', 'split']

export function PlayerActions({
  actions,
  onAct,
}: {
  actions: Action[]
  onAct: (a: Action) => void
}) {
  const ordered = ORDER.filter((a) => actions.includes(a))

  return (
    <div className="animate-rise-in grid grid-cols-2 gap-2.5">
      {ordered.map((a) => (
        <button
          key={a}
          type="button"
          onClick={() => onAct(a)}
          className={cn(
            'flex h-14 flex-col items-center justify-center rounded-2xl ring-1 transition active:translate-y-px',
            'bg-secondary text-foreground ring-border hover:bg-accent',
          )}
        >
          <span className="text-base font-semibold">{META[a].label}</span>
          <span className="text-[0.62rem] tracking-wide text-muted-foreground uppercase">
            {META[a].hint}
          </span>
        </button>
      ))}
    </div>
  )
}
