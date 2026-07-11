import { useMemo, useRef, useState } from 'react'
import { Divide } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { emit } from '@/lib/events'
import { updateStats, pct } from '@/lib/stats'
import { cn } from '@/lib/utils'

interface Question {
  rc: number
  decks: number
}

function newQuestion(): Question {
  // RC in −18…+18, ≠ 0 ; whole decks 1–6 (SPEC §2).
  let rc = 0
  while (rc === 0) rc = Math.floor(Math.random() * 37) - 18
  const decks = Math.floor(Math.random() * 6) + 1
  return { rc, decks }
}

export function DrillTrueCount() {
  const [q, setQ] = useState<Question>(() => newQuestion())
  const [input, setInput] = useState('')
  const [feedback, setFeedback] = useState<{ correct: boolean; expected: number } | null>(null)
  const [streak, setStreak] = useState(0)
  const [session, setSession] = useState({ attempts: 0, correct: 0 })
  const inputRef = useRef<HTMLInputElement>(null)

  const expected = useMemo(() => Math.trunc(q.rc / q.decks), [q])
  const fmt = (n: number) => (n < 0 ? `−${Math.abs(n)}` : String(n))

  function check() {
    if (feedback) return
    const parsed = parseInt(input, 10)
    if (Number.isNaN(parsed)) {
      inputRef.current?.focus()
      return
    }
    const correct = parsed === expected
    const nextStreak = correct ? streak + 1 : 0
    setStreak(nextStreak)
    setSession((s) => ({ attempts: s.attempts + 1, correct: s.correct + (correct ? 1 : 0) }))
    setFeedback({ correct, expected })
    emit({ type: 'trueCountAnswer', correct })
    updateStats((s) => {
      s.trueCount.attempts += 1
      if (correct) s.trueCount.correct += 1
      s.trueCount.bestStreak = Math.max(s.trueCount.bestStreak, nextStreak)
    })
  }

  function next() {
    setQ(newQuestion())
    setInput('')
    setFeedback(null)
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  return (
    <div className="flex flex-col items-center">
      <p className="mb-5 text-center text-sm text-muted-foreground">
        Divide, then truncate toward zero.
      </p>

      <div key={`${q.rc}/${q.decks}`} className="animate-flash-in flex items-center gap-4">
        <Figure label="Running count" value={fmt(q.rc)} />
        <Divide className="size-5 text-muted-foreground" />
        <Figure label="Decks left" value={String(q.decks)} />
      </div>

      <div className="mt-7 w-full max-w-[15rem]">
        <label
          htmlFor="true-count-input"
          className="mb-1.5 block text-center text-xs tracking-wide text-muted-foreground uppercase"
        >
          True count
        </label>
        <Input
          id="true-count-input"
          ref={inputRef}
          value={input}
          onChange={(e) => {
            const v = e.target.value
            if (/^-?\d*$/.test(v)) setInput(v)
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            if (feedback) next()
            else check()
          }}
          inputMode="numeric"
          autoComplete="off"
          placeholder="0"
          readOnly={!!feedback}
          className={cn(
            'stat-num h-14 text-center text-3xl font-semibold',
            feedback && 'cursor-default opacity-50',
          )}
        />
      </div>

      <div className="mt-4 h-6 text-sm" role="status" aria-live="polite">
        {feedback &&
          (feedback.correct ? (
            <span className="stat-num font-semibold text-gold">Correct — TC {fmt(expected)}</span>
          ) : (
            <span className="stat-num font-semibold text-suit-red">
              True count is {fmt(expected)}
            </span>
          ))}
      </div>

      <div className="mt-2 w-full max-w-[15rem]">
        {feedback ? (
          <Button className="w-full" size="lg" onClick={next}>
            Next
          </Button>
        ) : (
          <Button className="w-full" size="lg" variant="secondary" onClick={check}>
            Check
          </Button>
        )}
      </div>

      <div className="mt-8 grid w-full grid-cols-3 gap-2 text-center">
        <SessionStat label="Streak" value={String(streak)} gold />
        <SessionStat label="Accuracy" value={`${pct(session.correct, session.attempts)}%`} />
        <SessionStat label="Answered" value={String(session.attempts)} />
      </div>
    </div>
  )
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col items-center rounded-xl bg-secondary/50 px-5 py-3 ring-1 ring-border/60">
      <span className="stat-num text-3xl font-semibold text-foreground">{value}</span>
      <span className="mt-1 text-[0.62rem] tracking-wide text-muted-foreground uppercase">
        {label}
      </span>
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
