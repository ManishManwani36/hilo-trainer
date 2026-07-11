import { Lock } from 'lucide-react'
import type { Level } from '@/lib/campaign'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'

// Presentational rows for the campaign level list (extracted from campaign.tsx
// to keep the screen focused on run orchestration). Pure props, no state.

function LevelBadge({
  n,
  tone,
}: {
  n: number
  tone: 'done' | 'current' | 'locked'
}) {
  return (
    <span
      className={cn(
        'stat-num flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ring-1',
        tone === 'done' && 'bg-gold/12 text-gold ring-gold/25',
        tone === 'current' && 'bg-gold text-gold-foreground ring-gold',
        tone === 'locked' && 'bg-secondary text-muted-foreground ring-border/70',
      )}
    >
      {n}
    </span>
  )
}

export function CurrentCard({
  level,
  onStart,
  replay,
}: {
  level: Level
  onStart: (l: Level) => void
  replay?: boolean
}) {
  return (
    <Card className="ring-gold/30">
      <CardContent className="flex flex-col gap-3.5">
        <div className="flex gap-3.5">
          <LevelBadge n={level.n} tone={replay ? 'done' : 'current'} />
          <div className="min-w-0">
            <div className="text-[0.62rem] font-semibold tracking-[0.14em] text-gold/90 uppercase">
              {replay ? 'Replay for stars' : 'Up next'}
            </div>
            <h3 className="font-heading text-[1.05rem] font-semibold">{level.title}</h3>
            <p className="mt-1 text-[0.83rem] leading-relaxed text-muted-foreground">
              {level.brief}
            </p>
          </div>
        </div>
        <div className="rounded-lg bg-secondary/40 px-3 py-2 text-[0.8rem] text-muted-foreground ring-1 ring-border/60">
          <span className="text-[0.62rem] tracking-wide text-gold/80 uppercase">Goal</span>
          <div className="mt-0.5 text-foreground/90">{level.goal}</div>
        </div>
        <Button size="lg" className="w-full" onClick={() => onStart(level)}>
          {replay ? 'Replay level' : 'Start level'}
        </Button>
      </CardContent>
    </Card>
  )
}

export function DoneRow({
  level,
  stars,
  onSelect,
}: {
  level: Level
  stars: 0 | 1 | 2 | 3
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex w-full items-center gap-3.5 rounded-xl bg-secondary/25 px-4 py-3 text-left ring-1 ring-border/50"
    >
      <LevelBadge n={level.n} tone="done" />
      <span className="flex-1 truncate text-[0.92rem] font-medium">{level.title}</span>
      {stars > 0 ? (
        <span
          aria-label={`Best ${stars} of 3 stars`}
          className="stat-num shrink-0 text-sm tracking-[0.08em] text-gold"
        >
          {'★'.repeat(stars)}
          <span aria-hidden className="text-gold/30">
            {'☆'.repeat(3 - stars)}
          </span>
        </span>
      ) : (
        // Grandfathered pre-star completion — never measured, so no fake rating.
        <span aria-label="No star rating yet" className="shrink-0 text-sm text-muted-foreground">
          —
        </span>
      )}
    </button>
  )
}

export function LockedRow({ level }: { level: Level }) {
  return (
    <div className="flex items-center gap-3.5 rounded-xl px-4 py-3 opacity-55 ring-1 ring-border/40">
      <LevelBadge n={level.n} tone="locked" />
      <span className="flex-1 truncate text-[0.92rem] font-medium text-muted-foreground">
        {level.title}
      </span>
      <Lock className="size-3.5 shrink-0 text-muted-foreground" />
    </div>
  )
}
