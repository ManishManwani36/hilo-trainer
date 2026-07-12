import type { Celebration } from './rewards.ts'

/**
 * Coalescing policy for the CelebrationLayer queue (display-layer, not engine):
 * show the first entry of the highest pending tier, keep equal-tier peers
 * queued, drop everything strictly lower. T1s never enter this queue — the
 * layer toasts them immediately (SPEC B4 rate-limits T2+ only); the 4-second
 * pacing also lives in the layer.
 */
export function nextCelebration(
  queue: Celebration[],
): { show: Celebration; rest: Celebration[] } | null {
  if (queue.length === 0) return null
  const show = queue.reduce((top, c) => (c.tier > top.tier ? c : top))
  const rest = queue.filter((c) => c !== show && c.tier === show.tier)
  return { show, rest }
}
