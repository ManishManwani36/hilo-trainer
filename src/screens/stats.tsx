import { useEffect, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { ScreenHeader } from '@/components/ScreenHeader'
import { StatTile } from '@/components/StatTile'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { loadStats, resetStats, pct, avgMs, type Stats } from '@/lib/stats'

function fmtResponse(ms: number): string {
  if (ms === 0) return '—'
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms} ms`
}

function fmtTime(ms: number | null): string {
  if (ms == null) return '—'
  const s = ms / 1000
  if (s < 60) return `${s.toFixed(1)}s`
  const m = Math.floor(s / 60)
  return `${m}:${(s % 60).toFixed(1).padStart(4, '0')}`
}

function fmtDelta(n: number): string {
  const sign = n > 0 ? '+' : n < 0 ? '−' : ''
  return `${sign}${Math.abs(n).toLocaleString('en-US')}`
}

function SectionTitle({ children }: { children: string }) {
  return (
    <h2 className="mt-6 mb-2.5 text-[0.72rem] font-semibold tracking-[0.15em] text-gold/90 uppercase">
      {children}
    </h2>
  )
}

/**
 * `active` = is Stats the visible tab. App keeps every tab mounted (see App.tsx), and
 * the other screens write to localStorage as the user trains, so a boot-time snapshot
 * would go stale the moment a drill or hand is played on another tab. Re-read whenever
 * Stats becomes active (mirrors how CampaignScreen already takes `active`).
 */
export function StatsScreen({ active }: { active: boolean }) {
  const [stats, setStats] = useState<Stats>(() => loadStats())
  const [confirmOpen, setConfirmOpen] = useState(false)

  useEffect(() => {
    if (active) setStats(loadStats())
  }, [active])

  const cv = stats.cardValues
  const cd = stats.countdown
  const tc = stats.trueCount
  const pl = stats.play
  const delta = pl.bankrollDelta

  const handleReset = () => {
    setStats(resetStats())
    setConfirmOpen(false)
  }

  return (
    <div className="animate-rise-in pb-2">
      <ScreenHeader title="Stats" subtitle="Your training record, on this device." />

      <SectionTitle>Card Values</SectionTitle>
      <Card size="sm">
        <CardContent className="grid grid-cols-2 gap-2">
          <StatTile label="Attempts" value={cv.attempts.toLocaleString('en-US')} />
          <StatTile label="Accuracy" value={`${pct(cv.correct, cv.attempts)}%`} tone="gold" />
          <StatTile label="Best streak" value={String(cv.bestStreak)} />
          <StatTile label="Avg response" value={fmtResponse(avgMs(cv.totalResponseMs, cv.attempts))} />
        </CardContent>
      </Card>

      <SectionTitle>Deck Countdown</SectionTitle>
      <Card size="sm">
        <CardContent className="grid grid-cols-3 gap-2">
          <StatTile label="Runs" value={String(cd.runs)} />
          <StatTile label="Accuracy" value={`${pct(cd.correct, cd.runs)}%`} tone="gold" />
          <StatTile label="Best time" value={fmtTime(cd.bestTimeMs)} />
        </CardContent>
      </Card>

      <SectionTitle>True Count</SectionTitle>
      <Card size="sm">
        <CardContent className="grid grid-cols-3 gap-2">
          <StatTile label="Attempts" value={tc.attempts.toLocaleString('en-US')} />
          <StatTile label="Accuracy" value={`${pct(tc.correct, tc.attempts)}%`} tone="gold" />
          <StatTile label="Best streak" value={String(tc.bestStreak)} />
        </CardContent>
      </Card>

      <SectionTitle>Play</SectionTitle>
      <Card size="sm">
        <CardContent className="grid grid-cols-2 gap-2">
          <StatTile label="Hands" value={pl.hands.toLocaleString('en-US')} />
          <StatTile
            label="Bankroll Δ"
            value={fmtDelta(delta)}
            tone={delta > 0 ? 'gold' : delta < 0 ? 'red' : 'default'}
          />
          <StatTile
            label="Count checks"
            value={`${pct(pl.countChecksCorrect, pl.countChecks)}%`}
            hint={
              <>
                <span className="stat-num">
                  {pl.countChecksCorrect}/{pl.countChecks}
                </span>{' '}
                correct
              </>
            }
          />
          <StatTile
            label="Strategy"
            value={`${pct(pl.strategyCorrect, pl.strategyDecisions)}%`}
            hint={
              <>
                <span className="stat-num">
                  {pl.strategyCorrect}/{pl.strategyDecisions}
                </span>{' '}
                by the book
              </>
            }
          />
          <StatTile label="Peeks" value={String(pl.peeks)} hint="the goal is zero" />
        </CardContent>
      </Card>

      <div className="mt-8">
        <Button
          variant="destructive"
          className="w-full"
          onClick={() => setConfirmOpen(true)}
        >
          <RotateCcw className="size-4" />
          Reset all stats
        </Button>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset all stats?</DialogTitle>
            <DialogDescription>
              This wipes every counter across all four sections. It can't be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button variant="destructive" onClick={handleReset}>
              Reset everything
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
