import { Check, Flag, X } from 'lucide-react'
import type { Level } from '@/lib/campaign'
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
        </div>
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
