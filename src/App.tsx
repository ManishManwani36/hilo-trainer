import { useEffect, useState } from 'react'
import { Check, GraduationCap, X } from 'lucide-react'
import { Toaster } from '@/components/ui/sonner'
import { TabBar, type TabKey } from '@/components/TabBar'
import { PlayScreen } from '@/screens/play'
import { DrillsScreen } from '@/screens/drills'
import { CampaignScreen } from '@/screens/campaign'
import { LearnScreen } from '@/screens/learn'
import { StatsScreen } from '@/screens/stats'
import { TutorialFlow } from '@/screens/tutorial'
import { DailyScreen } from '@/screens/daily'
import { CelebrationLayer } from '@/components/CelebrationLayer'
import { StreakChip } from '@/components/StreakChip'
import { useRewards } from '@/components/useRewards'
import { startRewards, localDateStr } from '@/lib/rewards'
import { loadSettings, saveSettings } from '@/lib/settings'
import { Button } from '@/components/ui/button'

function App() {
  const [tab, setTab] = useState<TabKey>('play')
  const [showTutorial, setShowTutorial] = useState(false)
  const [showDaily, setShowDaily] = useState(false)
  const [campaignRunning, setCampaignRunning] = useState(false)
  const [tutorialDone, setTutorialDone] = useState(() => loadSettings().tutorialDone)
  const [suggestionDismissed, setSuggestionDismissed] = useState(false)

  // Boot the reward engine once; teardown returned ⇒ StrictMode-safe.
  useEffect(() => startRewards(), [])

  function openTutorial() {
    setShowTutorial(true)
  }

  function closeTutorial() {
    saveSettings({ tutorialDone: true })
    setTutorialDone(true)
    setShowTutorial(false)
  }

  const showSuggestion = tab === 'play' && !tutorialDone && !suggestionDismissed

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-[var(--safe-area-top)] sm:border-x sm:border-border/50">
      <main className="flex-1 pb-24">
        {showSuggestion && (
          <TutorialSuggestionCard
            onStart={openTutorial}
            onDismiss={() => setSuggestionDismissed(true)}
          />
        )}
        {tab === 'play' && <DailyHeroCard onStart={() => setShowDaily(true)} />}
        <div className={tab === 'play' ? undefined : 'hidden'}>
          <PlayScreen />
        </div>
        <div className={tab === 'drills' ? undefined : 'hidden'}>
          <DrillsScreen />
        </div>
        <div className={tab === 'campaign' ? undefined : 'hidden'}>
          <CampaignScreen active={tab === 'campaign'} onRunActive={setCampaignRunning} />
        </div>
        <div className={tab === 'learn' ? undefined : 'hidden'}>
          <LearnScreen onRestartTutorial={openTutorial} />
        </div>
        <div className={tab === 'stats' ? undefined : 'hidden'}>
          <StatsScreen active={tab === 'stats'} />
        </div>
      </main>

      <TabBar active={tab} onChange={setTab} />
      <Toaster
        position="top-center"
        offset={{ top: 'calc(var(--safe-area-top) + 16px)' }}
        mobileOffset={{ top: 'calc(var(--safe-area-top) + 16px)' }}
      />
      <CelebrationLayer />
      {/* A campaign run only hides the chip while the Campaign tab is on screen —
          the run state survives tab switches, but off-tab no overlay is up (B5). */}
      <StreakChip
        hidden={showTutorial || showDaily || (campaignRunning && tab === 'campaign')}
        onOpen={() => setShowDaily(true)}
      />

      {showTutorial && (
        <TutorialFlow
          onDone={closeTutorial}
          onStartCampaign={() => {
            closeTutorial()
            setTab('campaign')
          }}
        />
      )}
      {showDaily && <DailyScreen onExit={() => setShowDaily(false)} />}
    </div>
  )
}

/** Session-dismissable nudge shown above Play until the tutorial is done (SPEC A4). */
function TutorialSuggestionCard({
  onStart,
  onDismiss,
}: {
  onStart: () => void
  onDismiss: () => void
}) {
  return (
    <div className="animate-rise-in mt-4 flex items-center gap-3 rounded-xl bg-gold/10 px-4 py-3 ring-1 ring-gold/25">
      <GraduationCap className="size-5 shrink-0 text-gold" strokeWidth={2.2} />
      <div className="min-w-0 flex-1">
        <p className="text-[0.85rem] font-medium text-foreground">New here?</p>
        <p className="text-[0.78rem] text-muted-foreground">3-minute tutorial</p>
      </div>
      <Button size="lg" onClick={onStart}>
        Start
      </Button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        className="-mr-1 flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
      >
        <X className="size-4" />
      </button>
    </div>
  )
}

/**
 * Daily-session entry on Play (SPEC B5): hero card while today is unticked,
 * collapsing to a slim ✓ row once the day is ticked (nothing at streak 0 + ticked).
 */
function DailyHeroCard({ onStart }: { onStart: () => void }) {
  const { streak } = useRewards()
  const ticked = streak.lastTick === localDateStr()

  if (ticked) {
    if (streak.current === 0) return null
    return (
      <div className="animate-rise-in mt-4 flex items-center gap-2.5 rounded-xl bg-secondary/25 px-4 py-2.5 ring-1 ring-border/50">
        <Check className="size-4 shrink-0 text-gold" strokeWidth={2.4} />
        <p className="flex-1 truncate text-[0.8rem] text-muted-foreground">Daily done</p>
        <span className="shrink-0 text-[0.8rem] text-muted-foreground">
          🔥 {streak.current}
        </span>
      </div>
    )
  }

  return (
    <div className="animate-rise-in mt-4 flex items-center gap-3 rounded-xl bg-gold/10 px-4 py-3 ring-1 ring-gold/25">
      <div className="min-w-0 flex-1">
        <p className="text-[0.85rem] font-medium text-foreground">
          Daily · 3 min{streak.current > 0 ? ` · 🔥 ${streak.current}` : ''}
        </p>
        <p className="text-[0.78rem] text-muted-foreground">Warm-up, gauntlet, table time</p>
      </div>
      <Button size="lg" onClick={onStart}>
        Start
      </Button>
    </div>
  )
}

export default App
