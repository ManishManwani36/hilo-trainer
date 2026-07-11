import { useState, type CSSProperties } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { CardValueTry, SequenceCount, TrueCountTry } from './tutorial-drills'
import { WelcomeStep, ValuesStep, RunningCountStep, PracticeStep } from './tutorial-static'

// Same midnight-felt wash the app body carries — the overlay covers the body,
// so it has to paint its own vignette (index.css sets this on <body>).
const feltBackground: CSSProperties = {
  background:
    'radial-gradient(125% 85% at 50% -12%, hsl(158 24% 10% / 0.85), transparent 58%),' +
    'radial-gradient(120% 90% at 50% 118%, hsl(160 34% 7% / 0.65), transparent 55%),' +
    'var(--background)',
}

// gated steps require the user to complete the interaction before Continue lights up.
const STEPS = [
  { key: 'welcome', gated: false },
  { key: 'values', gated: false },
  { key: 'cardDrill', gated: true },
  { key: 'running', gated: false },
  { key: 'sequence', gated: true },
  { key: 'trueCount', gated: true },
  { key: 'practice', gated: false },
] as const

const LAST = STEPS.length - 1

/** Full-screen onboarding overlay. `onDone` fires on finish or skip; App owns persistence. */
export function TutorialFlow({ onDone }: { onDone(): void }) {
  const [step, setStep] = useState(0)
  const [done, setDone] = useState<boolean[]>(() => Array(STEPS.length).fill(false))

  function markDone(idx: number) {
    setDone((prev) => {
      if (prev[idx]) return prev
      const next = [...prev]
      next[idx] = true
      return next
    })
  }

  const current = STEPS[step]!
  const blocked = current.gated && !done[step]

  function next() {
    if (step >= LAST) onDone()
    else setStep(step + 1)
  }
  function back() {
    if (step > 0) setStep(step - 1)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col"
      style={feltBackground}
      role="dialog"
      aria-modal="true"
      aria-label="Hi-Lo tutorial"
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col overflow-hidden px-4">
        <header className="flex shrink-0 items-center justify-between gap-3 pt-5 pb-3">
          <div className="flex items-center gap-1.5" role="group" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
            {STEPS.map((s, idx) => (
              <span
                key={s.key}
                aria-hidden
                className={cn(
                  'h-1.5 rounded-full transition-all',
                  idx === step ? 'w-6 bg-gold' : idx < step ? 'w-1.5 bg-gold/60' : 'w-1.5 bg-muted-foreground/30',
                )}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={onDone}
            className="-mr-1 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            Skip
            <X className="size-4" />
          </button>
        </header>

        <main className="flex-1 overflow-y-auto py-3">
          <div key={step} className="animate-rise-in">
            {step === 0 && <WelcomeStep />}
            {step === 1 && <ValuesStep />}
            {step === 2 && <CardValueTry onComplete={() => markDone(2)} />}
            {step === 3 && <RunningCountStep />}
            {step === 4 && <SequenceCount onComplete={() => markDone(4)} />}
            {step === 5 && <TrueCountTry onComplete={() => markDone(5)} />}
            {step === 6 && <PracticeStep />}
          </div>
        </main>

        <footer className="flex shrink-0 items-center gap-2.5 border-t border-border/60 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {step > 0 && (
            <Button variant="ghost" size="lg" className="px-5 text-muted-foreground" onClick={back}>
              Back
            </Button>
          )}
          <Button size="lg" className="flex-1" disabled={blocked} onClick={next}>
            {step === LAST ? 'Start playing' : 'Continue'}
          </Button>
        </footer>
      </div>
    </div>
  )
}
