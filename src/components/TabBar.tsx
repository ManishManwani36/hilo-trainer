import type { LucideIcon } from 'lucide-react'
import { Spade, Layers, Flag, GraduationCap, Gauge } from 'lucide-react'
import { cn } from '@/lib/utils'

export type TabKey = 'play' | 'drills' | 'campaign' | 'learn' | 'stats'

const TABS: { key: TabKey; label: string; icon: LucideIcon }[] = [
  { key: 'play', label: 'Play', icon: Spade },
  { key: 'drills', label: 'Drills', icon: Layers },
  { key: 'campaign', label: 'Campaign', icon: Flag },
  { key: 'learn', label: 'Learn', icon: GraduationCap },
  { key: 'stats', label: 'Stats', icon: Gauge },
]

interface TabBarProps {
  active: TabKey
  onChange: (tab: TabKey) => void
}

export function TabBar({ active, onChange }: TabBarProps) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40" aria-label="Primary">
      <div
        className="mx-auto grid max-w-md grid-cols-5 border-t border-border/80 bg-background/85 backdrop-blur-xl sm:border-x sm:border-border/50"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {TABS.map(({ key, label, icon: Icon }) => {
          const isActive = key === active
          return (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key)}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'group relative flex min-h-[3.75rem] flex-col items-center justify-center gap-1 text-[0.68rem] font-medium tracking-wide transition-colors',
                isActive ? 'text-gold' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <span
                className={cn(
                  'absolute top-0 h-0.5 w-8 rounded-full bg-gold transition-opacity',
                  isActive ? 'opacity-100' : 'opacity-0',
                )}
              />
              <Icon
                className={cn('size-5 transition-transform', isActive && '-translate-y-px')}
                strokeWidth={isActive ? 2.4 : 2}
              />
              <span>{label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
