import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface StatTileProps {
  label: string
  value: string
  hint?: ReactNode
  tone?: 'default' | 'gold' | 'red'
}

export function StatTile({ label, value, hint, tone = 'default' }: StatTileProps) {
  return (
    <div className="rounded-lg bg-secondary/40 px-3 py-2.5 ring-1 ring-border/60">
      <div className="text-[0.68rem] font-medium tracking-wide text-muted-foreground uppercase">
        {label}
      </div>
      <div
        className={cn(
          'stat-num mt-1 text-xl leading-none font-semibold',
          tone === 'gold' && 'text-gold',
          tone === 'red' && 'text-suit-red',
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-1 text-[0.7rem] text-muted-foreground">{hint}</div>}
    </div>
  )
}
