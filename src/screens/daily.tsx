import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Dialog as DialogPrimitive, VisuallyHidden } from 'radix-ui'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { subscribe } from '@/lib/events'
import { createDailyTracker, type DailyProgress, type DailySegment } from '@/lib/daily'
import { buildRecap, type Recap, type RecapRow } from '@/lib/recap'
import { completeDaily, getSnapshot } from '@/lib/rewards'
import { PlayScreen } from '@/screens/play'
import { DrillCardValues } from '@/screens/drills-card-values'
import { DrillTrueCount } from '@/screens/drills-true-count'

// Same midnight-felt wash the tutorial overlay paints (see tutorial.tsx) — the
// overlay covers the body, so it carries its own vignette.
const feltBackground: CSSProperties = {
  background:
    'radial-gradient(125% 85% at 50% -12%, hsl(158 24% 10% / 0.85), transparent 58%),' +
    'radial-gradient(120% 90% at 50% 118%, hsl(160 34% 7% / 0.65), transparent 55%),' +
    'var(--background)',
}

const SEGMENT_LABEL: Record<DailySegment, string> = {
  warmup: 'Warm-up',
  gauntlet: 'True count',
  table: 'Table time',
}

/**
 * The 3-minute daily session (SPEC Addendum B5): warm-up → TC gauntlet →
 * table time, reusing the SAME drill/play components the campaign mounts.
 * Full-screen overlay like TutorialFlow; App owns mounting. Quit is
 * confirm-free — no tick, no completion XP (correct answers already paid).
 */
