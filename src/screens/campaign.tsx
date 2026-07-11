import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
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
import { CampaignRun, type RunStage } from './campaign-run'
import { CurrentCard, DoneRow, LockedRow } from './campaign-rows'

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
