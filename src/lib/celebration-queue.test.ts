import { describe, expect, it } from 'vitest'
import { nextCelebration } from './celebration-queue.ts'
import type { Celebration } from './rewards.ts'

// Queue coalescing for the CelebrationLayer (T2+ only — T1s toast immediately
// and never enter the queue).

describe('nextCelebration', () => {
  const c = (tier: 1 | 2 | 3, title = `t${tier}`): Celebration => ({ tier, title, flavor: 0 })

  it('empty queue → null', () => {
    expect(nextCelebration([])).toBeNull()
  })

  it('[T1, T3, T2] → show the T3, drop everything lower', () => {
    const queue = [c(1), c(3), c(2)]
    const next = nextCelebration(queue)
    expect(next?.show.tier).toBe(3)
    expect(next?.rest).toEqual([])
  })

  it('[T2, T2] → show the first, keep the second', () => {
    const a = c(2, 'first')
    const b = c(2, 'second')
    const next = nextCelebration([a, b])
    expect(next?.show).toBe(a)
    expect(next?.rest).toEqual([b])
  })

  it('equal-tier entries survive, strictly lower are dropped, order kept', () => {
    const a = c(2, 'a')
    const b = c(2, 'b')
    const next = nextCelebration([c(1), a, c(1), b])
    expect(next?.show).toBe(a)
    expect(next?.rest).toEqual([b])
  })
})