export function DailyScreen({ onExit }: { onExit(): void }) {
  const [tracker] = useState(createDailyTracker)
  // Freeze count at mount — a freeze banked by any tick during/at the end of
  // this session shows up as "freeze earned!" on the recap.
  const [freezesAtStart] = useState(() => getSnapshot().streak.freezes)
  const [progress, setProgress] = useState<DailyProgress>(() => tracker.progress())
  const [interstitial, setInterstitial] = useState<DailySegment | null>(null)
  const [recap, setRecap] = useState<Recap | null>(null)

  const doneRef = useRef(false)
  const warmupMsRef = useRef<number[]>([])
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const unsubscribe = subscribe((e) => {
      if (doneRef.current) return
      const before = tracker.progress().segment
      tracker.onEvent(e)
      // Response times for the recap's speed row — warm-up flashes only.
      if (e.type === 'cardValueAnswer' && before === 'warmup') warmupMsRef.current.push(e.ms)
      setProgress(tracker.progress())
      if (tracker.finished()) {
        doneRef.current = true
        completeDaily()
        setRecap(buildRecap(getSnapshot(), warmupMsRef.current, freezesAtStart))
        return
      }
      const after = tracker.progress().segment
      if (after !== before) {
        setInterstitial(after)
        timerRef.current = setTimeout(() => setInterstitial(null), 1000)
      }
    })
    return () => {
      unsubscribe()
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [tracker, freezesAtStart])

  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(open) => {
        if (!open) onExit()
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          className="fixed inset-0 z-50 flex flex-col pt-[var(--safe-area-top)] outline-none"
          style={feltBackground}
        >
          <VisuallyHidden.Root asChild>
            <DialogPrimitive.Title>Daily session</DialogPrimitive.Title>
          </VisuallyHidden.Root>
          <VisuallyHidden.Root asChild>
            <DialogPrimitive.Description>
              Three quick segments: card values, true count, then table time.
            </DialogPrimitive.Description>
          </VisuallyHidden.Root>

          <div className="mx-auto flex w-full max-w-md flex-1 flex-col overflow-hidden px-4">
            {recap ? (
              <main className="flex-1 overflow-y-auto py-3 pb-[max(1rem,var(--safe-area-bottom))]">
                <RecapCard recap={recap} onDone={onExit} />
              </main>
            ) : (
              <>
                {/* slim segment HUD — mirrors the campaign run's goal HUD */}
                <header className="shrink-0 pt-5 pb-3">
                  <div className="rounded-2xl bg-secondary/40 px-4 py-3 ring-1 ring-border/60">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[0.62rem] font-semibold tracking-[0.14em] text-gold/90 uppercase">
                        Daily · {SEGMENT_LABEL[progress.segment]}
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          role="status"
                          aria-live="polite"
                          className="stat-num text-sm font-semibold text-gold"
                        >
                          {progress.done}/{progress.target}
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="-mr-1 text-muted-foreground"
                          onClick={onExit}
                        >
                          Quit
                        </Button>
                      </div>
                    </div>
                  </div>
                </header>

                <main className="flex-1 overflow-y-auto py-3 pb-[max(1rem,var(--safe-area-bottom))]">
                  {interstitial ? (
                    <SegmentInterstitial next={interstitial} />
                  ) : (
                    <SegmentMount
                      key={progress.segment}
                      segment={progress.segment}
                      onQuit={onExit}
                    />
                  )}
                </main>
              </>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

/** Mount the current segment's mode — same components, same wrappers as campaign-run. */
function SegmentMount({ segment, onQuit }: { segment: DailySegment; onQuit(): void }) {
  switch (segment) {
    case 'warmup':
      return (
        <Card>
          <CardContent className="py-2">
            <DrillCardValues inCampaign />
          </CardContent>
        </Card>
      )
    case 'gauntlet':
      return (
        <Card>
          <CardContent className="py-2">
            <DrillTrueCount />
          </CardContent>
        </Card>
      )
    case 'table':
      return <PlayScreen campaign={{ decks: 6, onExit: onQuit }} />
  }
}

/** 1-second breather between segments. */
function SegmentInterstitial({ next }: { next: DailySegment }) {
  return (
    <div className="animate-rise-in flex flex-col items-center py-16 text-center">
      <div role="status" aria-live="polite" className="contents">
        <div className="flex size-12 items-center justify-center rounded-full bg-gold/12 ring-1 ring-gold/30">
          <Check className="size-6 text-gold" strokeWidth={2.4} />
        </div>
        <h2 className="mt-4 font-heading text-xl font-semibold text-gold">Segment cleared</h2>
        <p className="mt-1 text-sm text-muted-foreground">Next: {SEGMENT_LABEL[next]}</p>
      </div>
    </div>
  )
}

// ---- Skill-delta recap (SPEC Addendum B6) -----------------------------------
// Math lives in src/lib/recap.ts (unit-tested per SPEC B10); this file renders it.

function StatRow({ label, value, delta }: RecapRow) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[0.83rem] text-muted-foreground">{label}</span>
      <span className="stat-num text-sm font-semibold text-foreground/90">
        {value}
        {delta && (
          <span className={cn('ml-1.5 text-xs', delta.good ? 'text-gold' : 'text-suit-red')}>
            {delta.text}
          </span>
        )}
      </span>
    </div>
  )
}

function RecapCard({ recap, onDone }: { recap: Recap; onDone(): void }) {
  return (
    <div className="animate-rise-in flex flex-col items-center px-2 py-10 text-center">
      <div role="status" aria-live="assertive" className="contents">
        <div className="flex size-16 items-center justify-center rounded-full bg-gold/12 ring-1 ring-gold/30">
          <Check className="size-8 text-gold" strokeWidth={2.4} />
        </div>
        <h2 className="mt-5 font-heading text-2xl font-semibold text-gold">Daily complete</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">
          🔥 {recap.streakCurrent}
          {recap.freezeEarned && ' — freeze earned!'}
        </p>
      </div>

      <Card size="sm" className="mt-6 w-full text-left">
        <CardContent className="flex flex-col gap-2.5">
          <StatRow label="XP earned today" value={`+${recap.xpToday}`} delta={null} />
          {recap.rows.map((row) => (
            <StatRow key={row.label} {...row} />
          ))}
          {recap.avgMs !== null && (
            <StatRow
              label="Card-value speed"
              value={`${(recap.avgMs / 1000).toFixed(1)}s avg`}
              delta={recap.speedDelta}
            />
          )}
          {recap.bestMoment && (
            <p className="border-t border-border/60 pt-2.5 text-[0.8rem] text-muted-foreground italic">
              Best moment — {recap.bestMoment}
            </p>
          )}
        </CardContent>
      </Card>

      <Button size="lg" className="mt-6 w-full" onClick={onDone}>
        Done
      </Button>
    </div>
  )
}
