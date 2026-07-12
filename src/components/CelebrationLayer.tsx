import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { Sparkles } from 'lucide-react'
import { subscribeCelebrations, type Celebration } from '@/lib/rewards'
import { nextCelebration } from '@/lib/celebration-queue'

// Rate limit per SPEC B4: at most one T2+ celebration per 4 s. Only T2+ enters
// the queue (coalesced by nextCelebration — highest tier wins); T1s toast
// immediately, unpaced, so they land next to the answers that earned them.
const PACE_MS = 4000
const T2_DISMISS_MS = 2500
const T3_DISMISS_MS = 4000

// Flavor variance (SPEC B4): `flavor` (0–3) picks copy + confetti palette only —
// never the tier or the implied achievement (B1.2).
interface Flavor {
  line: string
  palette: string[]
}

const GOLD = 'var(--gold)'
const GOLD_SOFT = 'var(--gold-soft)'
const CREAM = 'var(--foreground)'
const RED = 'var(--suit-red)'
const EMERALD = 'var(--emerald)'

const T2_FLAVORS: Flavor[] = [
  { line: 'Sharp.', palette: [GOLD, GOLD_SOFT, CREAM] },
  { line: 'Counted like a machine', palette: [GOLD, EMERALD, CREAM] },
  { line: 'Clean hands, clean count', palette: [GOLD, RED, CREAM] },
  { line: 'The dealer never saw it', palette: [GOLD_SOFT, EMERALD, RED] },
]

const T3_FLAVORS: Flavor[] = [
  { line: 'Vegas would hate you', palette: [GOLD, GOLD_SOFT, CREAM, RED] },
  { line: 'The pit boss noticed', palette: [GOLD, RED, GOLD_SOFT, CREAM] },
  { line: 'The eye in the sky blinked twice', palette: [GOLD, EMERALD, CREAM, GOLD_SOFT] },
  { line: 'Stone-cold. Take a bow', palette: [GOLD, GOLD_SOFT, EMERALD, RED] },
]

function flavorFor(c: Celebration): Flavor {
  const pool = c.tier === 3 ? T3_FLAVORS : T2_FLAVORS
  return pool[Math.abs(c.flavor) % pool.length] ?? pool[0]!
}

/**
 * Portal overlay for reward celebrations (SPEC B4). Mounted once by App.
 * Subscribes to the reward engine; T1 delegates straight to the themed sonner
 * toast (no queue — B4's rate limit covers T2+ only), while T2/T3 queue and
 * drain at most one per 4 s via the coalescing `nextCelebration`. T2 is a
 * centered card with a confetti burst; T3 is full-screen confetti rain with a
 * gold-ring card, dismissed on card tap or after 4 s. Both overlays are
 * pointer-events-none outside the card, so a celebration can never swallow
 * input meant for an active drill or run (B1.1 — rewards observe, never
 * influence). Pure CSS/DOM particles — no library, no audio.
 */
export function CelebrationLayer() {
  const [shown, setShown] = useState<{ c: Celebration; seq: number } | null>(null)
  const queueRef = useRef<Celebration[]>([])
  const pacerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dismissRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastShowAtRef = useRef(0)
  const seqRef = useRef(0)

  useEffect(() => {
    function show(c: Celebration) {
      seqRef.current += 1
      setShown({ c, seq: seqRef.current })
      if (dismissRef.current) clearTimeout(dismissRef.current)
      dismissRef.current = setTimeout(
        () => setShown(null),
        c.tier === 3 ? T3_DISMISS_MS : T2_DISMISS_MS,
      )
    }

    // Single-timeout pacer: the first celebration after a quiet spell shows
    // immediately, everything after is spaced PACE_MS apart.
    function scheduleDrain() {
      if (pacerRef.current !== null) return
      const wait = Math.max(0, lastShowAtRef.current + PACE_MS - Date.now())
      pacerRef.current = setTimeout(() => {
        pacerRef.current = null
        const next = nextCelebration(queueRef.current)
        if (!next) return
        queueRef.current = next.rest
        lastShowAtRef.current = Date.now()
        show(next.show)
        if (queueRef.current.length > 0) scheduleDrain()
      }, wait)
    }

    const unsubscribe = subscribeCelebrations((c) => {
      if (c.tier === 1) {
        // T1 nice: toast immediately, no overlay, no pacer slot (sonner is
        // already themed). Queuing it would delay or drop it behind a T2+.
        toast(c.title, c.detail ? { description: c.detail } : undefined)
        return
      }
      queueRef.current = [...queueRef.current, c]
      scheduleDrain()
    })

    return () => {
      unsubscribe()
      if (pacerRef.current) clearTimeout(pacerRef.current)
      if (dismissRef.current) clearTimeout(dismissRef.current)
      pacerRef.current = null
      dismissRef.current = null
      queueRef.current = []
    }
  }, [])

  function dismiss() {
    if (dismissRef.current) clearTimeout(dismissRef.current)
    dismissRef.current = null
    setShown(null)
  }

  if (!shown) return null
  // Keyed by show sequence so back-to-back celebrations remount and re-roll confetti.
  return createPortal(
    shown.c.tier === 3 ? (
      <JackpotOverlay key={shown.seq} c={shown.c} onDismiss={dismiss} />
    ) : (
      <BurstOverlay key={shown.seq} c={shown.c} />
    ),
    document.body,
  )
}

