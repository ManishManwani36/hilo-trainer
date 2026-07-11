import { useEffect, useRef, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import type { Card } from '@/lib/cards'
import { buildDeck, shuffle } from '@/lib/cards'
import { hiloValue } from '@/lib/hilo'
import { emit } from '@/lib/events'
import { PlayingCard } from '@/components/PlayingCard'
import { Button } from '@/components/ui/button'
import { updateStats, pct } from '@/lib/stats'
import { cn } from '@/lib/utils'

type Choice = -1 | 0 | 1
const CHOICES: { label: string; value: Choice }[] = [
  { label: '−1', value: -1 },
  { label: '0', value: 0 },
  { label: '+1', value: 1 },
]

interface Session {
  attempts: number
  correct: number
  totalRt: number
}

interface DrillCardValuesProps {
  /** True when mounted inside a campaign run — hides "Reset session" since campaign
   *  progress is tracked by the evaluator (off the training-event stream), not this
   *  component's local session state, and the two would desync if reset mid-attempt. */
  inCampaign?: boolean
}

export function DrillCardValues({ inCampaign = false }: DrillCardValuesProps = {}) {
  const [queue, setQueue] = useState<Card[]>(() => shuffle(buildDeck()))
  const [i, setI] = useState(0)
  const [shownAt, setShownAt] = useState(() => performance.now())
  const [feedback, setFeedback] = useState<{ choice: Choice; correct: boolean } | null>(null)
  const [streak, setStreak] = useState(0)
  const [session, setSession] = useState<Session>({ attempts: 0, correct: 0, totalRt: 0 })
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const card = queue[i]

  function answer(choice: Choice) {
    if (feedback) return
    const rt = performance.now() - shownAt
    const correct = hiloValue(card) === choice
    const nextStreak = correct ? streak + 1 : 0
    setStreak(nextStreak)
    setSession((s) => ({
      attempts: s.attempts + 1,
      correct: s.correct + (correct ? 1 : 0),
      totalRt: s.totalRt + rt,
    }))
    setFeedback({ choice, correct })
    emit({ type: 'cardValueAnswer', correct, ms: Math.round(rt) })
    updateStats((s) => {
      s.cardValues.attempts += 1
      if (correct) s.cardValues.correct += 1
      s.cardValues.totalResponseMs += Math.round(rt)
      s.cardValues.bestStreak = Math.max(s.cardValues.bestStreak, nextStreak)
    })
    timer.current = setTimeout(advance, correct ? 420 : 780)
  }

  function advance() {
    setFeedback(null)
    setShownAt(performance.now())
    if (i + 1 >= queue.length) {
      setQueue(shuffle(buildDeck()))
      setI(0)
    } else {
      setI(i + 1)
    }
  }

  function resetSession() {
    if (timer.current) clearTimeout(timer.current)
    setQueue(shuffle(buildDeck()))
    setI(0)
    setFeedback(null)
    setStreak(0)
    setSession({ attempts: 0, correct: 0, totalRt: 0 })
    setShownAt(performance.now())
  }

  const correctValue = feedback ? hiloValue(card) : null
  const avg = session.attempts ? Math.round(session.totalRt / session.attempts) : 0

  return (
    <div className="flex flex-col items-center">
      <p className="mb-5 text-center text-sm text-muted-foreground">
        What's the Hi-Lo value of this card?
      </p>

      <div key={`${i}-${card.rank}`} className="animate-flash-in">
        <PlayingCard card={card} size="lg" />
      </div>

      <div className="mt-5 h-5 text-sm" role="status" aria-live="polite">
        {feedback ? (
          feedback.correct ? (
            <span className="stat-num font-semibold text-gold">Correct</span>
          ) : (
            <span className="stat-num font-semibold text-suit-red">
              {card.rank} counts as {correctValue! > 0 ? '+1' : correctValue}
            </span>
          )
        ) : (
          <span className="text-muted-foreground">Tap a value</span>
        )}
      </div>

      <div className="mt-4 grid w-full grid-cols-3 gap-2.5">
        {CHOICES.map(({ label, value }) => {
          const isCorrectBtn = feedback && hiloValue(card) === value
          const isWrongPick = feedback && feedback.choice === value && !feedback.correct
          return (
            <button
              key={value}
              type="button"
              onClick={() => answer(value)}
              disabled={!!feedback}
              className={cn(
                'stat-num flex h-16 items-center justify-center rounded-2xl text-2xl font-semibold ring-1 transition active:translate-y-px',
                'bg-secondary text-foreground ring-border',
                isCorrectBtn && 'bg-gold text-gold-foreground ring-gold',
                isWrongPick && 'bg-suit-red/90 text-foreground ring-suit-red',
              )}
            >
              {label}
            </button>
          )
        })}
      </div>

      <div className="mt-8 grid w-full grid-cols-4 gap-2 text-center">
        <SessionStat label="Streak" value={String(streak)} gold />
        <SessionStat label="Acc" value={`${pct(session.correct, session.attempts)}%`} />
        <SessionStat label="Avg" value={avg ? `${(avg / 1000).toFixed(1)}s` : '—'} />
        <SessionStat label="Seen" value={String(session.attempts)} />
      </div>

      {!inCampaign && (
        <Button variant="ghost" size="sm" className="mt-4 text-muted-foreground" onClick={resetSession}>
          <RotateCcw className="size-3.5" />
          Reset session
        </Button>
      )}
    </div>
  )
}

function SessionStat({ label, value, gold }: { label: string; value: string; gold?: boolean }) {
  return (
    <div>
      <div className={cn('stat-num text-lg font-semibold', gold && 'text-gold')}>{value}</div>
      <div className="text-[0.62rem] tracking-wide text-muted-foreground uppercase">{label}</div>
    </div>
  )
}
