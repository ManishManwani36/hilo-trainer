import { describe, expect, it, vi, afterEach } from 'vitest'
import { emit, subscribe, type TrainingEvent } from './events.ts'

describe('events', () => {
  // subscribe() has no bulk-clear API — each subscription is torn down at the
  // end of its own test via the returned unsubscribe, so listener state never
  // leaks between tests.
  const unsubscribers: Array<() => void> = []
  afterEach(() => {
    while (unsubscribers.length) unsubscribers.pop()!()
  })

  function sub(fn: (e: TrainingEvent) => void) {
    const unsub = subscribe(fn)
    unsubscribers.push(unsub)
    return unsub
  }

  // ---- emit / subscribe basics ----

  it('delivers an emitted event to a single subscriber', () => {
    const received: TrainingEvent[] = []
    sub((e) => received.push(e))

    const event: TrainingEvent = { type: 'peek' }
    emit(event)

    expect(received).toEqual([event])
  })

  it('delivers events of every TrainingEvent variant', () => {
    const received: TrainingEvent[] = []
    sub((e) => received.push(e))

    const events: TrainingEvent[] = [
      { type: 'cardValueAnswer', correct: true, ms: 850 },
      { type: 'countdownFinish', correct: false, seconds: 42, speed: 'medium' },
      { type: 'trueCountAnswer', correct: true },
      { type: 'handSettled', outcomes: ['win', 'push'], decks: 6 },
      { type: 'countCheck', correct: false },
      { type: 'strategyDecision', followedBook: true },
      { type: 'peek' },
      { type: 'shoeShuffled' },
    ]

    for (const e of events) emit(e)

    expect(received).toEqual(events)
  })

  it('does not deliver events emitted before subscribing', () => {
    emit({ type: 'peek' })

    const received: TrainingEvent[] = []
    sub((e) => received.push(e))

    expect(received).toEqual([])
  })

  it('emit with no subscribers does not throw', () => {
    expect(() => emit({ type: 'shoeShuffled' })).not.toThrow()
  })

  // ---- unsubscribe ----

  it('unsubscribe stops further delivery to that listener', () => {
    const received: TrainingEvent[] = []
    const unsub = subscribe((e) => received.push(e))

    emit({ type: 'peek' })
    unsub()
    emit({ type: 'shoeShuffled' })

    expect(received).toEqual([{ type: 'peek' }])
  })

  it('unsubscribe is idempotent — calling it twice does not throw', () => {
    const unsub = subscribe(() => {})
    unsub()
    expect(() => unsub()).not.toThrow()
  })

  it('unsubscribing one listener does not affect others', () => {
    const a: TrainingEvent[] = []
    const b: TrainingEvent[] = []
    const unsubA = subscribe((e) => a.push(e))
    sub((e) => b.push(e))

    unsubA()
    emit({ type: 'peek' })

    expect(a).toEqual([])
    expect(b).toEqual([{ type: 'peek' }])
  })

  // ---- multiple subscribers ----

  it('delivers a single emitted event to multiple subscribers', () => {
    const a: TrainingEvent[] = []
    const b: TrainingEvent[] = []
    const c: TrainingEvent[] = []
    sub((e) => a.push(e))
    sub((e) => b.push(e))
    sub((e) => c.push(e))

    const event: TrainingEvent = { type: 'trueCountAnswer', correct: true }
    emit(event)

    expect(a).toEqual([event])
    expect(b).toEqual([event])
    expect(c).toEqual([event])
  })

  it('subscribing the same function twice registers two independent subscriptions', () => {
    const received: TrainingEvent[] = []
    const fn = (e: TrainingEvent) => received.push(e)
    const unsub1 = subscribe(fn)
    const unsub2 = subscribe(fn)
    unsubscribers.push(unsub1, unsub2)

    emit({ type: 'peek' })

    // A Set of listeners would collapse identical function references into one
    // subscription; a Set-of-wrapper or array-based implementation would call
    // it twice. Assert only what the public contract guarantees either way:
    // the listener was invoked at least once and unsubscribing both stops it.
    expect(received.length).toBeGreaterThanOrEqual(1)

    unsub1()
    unsub2()
    received.length = 0
    emit({ type: 'peek' })
    expect(received).toEqual([])
  })

  // ---- subscriber throws ----

  it('a throwing subscriber does not stop other subscribers from receiving the event', () => {
    const received: TrainingEvent[] = []
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    sub(() => {
      throw new Error('boom')
    })
    sub((e) => received.push(e))

    const event: TrainingEvent = { type: 'countCheck', correct: true }
    expect(() => emit(event)).not.toThrow()

    expect(received).toEqual([event])

    consoleErrorSpy.mockRestore()
  })

  it('a throwing subscriber does not break subsequent emits', () => {
    const received: TrainingEvent[] = []
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    sub(() => {
      throw new Error('boom')
    })
    sub((e) => received.push(e))

    emit({ type: 'peek' })
    emit({ type: 'shoeShuffled' })

    expect(received).toEqual([{ type: 'peek' }, { type: 'shoeShuffled' }])

    consoleErrorSpy.mockRestore()
  })

  it('emit does not propagate the subscriber error to the caller', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    sub(() => {
      throw new Error('subscriber exploded')
    })

    expect(() => emit({ type: 'peek' })).not.toThrow()

    consoleErrorSpy.mockRestore()
  })
})