// ---- Tier renderings ----------------------------------------------------------

/** T2 big: centered rise-in card + ~24-piece confetti burst, auto-dismisses. */
function BurstOverlay({ c }: { c: Celebration }) {
  const flavor = flavorFor(c)
  const pieces = useMemo(() => burstPieces(flavor.palette), [flavor.palette])
  return (
    <div className="pointer-events-none fixed inset-0 z-[60] overflow-hidden">
      {pieces.map((p, i) => (
        <ConfettiPiece key={i} p={p} />
      ))}
      <div className="flex h-full items-center justify-center px-6">
        <div
          role="status"
          aria-live="polite"
          className="celebration-card animate-rise-in ring-1 ring-border/60"
        >
          <p className="text-[0.62rem] font-semibold tracking-[0.14em] text-gold/90 uppercase">
            {flavor.line}
          </p>
          <h2 className="mt-1.5 font-heading text-xl font-semibold text-foreground">{c.title}</h2>
          {c.detail && <p className="mt-1 text-sm text-muted-foreground">{c.detail}</p>}
        </div>
      </div>
    </div>
  )
}

/** T3 jackpot: full-screen ~80-piece confetti rain + gold-ring card
 *  (mirrors the campaign passed-card styling); tap the card or wait 4 s to
 *  dismiss. The container is pointer-events-none — only the card itself
 *  catches taps, so a mid-run jackpot cannot block answering (B1.1: a
 *  celebration must be incapable of touching measured performance). */
function JackpotOverlay({ c, onDismiss }: { c: Celebration; onDismiss: () => void }) {
  const flavor = flavorFor(c)
  const pieces = useMemo(() => rainPieces(flavor.palette), [flavor.palette])
  return (
    <div className="pointer-events-none fixed inset-0 z-[60] overflow-hidden">
      <div className="absolute inset-0 bg-background/60" />
      {pieces.map((p, i) => (
        <ConfettiPiece key={i} p={p} />
      ))}
      <div className="flex h-full items-center justify-center px-6">
        <button
          type="button"
          aria-label="Dismiss celebration"
          onClick={onDismiss}
          className="celebration-card animate-rise-in pointer-events-auto cursor-default ring-1 ring-gold/40"
        >
          <span role="status" aria-live="assertive" className="contents">
            <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-gold/12 ring-1 ring-gold/30">
              <Sparkles className="size-8 text-gold" strokeWidth={2.2} />
            </span>
            <span className="mt-4 block text-[0.62rem] font-semibold tracking-[0.14em] text-gold/90 uppercase">
              {flavor.line}
            </span>
            <span className="font-heading mt-1.5 block text-2xl font-semibold text-gold">
              {c.title}
            </span>
            {c.detail && (
              <span className="mt-1.5 block text-sm text-muted-foreground">{c.detail}</span>
            )}
          </span>
        </button>
      </div>
    </div>
  )
}

// ---- Confetti (pure CSS/DOM — randomness is visual flavor only, B1.2) ----------

interface Piece {
  left: string
  top: string
  dx: string
  dy: string
  rot: string
  dur: string
  delay: string
  color: string
  w: number
  h: number
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min)
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!
}

/** T2: ~24 pieces bursting outward-then-down from just above screen center. */
function burstPieces(palette: string[]): Piece[] {
  return Array.from({ length: 24 }, () => {
    const angle = rand(0, Math.PI * 2)
    const dist = rand(80, 240)
    return {
      left: '50%',
      top: '42%',
      dx: `${Math.round(Math.cos(angle) * dist)}px`,
      dy: `${Math.round(Math.sin(angle) * dist * 0.6 + 260)}px`,
      rot: `${Math.round(rand(-720, 720))}deg`,
      dur: `${rand(1.4, 2.2).toFixed(2)}s`,
      delay: `${rand(0, 0.15).toFixed(2)}s`,
      color: pick(palette),
      w: Math.round(rand(6, 10)),
      h: Math.round(rand(8, 14)),
    }
  })
}

/** T3: ~80 pieces raining across the full viewport. */
function rainPieces(palette: string[]): Piece[] {
  return Array.from({ length: 80 }, () => ({
    left: `${rand(0, 100).toFixed(1)}%`,
    top: '-24px',
    dx: `${Math.round(rand(-70, 70))}px`,
    dy: '110vh',
    rot: `${Math.round(rand(360, 1080))}deg`,
    dur: `${rand(2.2, 3.6).toFixed(2)}s`,
    delay: `${rand(0, 1.2).toFixed(2)}s`,
    color: pick(palette),
    w: Math.round(rand(6, 10)),
    h: Math.round(rand(8, 14)),
  }))
}

function ConfettiPiece({ p }: { p: Piece }) {
  return (
    <span
      aria-hidden
      className="confetti-piece"
      style={
        {
          left: p.left,
          top: p.top,
          width: p.w,
          height: p.h,
          backgroundColor: p.color,
          '--dx': p.dx,
          '--dy': p.dy,
          '--rot': p.rot,
          '--dur': p.dur,
          '--delay': p.delay,
        } as CSSProperties
      }
    />
  )
}
