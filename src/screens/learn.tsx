import { GraduationCap } from 'lucide-react'
import { ScreenHeader } from '@/components/ScreenHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'

const STEPS = [
  {
    n: 1,
    title: 'Perfect basic strategy',
    body: "The prerequisite. If you can't follow perfect basic strategy 100% of the time, card counting is useless. Drill it in Play with the coach on.",
  },
  {
    n: 2,
    title: 'Hi-Lo card values',
    body: 'Assign every card a value. Low cards left the shoe good for you (+1); high cards left it bad (−1). Middles are neutral.',
  },
  {
    n: 3,
    title: 'Running count',
    body: 'Add the value of every card you see, from the first card after the shuffle to the cut card. It carries across rounds. A full deck always nets to exactly 0.',
  },
  {
    n: 4,
    title: 'True count',
    body: 'Running count ÷ decks remaining, ignoring the remainder. The true count is what actually sizes your bet.',
  },
]

const VALUE_GROUPS = [
  { ranks: ['2', '3', '4', '5', '6'], value: '+1', tone: 'gold' as const },
  { ranks: ['7', '8', '9'], value: '0', tone: 'muted' as const },
  { ranks: ['10', 'J', 'Q', 'K', 'A'], value: '−1', tone: 'red' as const },
]

const TC_EXAMPLES = [
  { rc: '10', decks: '5', tc: '2' },
  { rc: '10', decks: '1', tc: '10' },
  { rc: '15', decks: '3', tc: '5' },
  { rc: '−12', decks: '4', tc: '−3' },
  { rc: '8', decks: '3', tc: '2', note: 'ignore remainder' },
]

const DRILL_MAP = [
  { skill: 'Basic strategy', drill: 'Play (coach on)' },
  { skill: 'Card values', drill: 'Card Values drill' },
  { skill: 'Running count', drill: 'Deck Countdown drill' },
  { skill: 'True count', drill: 'True Count drill' },
]

function SectionLabel({ children }: { children: string }) {
  return (
    <h2 className="mt-6 mb-2.5 text-[0.72rem] font-semibold tracking-[0.15em] text-gold/90 uppercase">
      {children}
    </h2>
  )
}

export function LearnScreen({ onRestartTutorial }: { onRestartTutorial: () => void }) {
  return (
    <div className="animate-rise-in">
      <ScreenHeader title="Learn" subtitle="The Hi-Lo system, distilled." />

      <SectionLabel>Four skills, in order</SectionLabel>
      <div className="flex flex-col gap-2.5">
        {STEPS.map((s) => (
          <Card key={s.n} size="sm">
            <CardContent className="flex gap-3.5">
              <span className="stat-num flex size-8 shrink-0 items-center justify-center rounded-full bg-gold/12 text-base font-semibold text-gold ring-1 ring-gold/25">
                {s.n}
              </span>
              <div>
                <h3 className="font-heading text-[0.95rem] font-semibold">{s.title}</h3>
                <p className="mt-1 text-[0.83rem] leading-relaxed text-muted-foreground">
                  {s.body}
                </p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <SectionLabel>Hi-Lo values</SectionLabel>
      <Card size="sm">
        <CardContent className="flex flex-col gap-3">
          {VALUE_GROUPS.map((g) => (
            <div key={g.value} className="flex items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {g.ranks.map((r) => (
                  <span
                    key={r}
                    className="stat-num flex h-7 min-w-7 items-center justify-center rounded-md bg-secondary px-1.5 text-sm font-medium ring-1 ring-border/70"
                  >
                    {r}
                  </span>
                ))}
              </div>
              <span
                className={cn(
                  'stat-num text-lg font-semibold',
                  g.tone === 'gold' && 'text-gold',
                  g.tone === 'red' && 'text-suit-red',
                  g.tone === 'muted' && 'text-muted-foreground',
                )}
              >
                {g.value}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>

      <SectionLabel>True count, worked</SectionLabel>
      <Card size="sm">
        <CardContent className="flex flex-col">
          {TC_EXAMPLES.map((e, i) => (
            <div key={i}>
              {i > 0 && <Separator className="my-2.5" />}
              <div className="flex items-center justify-between">
                <span className="stat-num text-sm text-foreground/90">
                  RC {e.rc} <span className="text-muted-foreground">÷</span> {e.decks}{' '}
                  {e.decks === '1' ? 'deck' : 'decks'}
                </span>
                <span className="flex items-center gap-2">
                  {e.note && (
                    <span className="text-[0.68rem] text-muted-foreground italic">
                      {e.note}
                    </span>
                  )}
                  <span className="stat-num text-base font-semibold text-gold">
                    TC {e.tc}
                  </span>
                </span>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <SectionLabel>How the drills map</SectionLabel>
      <Card size="sm">
        <CardContent className="flex flex-col gap-2">
          {DRILL_MAP.map((d) => (
            <div key={d.skill} className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{d.skill}</span>
              <span className="font-medium">{d.drill}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      <SectionLabel>Interactive tutorial</SectionLabel>
      <Button variant="secondary" className="w-full" size="lg" onClick={onRestartTutorial}>
        <GraduationCap className="size-4" />
        Restart tutorial
      </Button>
    </div>
  )
}
