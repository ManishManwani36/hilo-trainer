import { useCallback, useEffect, useRef, useState } from 'react'
import type { Card } from '@/lib/cards'
import { buildDeck, shuffle } from '@/lib/cards'
import { hiloValue } from '@/lib/hilo'
import { emit } from '@/lib/events'
import { PlayingCard } from '@/components/PlayingCard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { updateStats } from '@/lib/stats'
import { cn } from '@/lib/utils'

type Mode = 'tap' | 'slow' | 'medium' | 'fast'
type Step = 'setup' | 'running' | 'entry' | 'result'

const SPEED: Record<Exclude<Mode, 'tap'>, number> = { slow: 1200, medium: 800, fast: 500 }
const MODES: { key: Mode; label: string; sub: string }[] = [
  { key: 'tap', label: 'Tap', sub: 'manual' },
  { key: 'slow', label: 'Slow', sub: '1.2s' },
  { key: 'medium', label: 'Medium', sub: '0.8s' },
  { key: 'fast', label: 'Fast', sub: '0.5s' },
]

const VISIBLE = 51 // one card held back
const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`

export function DrillCountdown({ forcedSpeed }: { forcedSpeed?: Mode } = {}) {
  const [mode, setMode] = useState<Mode>(forcedSpeed ?? 'tap')
  const [step, setStep] = useState<Step>('setup')
  const [deck, setDeck] = useState<Card[]>([])
  const [idx, setIdx] = useState(0)
  const [elapsedLive, setElapsedLive] = useState(0)
  const [elapsedFinal, setElapsedFinal] = useState(0)
  const [input, setInput] = useState('')
  const [result, setResult] = useState<{ correctRC: number; userRC: number; correct: boolean } | null>(null)
  const startRef = useRef(0)

  const hidden = deck[51]

  const finish = useCallback(() => {
    setElapsedFinal(performance.now() - startRef.current)
    setStep('entry')
  }, [])

  // auto-deal: re-arms on each idx while running
  useEffect(() => {
    if (step !== 'running' || mode === 'tap') return
    const t = setTimeout(() => {
      if (idx < VISIBLE - 1) setIdx((v) => v + 1)
      else finish()
    }, SPEED[mode])
    return () => clearTimeout(t)
  }, [step, mode, idx, finish])

  // live timer
  useEffect(() => {
    if (step !== 'running') return
    const t = setInterval(() => setElapsedLive(performance.now() - startRef.current), 100)
    return () => clearInterval(t)
  }, [step])

  function start() {
    setDeck(shuffle(buildDeck()))
    setIdx(0)
    setElapsedLive(0)
    setInput('')
    setResult(null)
    startRef.current = performance.now()
    setStep('running')
  }

  function tapAdvance() {
    if (step !== 'running' || mode !== 'tap') return
    if (idx < VISIBLE - 1) setIdx((v) => v + 1)
    else finish()
  }

  function submit() {
    const parsed = parseInt(input, 10)
    if (Number.isNaN(parsed)) return
    const correctRC = -hiloValue(hidden)
    const correct = parsed === correctRC
    setResult({ correctRC, userRC: parsed, correct })
    setStep('result')
    emit({ type: 'countdownFinish', correct, seconds: elapsedFinal / 1000, speed: mode })
    const t = Math.round(elapsedFinal)
    updateStats((s) => {
      s.countdown.runs += 1
      if (correct) {
        s.countdown.correct += 1
        s.countdown.bestTimeMs =
          s.countdown.bestTimeMs == null ? t : Math.min(s.countdown.bestTimeMs, t)
      }
    })
  }

  const fmt = (n: number) => (n < 0 ? `−${Math.abs(n)}` : String(n))

  if (step === 'setup') {
    return (
      <div className="flex flex-col items-center">
        <p className="mb-1 text-center text-sm text-muted-foreground">
          One shuffled deck, one card held back.
        </p>
        <p className="mb-6 max-w-xs text-center text-[0.8rem] leading-relaxed text-muted-foreground/80">
          Count down the 51 cards you see. A full deck nets zero, so your running count reveals the
          hidden card.
        </p>
        <div className="grid w-full grid-cols-2 gap-2.5">
          {(forcedSpeed ? MODES.filter((m) => m.key === forcedSpeed) : MODES).map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setMode(m.key)}
              aria-current={mode === m.key ? 'true' : undefined}
              className={cn(
                'flex flex-col items-start rounded-xl px-4 py-3 ring-1 transition',
                mode === m.key
                  ? 'bg-gold/12 ring-gold/50'
                  : 'bg-secondary/50 ring-border/60 hover:bg-secondary',
              )}
            >
              <span className={cn('font-medium', mode === m.key && 'text-gold')}>{m.label}</span>
              <span className="stat-num text-[0.7rem] text-muted-foreground">{m.sub}</span>
            </button>
          ))}
        </div>
        <Button className="mt-6 w-full" size="lg" onClick={start}>
          Start countdown
        </Button>
      </div>
    )
  }

  const showHidden = step === 'result'

  return (
    <div className="flex flex-col items-center">
      {/* progress + held-back card */}
      <div className="flex w-full items-center justify-between">
        <div className="flex-1">
          <div className="mb-1.5 flex items-baseline justify-between">
            <span className="stat-num text-sm text-muted-foreground">
              {Math.min(idx + 1, VISIBLE)} / {VISIBLE}
            </span>
            <span className="stat-num text-sm font-semibold text-gold">
              {secs(step === 'running' ? elapsedLive : elapsedFinal)}
            </span>
          </div>
          <Progress value={(Math.min(idx + 1, VISIBLE) / VISIBLE) * 100} />
        </div>
        <div className="ml-4 flex flex-col items-center">
          <PlayingCard card={hidden} faceDown={!showHidden} size="sm" />
          <span className="mt-1 text-[0.6rem] tracking-wide text-muted-foreground uppercase">
            held back
          </span>
        </div>
      </div>

      {/* card zone */}
      <div className="mt-8 flex min-h-[10rem] items-center justify-center">
        {step === 'running' && (
          <button
            type="button"
            onClick={tapAdvance}
            disabled={mode !== 'tap'}
            className="rounded-2xl outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default"
            aria-label="Advance to next card"
          >
            <div key={idx} className="animate-flash-in">
              <PlayingCard card={deck[idx]} size="lg" />
            </div>
          </button>
        )}
        {step === 'entry' && (
          <div className="flex w-full max-w-[15rem] flex-col items-center">
            <label
              htmlFor="countdown-rc-input"
              className="mb-1.5 text-center text-xs tracking-wide text-muted-foreground uppercase"
            >
              Your running count
            </label>
            <Input
              id="countdown-rc-input"
              autoFocus
              value={input}
              onChange={(e) => {
                const v = e.target.value
                if (/^-?\d*$/.test(v)) setInput(v)
              }}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              className="stat-num h-14 text-center text-3xl font-semibold"
            />
            <Button className="mt-3 w-full" size="lg" onClick={submit}>
              Reveal
            </Button>
          </div>
        )}
        {step === 'result' && result && (
          <div className="flex flex-col items-center">
            <span
              role="status"
              aria-live="polite"
              className={cn(
                'stat-num text-lg font-semibold',
                result.correct ? 'text-gold' : 'text-suit-red',
              )}
            >
              {result.correct ? 'Nailed it' : 'Off this time'}
            </span>
            <div className="stat-num mt-3 flex items-center gap-5 text-sm">
              <span>
                <span className="text-muted-foreground">You </span>
                {fmt(result.userRC)}
              </span>
              <span>
                <span className="text-muted-foreground">Actual </span>
                <span className="text-gold">{fmt(result.correctRC)}</span>
              </span>
              <span>
                <span className="text-muted-foreground">Time </span>
                {secs(elapsedFinal)}
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="mt-6 flex w-full flex-col gap-2">
        {step === 'running' && mode === 'tap' && (
          <p className="text-center text-xs text-muted-foreground">Tap the card to deal the next one</p>
        )}
        {step === 'result' && (
          <>
            <Button className="w-full" size="lg" onClick={start}>
              Run again
            </Button>
            {!forcedSpeed && (
              <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setStep('setup')}>
                Change speed
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
