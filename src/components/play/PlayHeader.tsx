import { Eye } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

export interface PeekInfo {
  rc: number
  tc: number
  decks: number
}

interface PlayHeaderProps {
  bankroll: number
  round: number
  coachOn: boolean
  hintOn: boolean
  onToggleCoach: (v: boolean) => void
  onToggleHint: (v: boolean) => void
  onPeek: () => void
  peek: PeekInfo | null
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
  round,
  coachOn,
  hintOn,
  onToggleCoach,
  onToggleHint,
  onPeek,
  peek,
}: PlayHeaderProps) {
  return (
    <div className="pt-5">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="font-heading text-xl leading-none font-semibold">True Count</h1>
          <div className="stat-num mt-1 text-xs text-muted-foreground">Round {round}</div>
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
