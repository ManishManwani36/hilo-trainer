import { Eye, LogOut } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

export interface PeekInfo {
  rc: number
  tc: number
  decks: number
}

interface PlayHeaderProps {
  bankroll: number
  hand: number
  decks: number
  decksLeft: number
  coachOn: boolean
  hintOn: boolean
  onToggleCoach: (v: boolean) => void
  onToggleHint: (v: boolean) => void
  onPeek: () => void
  peek: PeekInfo | null
  onQuit?: () => void
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="flex items-center gap-1.5 text-[0.72rem] text-muted-foreground">
      {label}
      <Switch size="sm" checked={checked} onCheckedChange={onChange} />
    </label>
  )
}

const fmt = (n: number) => (n < 0 ? `−${Math.abs(n)}` : `${n > 0 ? '+' : ''}${n}`)

export function PlayHeader({
  bankroll,
  hand,
  decks,
  decksLeft,
  coachOn,
  hintOn,
  onToggleCoach,
  onToggleHint,
  onPeek,
  peek,
  onQuit,
}: PlayHeaderProps) {
  return (
    <div className="pt-5">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="font-heading text-xl leading-none font-semibold">True Count</h1>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="stat-num text-xs text-muted-foreground">Hand {hand}</span>
            <span className="stat-num rounded-full bg-secondary/50 px-2 py-0.5 text-[0.62rem] text-muted-foreground ring-1 ring-border/60">
              {decks} deck{decks === 1 ? '' : 's'} · {decksLeft.toFixed(1)} left
            </span>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[0.6rem] tracking-[0.15em] text-muted-foreground uppercase">
            Bankroll
          </div>
          <div className="stat-num text-2xl leading-none font-semibold text-gold">
            {bankroll.toLocaleString('en-US')}
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {onQuit && (
            <button
              type="button"
              onClick={onQuit}
              className="flex items-center gap-1.5 rounded-full bg-secondary/60 px-3 py-1.5 text-[0.72rem] font-medium text-muted-foreground ring-1 ring-border transition hover:text-foreground"
            >
              <LogOut className="size-3.5" />
              Quit
            </button>
          )}
          <button
            type="button"
            onClick={onPeek}
            className={cn(
              'flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[0.72rem] font-medium ring-1 transition',
              peek
                ? 'bg-gold/15 text-gold ring-gold/40'
                : 'bg-secondary/60 text-muted-foreground ring-border hover:text-foreground',
            )}
          >
            <Eye className="size-3.5" />
            Peek
          </button>
        </div>
        <div className="flex items-center gap-3">
          <Toggle label="Coach" checked={coachOn} onChange={onToggleCoach} />
          <Toggle label="Hint" checked={hintOn} onChange={onToggleHint} />
        </div>
      </div>

      {peek && (
        <div className="animate-flash-in mt-3 grid grid-cols-3 gap-2 rounded-xl bg-gold/8 px-3 py-2.5 ring-1 ring-gold/25">
          <PeekFigure label="Running" value={fmt(peek.rc)} />
          <PeekFigure label="True" value={fmt(peek.tc)} />
          <PeekFigure label="Decks" value={peek.decks.toFixed(1)} />
        </div>
      )}
    </div>
  )
}

function PeekFigure({ label, value }: { label: string; value: string }) {
  return (
    <div className="text-center">
      <div className="stat-num text-lg leading-none font-semibold text-gold">{value}</div>
      <div className="mt-1 text-[0.58rem] tracking-wide text-muted-foreground uppercase">
        {label}
      </div>
    </div>
  )
}
