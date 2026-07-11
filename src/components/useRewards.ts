import { useSyncExternalStore } from 'react'
import { getSnapshot, subscribeChanges, type RewardsState } from '@/lib/rewards'

/** Live reward-engine state — re-renders on any engine change. Read-only per SPEC B1. */
export function useRewards(): RewardsState {
  return useSyncExternalStore(subscribeChanges, getSnapshot)
}
