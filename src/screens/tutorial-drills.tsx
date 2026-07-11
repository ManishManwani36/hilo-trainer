import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Card } from '@/lib/cards'
import { buildDeck, shuffle } from '@/lib/cards'
import { hiloValue, runningCount, trueCount } from '@/lib/hilo'
import { PlayingCard } from '@/components/PlayingCard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

// U+2212 minus for display so signs match the rest of the app.
export const fmt = (n: number) => (n < 0 ? `−${Math.abs(n)}` : String(n))
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0')

const numeric = /^-?\d*$/

// ── Step 3 · flash a card, tap its value, reach 5 correct ────────────────────
type Choice = -1 | 0 | 1
const CHOICES: { label: string; value: Choice }[] = [
  { label: '−1', value: -1 },
  { label: '0', value: 0 },
  { label: '+1', value: 1 },
]
const GOAL = 5

export function CardValueTry({ onComplete }: { onComplete: () => void }) {
  const [queue, setQueue] = useState<Card[]>(() => shuffle(buildDeck()))
  const [i, setI] = useState(0)
  const [correct, setCorrect] = useState(0)
  const [feedback, setFeedback] = useState<{ choice: Choice; right: boolean } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fired = useRef(false)

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const card = queue[i]!
  const done = correct >= GOAL

  function answer(choice: Choice) {
    if (feedback || done) return
    const right = hiloValue(card) === choice
    const next = right ? correct + 1 : correct
    setCorrect(next)
    setFeedback({ choice, right })
    if (next >= GOAL) {
      if (!fired.current) { fired.current = true; onComplete() }
      return // freeze on the winning card
    }
    timer.current = setTimeout(() => {
      setFeedback(null)
      setI((prev) => {
        const n = prev + 1
        if (n >= queue.length) { setQueue(shuffle(buildDeck())); return 0 }
        return n
      })
    }, right ? 480 : 820)
  }

  return (
    <div className="flex flex-col items-center">
      <StepHeading>Try it</StepHeading>
      <StepLede>Tap the Hi-Lo value. Five correct and you&apos;ve got the buckets down.</StepLede>

      <div className="mb-4 flex items-center gap-1.5" aria-hidden>
        {Array.from({ length: GOAL }, (_, k) => (
          <span
            key={k}
            className={cn(
              'size-2.5 rounded-full transition-colors',
              k < correct ? 'bg-gold' : 'bg-muted-foreground/25',
            )}
          />
        ))}
      </div>

      <div key={`${i}-${card.rank}${card.suit}`} className="animate-flash-in">
        <PlayingCard card={card} size="lg" />
      </div>

      <div className="mt-4 h-6 text-sm" role="status" aria-live="polite">
        {done ? (
          <span className="stat-num font-semibold text-gold">5 for 5 — nailed the values.</span>
        ) : feedback ? (
          feedback.right ? (
            <span className="stat-num font-semibold text-gold">Correct</span>
          ) : (
            <span className="stat-num font-semibold text-suit-red">
              {card.rank} counts as {signed(hiloValue(card))}
            </span>
          )
        ) : (
          <span className="text-muted-foreground">{correct} / {GOAL} correct</span>
        )}
      </div>

      <div className="mt-3 grid w-full grid-cols-3 gap-2.5">
        {CHOICES.map(({ label, value }) => {
          const isRight = feedback && hiloValue(card) === value
          const isWrongPick = feedback && feedback.choice === value && !feedback.right
          return (
            <button
              key={value}
              type="button"
              onClick={() => answer(value)}
              disabled={!!feedback || done}
              className={cn(
                'stat-num flex h-16 items-center justify-center rounded-2xl text-2xl font-semibold ring-1 transition active:translate-y-px disabled:opacity-100',
                'bg-secondary text-foreground ring-border',
                isRight && 'bg-gold text-gold-foreground ring-gold',
                isWrongPick && 'bg-suit-red/90 text-foreground ring-suit-red',
              )}
            >
              {label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ── Step 5 · watch 5 cards, enter the final running count ────────────────────
const SEQ_LEN = 5

export function SequenceCount({ onComplete }: { onComplete: () => void }) {
  const [cards, setCards] = useState<Card[]>(() => shuffle(buildDeck()).slice(0, SEQ_LEN))
  const [revealed, setRevealed] = useState(0)
  const [input, setInput] = useState('')
  const [attempt, setAttempt] = useState(1)
  const [result, setResult] = useState<{ right: boolean } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const fired = useRef(false)

  // flip the cards up one at a time
  useEffect(() => {
    if (revealed >= cards.length) return
    const t = setTimeout(() => setRevealed((r) => r + 1), revealed === 0 ? 400 : 680)
    return () => clearTimeout(t)
  }, [revealed, cards])

  const allShown = revealed >= cards.length
  const expected = useMemo(() => runningCount(cards), [cards])

  function submit() {
    if (result) return
    const parsed = parseInt(input, 10)
    if (Number.isNaN(parsed)) { inputRef.current?.focus(); return }
    const right = parsed === expected
    setResult({ right })
    if ((right || attempt >= 2) && !fired.current) { fired.current = true; onComplete() }
  }

  function retry() {
    setCards(shuffle(buildDeck()).slice(0, SEQ_LEN))
    setRevealed(0)
    setInput('')
    setAttempt(2)
    setResult(null)
  }

  const canRetry = result && !result.right && attempt === 1
  const showMath = result && !result.right

  return (
    <div className="flex flex-col items-center">
      <StepHeading>Count a sequence</StepHeading>
      <StepLede>Add each card as it flips. What&apos;s the running count at the end?</StepLede>

      <div className="flex justify-center gap-1.5">
        {cards.map((c, idx) => (
          <PlayingCard key={idx} card={c} faceDown={idx >= revealed} size="sm" dealDelayMs={idx * 55} />
        ))}
      </div>

      {allShown && (
        <div className="mt-6 w-full max-w-[15rem] animate-flash-in">
          <label
            htmlFor="tut-seq-input"
            className="mb-1.5 block text-center text-xs tracking-wide text-muted-foreground uppercase"
          >
            Final running count
          </label>
          <Input
            id="tut-seq-input"
            ref={inputRef}
            autoFocus
            value={input}
            onChange={(e) => { if (numeric.test(e.target.value)) setInput(e.target.value) }}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            readOnly={!!result}
            className={cn('stat-num h-14 text-center text-3xl font-semibold', result && 'opacity-60')}
          />
        </div>
      )}

      <div className="mt-4 min-h-6 text-sm" role="status" aria-live="polite">
        {result &&
          (result.right ? (
            <span className="stat-num font-semibold text-gold">Correct — running count {fmt(expected)}.</span>
          ) : (
            <span className="stat-num font-semibold text-suit-red">
              Off — the count is {fmt(expected)}. Here&apos;s the math:
            </span>
          ))}
      </div>

      {showMath && <CountMath cards={cards} />}

      {allShown && !result && (
        <Button className="mt-4 w-full max-w-[15rem]" size="lg" onClick={submit}>
          Check
        </Button>
      )}
      {canRetry && (
        <Button className="mt-4 w-full max-w-[15rem]" size="lg" variant="secondary" onClick={retry}>
          Try again with new cards
        </Button>
      )}
    </div>
  )
}

function CountMath({ cards }: { cards: Card[] }) {
  let run = 0
  return (
    <div className="mt-1 w-full max-w-[15rem] rounded-xl bg-secondary/40 p-3 ring-1 ring-border/60">
      {cards.map((c, idx) => {
        const v = hiloValue(c)
        run += v
        return (
          <div key={idx} className="stat-num flex items-center justify-between py-0.5 text-sm">
            <span className="text-foreground/90">
              {c.rank} <span className="text-muted-foreground">→ {signed(v)}</span>
            </span>
            <span className="text-muted-foreground">
              running <span className="font-semibold text-gold">{fmt(run)}</span>
            </span>
          </div>
        )
      })}
    </div>
  )
}

// ── Step 6 · true count = RC ÷ decks, drop the remainder ─────────────────────
const TRY_RC = -6
const TRY_DECKS = 2

export function TrueCountTry({ onComplete }: { onComplete: () => void }) {
  const [input, setInput] = useState('')
  const [result, setResult] = useState<{ right: boolean } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const fired = useRef(false)

  const expected = trueCount(TRY_RC, TRY_DECKS * 52) // −3

  function submit() {
    if (result) return
    const parsed = parseInt(input, 10)
    if (Number.isNaN(parsed)) { inputRef.current?.focus(); return }
    setResult({ right: parsed === expected })
    if (!fired.current) { fired.current = true; onComplete() }
  }

  return (
    <div className="flex flex-col items-center">
      <StepHeading>The true count</StepHeading>
      <StepLede>Divide the running count by the decks remaining, then ignore the remainder.</StepLede>

      <div className="w-full max-w-[17rem] rounded-xl bg-secondary/40 p-3.5 text-center ring-1 ring-border/60">
        <div className="text-[0.62rem] tracking-wide text-muted-foreground uppercase">Worked example</div>
        <div className="stat-num mt-1 text-lg">
          RC 8 <span className="text-muted-foreground">÷</span> 3 decks{' '}
          <span className="text-muted-foreground">=</span>{' '}
          <span className="font-semibold text-gold">{trueCount(8, 3 * 52)}</span>
        </div>
        <div className="mt-0.5 text-[0.72rem] text-muted-foreground italic">
          8 ÷ 3 is 2.67 — drop the .67, true count is 2.
        </div>
      </div>

      <div className="mt-6 flex items-center gap-3" aria-hidden>
        <Figure label="Running count" value={fmt(TRY_RC)} />
        <span className="stat-num text-2xl text-muted-foreground">÷</span>
        <Figure label="Decks left" value={String(TRY_DECKS)} />
      </div>

      <div className="mt-6 w-full max-w-[15rem]">
        <label
          htmlFor="tut-tc-input"
          className="mb-1.5 block text-center text-xs tracking-wide text-muted-foreground uppercase"
        >
          Your true count
        </label>
        <Input
          id="tut-tc-input"
          ref={inputRef}
          value={input}
          onChange={(e) => { if (numeric.test(e.target.value)) setInput(e.target.value) }}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          inputMode="numeric"
          autoComplete="off"
          placeholder="0"
          readOnly={!!result}
          className={cn('stat-num h-14 text-center text-3xl font-semibold', result && 'opacity-60')}
        />
      </div>

      <div className="mt-4 min-h-6 text-sm" role="status" aria-live="polite">
        {result &&
          (result.right ? (
            <span className="stat-num font-semibold text-gold">Correct — true count {fmt(expected)}.</span>
          ) : (
            <span className="stat-num font-semibold text-suit-red">
              True count is {fmt(expected)} — {fmt(TRY_RC)} ÷ {TRY_DECKS}.
            </span>
          ))}
      </div>

      {!result && (
        <Button className="mt-2 w-full max-w-[15rem]" size="lg" onClick={submit}>
          Check
        </Button>
      )}
    </div>
  )
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col items-center rounded-xl bg-secondary/50 px-5 py-3 ring-1 ring-border/60">
      <span className="stat-num text-3xl font-semibold text-foreground">{value}</span>
      <span className="mt-1 text-[0.6rem] tracking-wide text-muted-foreground uppercase">{label}</span>
    </div>
  )
}

// shared per-step lead-ins
export function StepHeading({ children }: { children: ReactNode }) {
  return <h2 className="font-heading text-2xl font-semibold tracking-tight">{children}</h2>
}
export function StepLede({ children }: { children: ReactNode }) {
  return (
    <p className="mt-1.5 mb-6 max-w-sm text-center text-sm leading-relaxed text-muted-foreground">
      {children}
    </p>
  )
}
