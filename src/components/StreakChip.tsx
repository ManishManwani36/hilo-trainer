import { cn } from '@/lib/utils'
import { localDateStr } from '@/lib/rewards'
import { useRewards } from './useRewards'

/**
 * Floating streak entry point (SPEC B5) — flame + current streak, top-right
 * inside the iOS safe area. Pulses gently until today is ticked, then goes
 * static with a subtle check. App owns mounting and hides it (`hidden`) while
 * any full-screen overlay (tutorial / daily / campaign-run) is up. Tap opens
 * the Daily session.
 */
export function StreakChip({ onOpen, hidden }: { onOpen(): void; hidden?: boolean }) {
  const { streak } = useRewards()
  if (hidden) return null

  const ticked = streak.lastTick === localDateStr()

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Streak ${streak.current} ${streak.current === 1 ? 'day' : 'days'}${ticked ? ', done today' : ''}. Open daily session`}
      className={cn(
        'fixed top-[calc(var(--safe-area-top)+12px)] right-3 z-40 flex items-center gap-1 rounded-full bg-card/90 px-2.5 py-1 text-sm font-semibold text-foreground shadow-md ring-1 ring-border/70 backdrop-blur-md',
        !ticked && 'animate-pulse',
      )}
    >
      <span aria-hidden>🔥</span>
      <span className="stat-num">{streak.current}</span>
      {ticked && (
        <span aria-hidden className="text-[0.7rem] leading-none text-gold">
          ✓
        </span>
      )}
      {streak.freezes > 0 && (
        <span
          aria-hidden
          className="absolute -bottom-1.5 -left-1.5 rounded-full bg-secondary px-1 text-[0.6rem] leading-4 font-medium text-secondary-foreground ring-1 ring-border/70"
        >
          ❄️{streak.freezes}
        </span>
      )}
    </button>
  )
}
