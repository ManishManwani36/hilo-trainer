import type { GameState } from '@/lib/blackjack'
import { Button } from '@/components/ui/button'
import { Shuffle } from 'lucide-react'

export function SettlePanel({ state, onNext }: { state: GameState; onNext: () => void }) {
  const net = (state.results ?? []).reduce((sum, r) => sum + r.delta, 0)
  const netLabel = net > 0 ? `+${net}` : net < 0 ? `−${Math.abs(net)}` : '±0'
  const tone = net > 0 ? 'text-gold' : net < 0 ? 'text-suit-red' : 'text-muted-foreground'

  return (
    <div className="animate-rise-in flex flex-col items-center gap-3">
      <div className="text-center">
        <span className="text-[0.68rem] tracking-[0.15em] text-muted-foreground uppercase">
          Round result
        </span>
        <div className={`stat-num text-2xl font-semibold ${tone}`}>{netLabel} chips</div>
      </div>

      {state.needsShuffle && (
        <div className="flex items-center gap-1.5 text-[0.72rem] text-muted-foreground">
          <Shuffle className="size-3.5" />
          Cut card reached — shoe reshuffles next round
        </div>
      )}

      <Button className="w-full" size="lg" onClick={onNext}>
        Next round
      </Button>
    </div>
  )
}
