import { Check, Flag, Star, X } from 'lucide-react'
import type { Level, LevelResult } from '@/lib/campaign'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PlayScreen } from '@/screens/play'
import { DrillCardValues } from '@/screens/drills-card-values'
import { DrillCountdown } from '@/screens/drills-countdown'
import { DrillTrueCount } from '@/screens/drills-true-count'

const MODE_LABEL: Record<Level['mode'], string> = {
  'card-values': 'Card Values',
  countdown: 'Deck Countdown',
  'true-count': 'True Count',
  play: 'Play',
}

export type RunStage = 'running' | 'passed' | 'failed'

interface CampaignRunProps {
  level: Level
  stage: RunStage
  progress: string
  /** Star rating + stat lines for the results card; non-null once passed. */
  result: LevelResult | null
  /** Bumped on each start/retry so the mounted mode remounts with a fresh session. */
  runKey: number
  hasNext: boolean
  onQuit: () => void
  onRetry: () => void
  onNext: () => void
  onBackToList: () => void
}

/** Mounts the SAME drill/play components a level targets (reuse, don't fork) and
 *  wraps them in the goal HUD. Pass/fail swap the mode out for a result card. */
export function CampaignRun({
  level,
  stage,
  progress,
  result,
  runKey,
  hasNext,
  onQuit,
  onRetry,
  onNext,
  onBackToList,
}: CampaignRunProps) {
  if (stage === 'passed') {
    return (
      <div className="animate-rise-in flex flex-col items-center px-2 py-14 text-center">
        <div role="status" aria-live="assertive" className="contents">
          <div className="flex size-16 items-center justify-center rounded-full bg-gold/12 ring-1 ring-gold/30">
            <Check className="size-8 text-gold" strokeWidth={2.4} />
          </div>
          <h2 className="mt-5 font-heading text-2xl font-semibold text-gold">
            Level {level.n} cleared
          </h2>
          <p className="mt-1.5 text-sm text-muted-foreground">{level.title}</p>
          {result && <StarRow stars={result.stars} />}
        </div>
        {result && result.lines.length > 0 && (
          <div className="mt-5 w-full rounded-xl bg-secondary/40 px-4 py-3 ring-1 ring-border/60">
            {result.lines.map((line) => (
              <p key={line} className="stat-num py-0.5 text-sm text-foreground/90">
                {line}
              </p>
            ))}
          </div>
        )}
        <div className="mt-8 flex w-full flex-col gap-2">
          {hasNext ? (
            <Button size="lg" className="w-full" onClick={onNext}>
              Next level
            </Button>
          ) : (
            <div className="flex items-center justify-center gap-2 rounded-xl bg-gold/10 py-3 text-sm font-medium text-gold ring-1 ring-gold/25">
              <Flag className="size-4" />
              Campaign complete
            </div>
          )}
          <Button variant="secondary" size="lg" className="w-full" onClick={onRetry}>
            Retry
          </Button>
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onBackToList}>
            Back to campaign
          </Button>
        </div>
      </div>
    )
  }

  if (stage === 'failed') {
    return (
      <div className="animate-rise-in flex flex-col items-center px-2 py-14 text-center">
        <div role="status" aria-live="assertive" className="contents">
          <div className="flex size-16 items-center justify-center rounded-full bg-suit-red/12 ring-1 ring-suit-red/30">
            <X className="size-8 text-suit-red" strokeWidth={2.4} />
          </div>
          <h2 className="mt-5 font-heading text-2xl font-semibold text-suit-red">Not this time</h2>
          <p className="mt-1.5 max-w-[16rem] text-sm text-muted-foreground">{level.goal}</p>
          {progress && <p className="stat-num mt-2 text-sm text-foreground/80">{progress}</p>}
        </div>
        <div className="mt-8 flex w-full flex-col gap-2">
          <Button size="lg" className="w-full" onClick={onRetry}>
            Retry
          </Button>
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onBackToList}>
            Back to campaign
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="animate-rise-in">
      {/* slim goal HUD */}
      <div className="mb-5 rounded-2xl bg-secondary/40 px-4 py-3 ring-1 ring-border/60">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[0.62rem] font-semibold tracking-[0.14em] text-gold/90 uppercase">
            Level {level.n} · {MODE_LABEL[level.mode]}
          </span>
          <div className="flex items-center gap-2">
            {progress && (
              <span
                role="status"
                aria-live="polite"
                className="stat-num text-sm font-semibold text-gold"
              >
                {progress}
              </span>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="-mr-1 text-muted-foreground"
              onClick={onQuit}
            >
              Quit
            </Button>
          </div>
        </div>
        <p className="mt-1 text-[0.8rem] leading-snug text-muted-foreground">{level.goal}</p>
      </div>

      <ModeMount level={level} runKey={runKey} onExit={onQuit} />
    </div>
  )
}

/** Staggered star reveal — earned stars pop in via `star-pop` (nth-child delays
 *  live in index.css); unearned ones sit as muted outlines. */
function StarRow({ stars }: { stars: 1 | 2 | 3 }) {
  return (
    <div className="mt-4 flex items-center gap-2" aria-label={`${stars} of 3 stars`}>
      {([1, 2, 3] as const).map((n) => (
        <Star
          key={n}
          aria-hidden
          strokeWidth={1.6}
          className={cn(
            'size-9',
            n <= stars ? 'star-pop fill-gold text-gold' : 'text-muted-foreground/35',
          )}
        />
      ))}
    </div>
  )
}

/** Mount the target mode with a fresh session per runKey. */
function ModeMount({
  level,
  runKey,
  onExit,
}: {
  level: Level
  runKey: number
  onExit: () => void
}) {
  switch (level.mode) {
    case 'card-values':
      return (
        <Card key={runKey}>
          <CardContent className="py-2">
            <DrillCardValues inCampaign />
          </CardContent>
        </Card>
      )
    case 'countdown':
      return (
        <Card key={runKey}>
          <CardContent className="py-2">
            <DrillCountdown forcedSpeed={level.config?.speed} />
          </CardContent>
        </Card>
      )
    case 'true-count':
      return (
        <Card key={runKey}>
          <CardContent className="py-2">
            <DrillTrueCount />
          </CardContent>
        </Card>
      )
    case 'play':
      return (
        <PlayScreen key={runKey} campaign={{ decks: level.config?.decks ?? 6, onExit }} />
      )
  }
}
