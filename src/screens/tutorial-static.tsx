import type { Card } from '@/lib/cards'
import { hiloValue } from '@/lib/hilo'
import { PlayingCard } from '@/components/PlayingCard'
import { cn } from '@/lib/utils'
import { StepHeading, StepLede, signed } from './tutorial-drills'

const c = (rank: Card['rank'], suit: Card['suit']): Card => ({ rank, suit })

// ── Step 1 · welcome + blueberry-pie analogy ────────────────────────────────
export function WelcomeStep() {
  const fan = [c('10', 'spades'), c('K', 'hearts'), c('A', 'spades')]
  return (
    <div className="flex flex-col items-center text-center">
      <div className="mb-6 flex justify-center gap-1.5">
        {fan.map((card, i) => (
          <PlayingCard key={i} card={card} size="sm" dealDelayMs={i * 90} />
        ))}
      </div>
      <StepHeading>Casinos fear this.</StepHeading>
      <p className="mt-1.5 font-heading text-lg text-gold">You can learn it in an afternoon.</p>
      <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">
        You&apos;re not memorizing cards. You track one thing — the ratio of high cards to low
        cards still in the shoe. When it&apos;s rich in tens and aces, the edge tips to you.
      </p>
      <div className="mt-5 w-full rounded-xl bg-secondary/40 p-4 text-left ring-1 ring-border/60">
        <div className="text-[0.62rem] tracking-[0.15em] text-gold/90 uppercase">
          The blueberry-pie trick
        </div>
        <p className="mt-1.5 text-[0.83rem] leading-relaxed text-muted-foreground">
          Picture the shoe as a blueberry pie. If the first slices come out with almost no
          blueberries, the rest must be packed with them. A shoe that has already dealt a pile of
          low cards is loaded with tens and aces — that&apos;s when you raise your bet.
        </p>
      </div>
    </div>
  )
}

// ── Step 2 · the three value buckets ────────────────────────────────────────
const BUCKETS: { value: number; label: string; tone: 'gold' | 'muted' | 'red'; cards: Card[] }[] = [
  {
    value: 1,
    label: 'Low cards',
    tone: 'gold',
    cards: [c('2', 'spades'), c('3', 'hearts'), c('4', 'clubs'), c('5', 'diamonds'), c('6', 'spades')],
  },
  {
    value: 0,
    label: 'Neutral',
    tone: 'muted',
    cards: [c('7', 'hearts'), c('8', 'spades'), c('9', 'diamonds')],
  },
  {
    value: -1,
    label: 'High cards',
    tone: 'red',
    cards: [c('10', 'clubs'), c('J', 'hearts'), c('Q', 'spades'), c('K', 'diamonds'), c('A', 'spades')],
  },
]

export function ValuesStep() {
  return (
    <div className="flex flex-col items-center">
      <StepHeading>The values</StepHeading>
      <StepLede>Every card is worth +1, 0, or −1. Three buckets — that&apos;s the whole system.</StepLede>
      <div className="flex w-full flex-col gap-3">
        {BUCKETS.map((b) => (
          <div key={b.value} className="rounded-xl bg-card p-3.5 ring-1 ring-foreground/10">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-sm font-medium text-foreground/90">{b.label}</span>
              <span
                className={cn(
                  'stat-num text-lg font-semibold',
                  b.tone === 'gold' && 'text-gold',
                  b.tone === 'red' && 'text-suit-red',
                  b.tone === 'muted' && 'text-muted-foreground',
                )}
              >
                {signed(b.value)}
              </span>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {b.cards.map((card, i) => (
                <PlayingCard key={i} card={card} size="sm" dealDelayMs={i * 45} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Step 4 · the running count carries + nets to zero ───────────────────────
const STRIP: Card[] = [
  c('5', 'spades'),
  c('K', 'hearts'),
  c('4', 'diamonds'),
  c('8', 'clubs'),
  c('6', 'spades'),
]

export function RunningCountStep() {
  let run = 0
  const rows = STRIP.map((card) => {
    run += hiloValue(card)
    return { card, run }
  })
  return (
    <div className="flex flex-col items-center">
      <StepHeading>The running count</StepHeading>
      <StepLede>
        One number. Start at 0 after the shuffle, add every card you see, and let it carry from
        hand to hand until the next shuffle.
      </StepLede>

      <div className="flex justify-center gap-2">
        {rows.map(({ card, run: r }, i) => (
          <div key={i} className="flex flex-col items-center gap-1.5">
            <PlayingCard card={card} size="sm" dealDelayMs={i * 70} />
            <span className="stat-num text-[0.7rem] text-muted-foreground">
              {signed(hiloValue(card))}
            </span>
            <span className="stat-num text-sm font-semibold text-gold">{r < 0 ? `−${Math.abs(r)}` : r}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[0.62rem] tracking-wide text-muted-foreground/80 uppercase">
        value · running total
      </p>

      <p className="mt-6 max-w-sm text-center text-[0.83rem] leading-relaxed text-muted-foreground">
        A full deck holds as many high cards as low cards, so once every card is dealt the running
        count lands back on exactly <span className="stat-num font-semibold text-foreground">0</span>.
        That&apos;s your built-in check.
      </p>
    </div>
  )
}

// ── Step 7 · how to practice in this app ────────────────────────────────────
const TOUR: { title: string; body: string }[] = [
  {
    title: 'Play',
    body: 'A full table with the count hidden. Peek is training wheels — aim for zero. Every third hand asks for your count, and the coach flags any off-book play.',
  },
  {
    title: 'Drills',
    body: 'Isolate one skill and grind it: card values, deck countdown, or true count.',
  },
  {
    title: 'Campaign',
    body: 'Linear levels that ramp the difficulty, from 20 clean card values to the six-deck boss.',
  },
]

export function PracticeStep() {
  return (
    <div className="flex flex-col items-center">
      <StepHeading>How to practice</StepHeading>
      <StepLede>Four skills, three places to build them. Here&apos;s the lay of the land.</StepLede>
      <div className="flex w-full flex-col gap-2.5">
        {TOUR.map((t) => (
          <div key={t.title} className="flex gap-3.5 rounded-xl bg-card p-3.5 ring-1 ring-foreground/10">
            <span className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-gold" aria-hidden />
            <div>
              <h3 className="font-heading text-[0.95rem] font-semibold">{t.title}</h3>
              <p className="mt-1 text-[0.83rem] leading-relaxed text-muted-foreground">{t.body}</p>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        That&apos;s it. Time to put a real edge on the house.
      </p>
    </div>
  )
}
