import { useState } from 'react'
import { Toaster } from '@/components/ui/sonner'
import { TabBar, type TabKey } from '@/components/TabBar'
import { PlayScreen } from '@/screens/play'
import { DrillsScreen } from '@/screens/drills'
import { LearnScreen } from '@/screens/learn'
import { StatsScreen } from '@/screens/stats'

function App() {
  const [tab, setTab] = useState<TabKey>('play')

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 sm:border-x sm:border-border/50">
      <main className="flex-1 pb-24">
        <div className={tab === 'play' ? undefined : 'hidden'}>
          <PlayScreen />
        </div>
        <div className={tab === 'drills' ? undefined : 'hidden'}>
          <DrillsScreen />
        </div>
        <div className={tab === 'learn' ? undefined : 'hidden'}>
          <LearnScreen />
        </div>
        <div className={tab === 'stats' ? undefined : 'hidden'}>
          <StatsScreen />
        </div>
      </main>

      <TabBar active={tab} onChange={setTab} />
      <Toaster position="top-center" offset={16} />
    </div>
  )
}

export default App
