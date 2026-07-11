import { useEffect, useRef, useState } from 'react'
import { Check, Lock } from 'lucide-react'
import {
  LEVELS,
  loadCampaign,
  completeLevel,
  createEvaluator,
  bestStars,
  recordStars,
  type Level,
  type LevelResult,
} from '@/lib/campaign'
import { subscribe } from '@/lib/events'
import { levelPassed } from '@/lib/rewards'
import { ScreenHeader } from '@/components/ScreenHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { CampaignRun, type RunStage } from './campaign-run'

type Evaluator = ReturnType<typeof createEvaluator>
type Stage = 'list' | RunStage

/**
 * `active` = is Campaign the visible tab. App keeps every tab mounted (see App.tsx),
 * so we only subscribe to training events while Campaign is on screen — otherwise a
 * drill run on another tab would feed a paused campaign evaluator.
 *
 * `onRunActive` lets App know when a level run (running/passed/failed screens) is
 * up, so app-level chrome like the StreakChip can hide behind it.
 */
export function CampaignScreen({
  active,
  onRunActive,
}: {
  active: boolean
  onRunActive?: (running: boolean) => void
}) {
  const [completed, setCompleted] = useState<string[]>(() => loadCampaign().completed)
  const [level, setLevel] = useState<Level | null>(null)
  const [stage, setStage] = useState<Stage>('list')
  const [progress, setProgress] = useState('')
  const [result, setResult] = useState<LevelResult | null>(null)
  const [runKey, setRunKey] = useState(0)
  const [replayId, setReplayId] = useState<string | null>(null)

  const evaluatorRef = useRef<Evaluator | null>(null)
  const doneRef = useRef(false)

  const currentIndex = LEVELS.findIndex((l) => !completed.includes(l.id))

  const runActive = level !== null && stage !== 'list'
  useEffect(() => {
    onRunActive?.(runActive)
  }, [onRunActive, runActive])

  // Feed live training events into the running level's evaluator and watch its verdict.
  useEffect(() => {
    if (stage !== 'running' || !active || !level) return
    const evaluator = evaluatorRef.current
    if (!evaluator) return
    return subscribe((e) => {
      if (doneRef.current) return
      evaluator.onEvent(e)
      const s = evaluator.status()
      setProgress(s.progress)
      if (s.state === 'passed') {
        doneRef.current = true
        const res = evaluator.result()! // non-null once passed (campaign.ts contract)
        const prev = bestStars(level.id)
        const firstPass = !loadCampaign().completed.includes(level.id)
        completeLevel(level.id)
        recordStars(level.id, res.stars)
        levelPassed(level.id, { stars: res.stars, prevStars: prev, firstPass })
        setCompleted(loadCampaign().completed)
        setResult(res)
        setStage('passed')
      } else if (s.state === 'failed') {
        doneRef.current = true
        setStage('failed')
      }
    })
  }, [stage, active, runKey, level])

  function startLevel(next: Level) {
    const evaluator = createEvaluator(next)
    evaluatorRef.current = evaluator
    doneRef.current = false
    setLevel(next)
    setProgress(evaluator.status().progress)
    setResult(null)
    setReplayId(null)
    setRunKey((k) => k + 1)
    setStage('running')
  }

  function retry() {
    const evaluator = evaluatorRef.current
    if (!evaluator) return
    evaluator.reset()
    doneRef.current = false
    setProgress(evaluator.status().progress)
    setResult(null)
    setRunKey((k) => k + 1) // remount the mode with a fresh session
    setStage('running')
  }

  function nextLevel() {
    if (!level) return
    const idx = LEVELS.findIndex((l) => l.id === level.id)
    const following = LEVELS[idx + 1]
    if (following) startLevel(following)
    else backToList()
  }

  function backToList() {
    evaluatorRef.current = null
    doneRef.current = false
    setLevel(null)
    setProgress('')
    setResult(null)
    setStage('list')
  }

  if (level && stage !== 'list') {
    const idx = LEVELS.findIndex((l) => l.id === level.id)
    return (
      <div className="animate-rise-in">
        <CampaignRun
          level={level}
          stage={stage}
          progress={progress}
          result={result}
          runKey={runKey}
          hasNext={idx + 1 < LEVELS.length}
          onQuit={backToList}
          onRetry={retry}
          onNext={nextLevel}
          onBackToList={backToList}
        />
      </div>
    )
  }

  return (
    <div className="animate-rise-in">
      <ScreenHeader title="Campaign" subtitle="Clear each level to unlock the next." />

      {currentIndex === -1 && (
        <div className="mb-3 flex items-center justify-center gap-2 rounded-xl bg-gold/10 py-3 text-sm font-medium text-gold ring-1 ring-gold/25">
          <Check className="size-4" strokeWidth={2.4} />
          All levels cleared
        </div>
      )}

      <div className="flex flex-col gap-2.5">
        {LEVELS.map((l, i) => {
          if (completed.includes(l.id)) {
            // Completed rows stay tappable — replay chases stars (SPEC B7).
            if (l.id === replayId) {
              return <CurrentCard key={l.id} level={l} onStart={startLevel} replay />
            }
            return (
              <DoneRow
                key={l.id}
                level={l}
                stars={bestStars(l.id)}
                onSelect={() => setReplayId(l.id)}
              />
            )
          }
          if (i === currentIndex) return <CurrentCard key={l.id} level={l} onStart={startLevel} />
          return <LockedRow key={l.id} level={l} />
        })}
      </div>
    </div>
  )
}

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

function CurrentCard({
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

function DoneRow({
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

function LockedRow({ level }: { level: Level }) {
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
