import { useState } from 'react'
import { GraduationCap, X } from 'lucide-react'
import { Toaster } from '@/components/ui/sonner'
import { TabBar, type TabKey } from '@/components/TabBar'
import { PlayScreen } from '@/screens/play'
import { DrillsScreen } from '@/screens/drills'
import { CampaignScreen } from '@/screens/campaign'
import { LearnScreen } from '@/screens/learn'
import { StatsScreen } from '@/screens/stats'
import { TutorialFlow } from '@/screens/tutorial'
import { loadSettings, saveSettings } from '@/lib/settings'
import { Button } from '@/components/ui/button'

function App() {
  const [tab, setTab] = useState<TabKey>('play')
  const [showTutorial, setShowTutorial] = useState(false)
  const [tutorialDone, setTutorialDone] = useState(() => loadSettings().tutorialDone)
  const [suggestionDismissed, setSuggestionDismissed] = useState(false)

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
        <div className={tab === 'play' ? undefined : 'hidden'}>
          <PlayScreen />
        </div>
        <div className={tab === 'drills' ? undefined : 'hidden'}>
          <DrillsScreen />
        </div>
        <div className={tab === 'campaign' ? undefined : 'hidden'}>
          <CampaignScreen active={tab === 'campaign'} />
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

      {showTutorial && (
        <TutorialFlow
          onDone={closeTutorial}
          onStartCampaign={() => {
            closeTutorial()
            setTab('campaign')
          }}
        />
      )}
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

export default App
