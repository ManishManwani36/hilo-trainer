import { useState } from 'react'
import { ScreenHeader } from '@/components/ScreenHeader'
import { Card, CardContent } from '@/components/ui/card'
import { DrillCardValues } from './drills-card-values'
import { DrillCountdown } from './drills-countdown'
import { DrillTrueCount } from './drills-true-count'
import { cn } from '@/lib/utils'

type DrillKey = 'cardValues' | 'countdown' | 'trueCount'

const DRILLS: { key: DrillKey; label: string; skill: string }[] = [
  { key: 'cardValues', label: 'Card Values', skill: 'Hi-Lo values' },
  { key: 'countdown', label: 'Countdown', skill: 'Running count' },
  { key: 'trueCount', label: 'True Count', skill: 'True count' },
]

export function DrillsScreen() {
  const [active, setActive] = useState<DrillKey>('cardValues')
  const current = DRILLS.find((d) => d.key === active)!

  return (
    <div className="animate-rise-in">
      <ScreenHeader title="Drills" subtitle="Isolate one skill and grind it." />

      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-secondary/40 p-1.5 ring-1 ring-border/50">
        {DRILLS.map((d) => (
          <button
            key={d.key}
            type="button"
            onClick={() => setActive(d.key)}
            aria-current={active === d.key ? 'true' : undefined}
            className={cn(
              'min-h-11 rounded-xl px-2 py-2 text-[0.8rem] font-medium transition',
              active === d.key
                ? 'bg-gold text-gold-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {d.label}
          </button>
        ))}
      </div>

      <p className="mt-2.5 mb-4 text-center text-[0.72rem] tracking-wide text-muted-foreground/80 uppercase">
        {current.skill}
      </p>

      <Card>
        <CardContent className="py-2">
          {active === 'cardValues' && <DrillCardValues />}
          {active === 'countdown' && <DrillCountdown />}
          {active === 'trueCount' && <DrillTrueCount />}
        </CardContent>
      </Card>
    </div>
  )
}
