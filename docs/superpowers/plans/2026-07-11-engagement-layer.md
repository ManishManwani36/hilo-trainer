# Engagement Layer (SPEC Addendum B) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> House execution mode: parallel builder agents with disjoint file ownership → integrator → audit/verify fan-out. Task boundaries below ARE the ownership boundaries.

**Goal:** Ship SPEC.md Addendum B — daily session + streak with earned freezes, XP/rank ladder, difficulty-priced celebrations, campaign star ratings + replay, skill-delta recap.

**Architecture:** One new pure-lib reward engine (`src/lib/rewards.ts`) subscribes to the existing `events.ts` pub/sub — the same sensory pattern campaign evaluators use. It alone owns XP/streak/tier/recap state under `truecount:rewards:v1`. UI (StreakChip, CelebrationLayer, DailyScreen, results card, stats rank block) reads the engine via `useSyncExternalStore`; nothing in the reward path can influence gameplay.

**Tech Stack:** React 19 + TypeScript + Vite; vitest; localStorage; radix Dialog portal pattern (as tutorial.tsx); CSS keyframes only — no new dependencies, no audio.

## Global Constraints

- SPEC.md Addendum B (commit 8389b67+) is the contract; **B1 honest-mechanics invariants are non-negotiable** — reward code observes, never influences gameplay.
- No new npm dependencies. Confetti = CSS/DOM particles.
- Persistence per SPEC A6: try/catch every read/write, JSON.parse guarded, schema-shape check, versioned key `truecount:rewards:v1`, unknown fields ignored, defaults fill missing, silent no-op writes.
- iOS safe areas via `var(--safe-area-top)` / `var(--safe-area-bottom)` (already in `:root`), never raw `env()`.
- Tests: vitest (`npm test`), style per `src/lib/campaign.test.ts` — `installStorage(createMockStorage())` in `beforeEach`, synthetic `TrainingEvent` builders.
- Verify before claiming done: `npm run typecheck && npm test && npm run build`.
- XP table, rank thresholds, star table, tier triggers: copy from SPEC B3/B4/B7 verbatim — do not re-derive.

---

### Task 1: countCheck payload extension

**Files:**
- Modify: `src/lib/events.ts:13` (countCheck member of the union)
- Modify: `src/screens/play.tsx` (~line 150–171, the count-check flow)

**Interfaces:**
- Produces: `{ type: 'countCheck'; correct: boolean; decks?: DeckCount; decksRemaining?: number; trueCount?: number }` — every other task builds against this.

- [ ] **Step 1: Extend the union** in `src/lib/events.ts`:

```ts
import type { DeckCount } from './settings.ts'
// …
  | { type: 'countCheck'; correct: boolean; decks?: DeckCount; decksRemaining?: number; trueCount?: number }
```

- [ ] **Step 2: Fill the payload at the emit site** in `src/screens/play.tsx`. At the existing emit (~line 171) the component already has `game` in scope and computes `correctRC` from `runningCount(visibleCards(game))` (~line 150) and `decks` (~line 82). Emit:

```ts
const decksRemaining = game.shoe.length / 52
emit({
  type: 'countCheck',
  correct,
  decks,
  decksRemaining,
  trueCount: Math.trunc(correctRC / Math.max(1, Math.round(decksRemaining))),
})
```

Match the truncate-toward-zero TC rule from SPEC §1 (`Math.trunc`, whole decks remaining, minimum 1) — if `src/lib` already exports a true-count helper, use it instead of inlining.

- [ ] **Step 3: Verify** — `npm run typecheck && npm test` (optional fields ⇒ existing tests stay green).
- [ ] **Step 4: Commit** — `feat(events): carry shoe depth + TC on countCheck`

---

### Task 2: Reward engine (`rewards.ts`)

**Files:**
- Create: `src/lib/rewards.ts`
- Create: `src/lib/rewards.test.ts`

**Interfaces:**
- Consumes: `subscribe`, `TrainingEvent` from `./events.ts` (with Task 1's countCheck fields).
- Produces (exact contract from SPEC B2 — verbatim):

```ts
export interface RewardsState {
  xp: number
  streak: { current: number; best: number; freezes: number; lastTick: string | null } // 'YYYY-MM-DD' local
  dailyHistory: DailyEntry[]        // rolling 30, newest last
  pbs: { countdownBestSeconds: number | null; cardValueBestAvgMs: number | null }
  seenRanks: string[]
}
export interface DailyEntry {
  date: string
  attempts: number; correct: number; xp: number
  byCategory: Record<'cardValues' | 'trueCount' | 'countChecks' | 'strategy',
                     { attempts: number; correct: number }>
  bestMoment: string | null
}
export interface Celebration { tier: 1 | 2 | 3; title: string; detail?: string; flavor: number }
export function loadRewards(): RewardsState
export function startRewards(): () => void
export function completeDaily(): void
export function levelPassed(id: string, r: { stars: 1 | 2 | 3; prevStars: 0 | 1 | 2 | 3; firstPass: boolean }): void
export function subscribeCelebrations(fn: (c: Celebration) => void): () => void
export function subscribeChanges(fn: () => void): () => void
export function getSnapshot(): RewardsState              // stable ref between changes
export function rankFor(xp: number): { name: string; n: number; nextAt: number | null }
export function nextCelebration(queue: Celebration[]): { show: Celebration; rest: Celebration[] } | null
export function localDateStr(d?: Date): string           // exported for tests
export function tickDayForTest(state: RewardsState, today: string): void // internal tick, exported for date-math tests
```

Implementation notes (constraints, not code): key `truecount:rewards:v1`; in-memory `state` object mutated then persisted (A6 rules) and snapshot ref swapped (`state = { ...state }`) so `getSnapshot` is `useSyncExternalStore`-safe; day math on `'YYYY-MM-DD'` strings via `Date.UTC(y, m-1, d)` diffs — never millisecond arithmetic on local Dates (DST).

**Behavior to implement — all from SPEC B3–B6, key algorithms:**

XP pricing (B3 verbatim):

```ts
function xpFor(e: TrainingEvent): number {
  switch (e.type) {
    case 'cardValueAnswer':  return e.correct ? 1 : 0
    case 'strategyDecision': return e.followedBook ? 1 : 0
    case 'trueCountAnswer':  return e.correct ? 3 : 0
    case 'countCheck': {
      if (!e.correct) return 0
      const pen = e.decks && e.decksRemaining != null ? 1 - e.decksRemaining / e.decks : null
      return 8 + (pen !== null && pen > 0.5 ? 4 : 0)
    }
    case 'countdownFinish':
      return e.correct ? 15 + (e.speed === 'medium' ? 5 : e.speed === 'fast' ? 10 : 0) : 0
    default: return 0
  }
}
```

Ranks (B3 verbatim): `Tourist 0 · Pit Rookie 150 · Grinder 400 · Spotter 900 · Back-Counter 1800 · Gorilla 3200 · Big Player 5500 · Card Shark 9000 · High Roller 14000 · Blacklisted 21000`. Crossing a threshold not in `seenRanks` → push name + T2 celebration `"Rank up — <name>"`.

Streak tick (B5): same-day no-op; gap 1 → `current += 1`; gap g ≥ 2 → `missed = g − 1`; if `missed ≤ freezes` consume and `current += 1`, else `current = 1`; then `lastTick = today`, `best = max`, every `current % 7 === 0` → `freezes = min(2, freezes + 1)`. Day-tick triggers: `completeDaily()` (+20 XP), 30th attempt of the local day (attempts from today's `DailyEntry`), `levelPassed`. Streak milestone 7/30/100 on tick → T3.

`levelPassed(id, { stars, prevStars, firstPass })` (B7): XP = `(firstPass ? (id === 'boss' ? 100 : 25) : 0) + 15 * max(0, stars − max(prevStars, 0))`... exact: `15 * Math.max(0, stars - prevStars)`. Celebration: 3★ or `id === 'boss'` → T3, else T2 (star improvement without first pass also T2). Ticks the day.

Celebration tiers from events (B4): countCheck correct → pen ≥ 0.75 && |trueCount| ≥ 3 ⇒ T3 "Deep-shoe read"; pen > 0.5 || |trueCount| ≥ 2 ⇒ T2; else T1. countdownFinish correct → beats `pbs.countdownBestSeconds` ⇒ T3 all-time PB (then update pb); `speed === 'fast'` ⇒ T2. In-drill correct-streak (rolling per event type, reset on incorrect) hits 10/25/50 ⇒ T1. Missing-field events (old payloads) fall back to the lowest branch — never throw.

`nextCelebration(queue)`: returns highest-tier entry, drops all strictly-lower-tier queued entries (coalescing policy; the 4-second pacing lives in CelebrationLayer).

`bestMoment`: keep the highest-tier celebration title of the day in today's `DailyEntry`.

Every event also updates today's `DailyEntry` (attempts/correct/xp/byCategory; create on first event of the day, trim history to 30).

- [ ] **Step 1: Write failing tests first** — `src/lib/rewards.test.ts`, campaign.test.ts style. Cover at minimum (from SPEC B10):

```ts
import { describe, expect, it, beforeEach } from 'vitest'
// XP: each event type correct/incorrect; countCheck 8 vs 12 (pen > 0.5); countdown 15/20/25 by speed; missing optional fields → 8.
// Ranks: rankFor(0)='Tourist', rankFor(149).nextAt=150, rankFor(21000)={name:'Blacklisted', nextAt:null}; seenRanks fires once.
// Streak (drive tickDayForTest with literal dates): same-day idempotent; '2026-07-10'→'2026-07-11' increments;
//   1-day gap w/ 1 freeze survives+consumes; 2-day gap w/ 2 freezes survives; 3-day gap w/ 2 freezes resets to 1 (best kept);
//   freeze earn at 7 & 14 (cap 2); milestone tick at 7 emits T3.
// levelPassed XP: firstPass 1★=+40, firstPass 3★=+70, replay 1★→3★=+30, repeat 3★→3★=+0, boss firstPass 2★=+130.
// nextCelebration: [T1,T3,T2] → show T3, rest []; [T2,T2] → show T2, rest [T2].
// Day tick via 30 attempts: 29 events no tick, 30th ticks.
// Persistence: corrupt JSON → defaults; unknown fields ignored; roundtrip.
// dailyHistory: entry per active day, byCategory counts, trims to 30.
```

Write these as real `it()` blocks with exact expected numbers.

- [ ] **Step 2: Run** `npm test -- rewards` — all fail (module missing).
- [ ] **Step 3: Implement `rewards.ts`** per contract above, minimal to green.
- [ ] **Step 4: Run** `npm test -- rewards` — PASS; then full `npm test` + `npm run typecheck`.
- [ ] **Step 5: Commit** — `feat(rewards): engine — XP, ranks, streak+freezes, tiers, daily history`

---

### Task 3: Campaign stars (`campaign.ts`)

**Files:**
- Modify: `src/lib/campaign.ts`
- Modify: `src/lib/campaign.test.ts` (additions only)

**Interfaces:**
- Produces (SPEC B7 verbatim):

```ts
export interface LevelResult { stars: 1 | 2 | 3; lines: string[] }   // lines e.g. "Accuracy 19/20 · 95%"
// each evaluator gains: result(): LevelResult | null                // non-null once state === 'passed'
export interface CampaignProgress { completed: string[]; stars?: Record<string, number> }
export function recordStars(id: string, stars: number): void         // max-merge + persist
export function bestStars(id: string): 0 | 1 | 2 | 3
```

- [ ] **Step 1: Failing tests** — for every level id, drive the evaluator with a synthetic stream landing exactly on each star boundary and assert `result()`:

| Level | 1★ stream | 2★ stream | 3★ stream |
|---|---|---|---|
| values-20 | 18/20 (90%) | 19/20 (95%) | 20/20 |
| values-speed | 27/30 avg 1.4s | 29/30 avg 1.2s | 30/30 avg 1.0s |
| countdown-tap | correct 150s | correct 120s | correct 89s |
| countdown-90 | correct 88s | correct 74s | correct 59s |
| tc-10 | 10-streak after 3 misses | after 2 misses | clean 10 |
| play-1-deck | 3 checks, 85% book | 3 checks, 92% book | 3 checks, 100% book |
| play-strategy | pass w/ peek | pass no peeks | no peeks + all checks |
| countdown-60 | correct 58s | correct 49s | correct 39s |
| play-6-deck | 5 checks, 92% book | 96% book | 100% book |
| boss | pass, 2 book errors→FAIL is existing; pass w/ ≤5% errors | ≤1 error | 0 errors |

Boundary semantics: thresholds are inclusive (`avg ≤ 1.2s` ⇒ exactly 1.2s earns the star). Also: `result()` null while active/failed; `recordStars` max-merges (3 then 1 stays 3); `bestStars` of unknown id → 0; legacy stored `{completed:[…]}` without `stars` loads fine (grandfather = 0).

- [ ] **Step 2: Run** `npm test -- campaign` — new cases fail.
- [ ] **Step 3: Implement** — each evaluator factory already tracks its metrics internally; add per-factory `result()` computing stars from the B7 table (config-driven where natural — countdown factories take `{ two: 75, three: 60 }`-style thresholds from the level entry rather than a switch on id, if that lands smaller). `recordStars`/`bestStars` wrap the existing load/persist path, `stars` field additive on the v1 key.
- [ ] **Step 4: Run** full `npm test` + `npm run typecheck` — green, no existing case changed.
- [ ] **Step 5: Commit** — `feat(campaign): star ratings — evaluator result() + best-star persistence`

---

### Task 4: Daily tracker (`daily.ts`)

**Files:**
- Create: `src/lib/daily.ts`
- Create: `src/lib/daily.test.ts`

**Interfaces:**
- Produces:

```ts
export type DailySegment = 'warmup' | 'gauntlet' | 'table'
export interface DailyProgress { segment: DailySegment; done: number; target: number } // e.g. warmup 7/15
export function createDailyTracker(): {
  onEvent(e: TrainingEvent): void
  progress(): DailyProgress
  finished(): boolean
}
```

- [ ] **Step 1: Failing tests** — segments advance on ATTEMPTS not correctness (SPEC B5): 15 `cardValueAnswer` (mixed correct) → gauntlet; 5 `trueCountAnswer` → table; 4 `handSettled` → `finished()`. Wrong-segment events ignored (a `trueCountAnswer` during warmup doesn't advance). Progress strings/numbers exact.
- [ ] **Step 2: Run to fail.**
- [ ] **Step 3: Implement** — ~40-line state machine, same shape as a campaign evaluator.
- [ ] **Step 4: Test green + typecheck.**
- [ ] **Step 5: Commit** — `feat(daily): 3-segment daily tracker`

---

### Task 5: CelebrationLayer + celebration/star CSS

**Files:**
- Create: `src/components/CelebrationLayer.tsx`
- Modify: `src/index.css` (this task is the ONLY owner of index.css)

**Interfaces:**
- Consumes: `subscribeCelebrations`, `nextCelebration`, `Celebration` from `@/lib/rewards.ts` (build against the SPEC B2 contract; integrator wires if Task 2 lands later).
- Produces: `export function CelebrationLayer()` — self-contained, mounted once in App. Also CSS classes `confetti-piece`, `star-pop` (used by Task 6's results card), `celebration-card`.

- [ ] **Step 1: Component** — fixed portal overlay (`pointer-events-none`, `z-[60]`), holds a `Celebration[]` queue; on `subscribeCelebrations` push; a 4s-interval drain calls `nextCelebration` (engine-tested coalescing); render by tier:
  - T1: delegate to `toast(title, { description: detail })` (sonner already themed) — no overlay.
  - T2: centered `celebration-card` (rise-in) + ~24 `confetti-piece` divs burst from center, auto-dismiss 2.5s.
  - T3: full-screen ~80-piece confetti rain + card with gold ring (mirror campaign-run's passed-card styling), dismiss on tap or 4s.
  - `flavor` (0–3) picks confetti palette + headline variant from a 4-entry pool per tier. Flavor pools are copy like "Sharp.", "Counted like a machine", "The pit boss noticed", "Vegas would hate you".
- [ ] **Step 2: CSS** — `@keyframes confetti-fall` (translateY + rotate, randomized via `--dx`/`--delay` inline vars), `@keyframes star-pop` (scale 0 → 1.15 → 1, 0.35s ease-out; `.star-pop:nth-child(n)` staggered `animation-delay` 0 / 0.25s / 0.5s). Match existing keyframe style at `src/index.css:250–289`.
- [ ] **Step 3: Verify** — typecheck + build; visual check deferred to Task 11 browser pass (unit-testing DOM confetti = zero value).
- [ ] **Step 4: Commit** — `feat(celebrations): tiered overlay + confetti/star keyframes`

---

### Task 6: Campaign results card + replay list

**Files:**
- Modify: `src/screens/campaign-run.tsx`
- Modify: `src/screens/campaign.tsx`

**Interfaces:**
- Consumes: `result(): LevelResult | null` on the evaluator, `recordStars`, `bestStars` (Task 3); `levelPassed` (Task 2); `star-pop` CSS (Task 5).
- Produces: `CampaignRunProps` gains `result: LevelResult | null` (campaign.tsx owns the evaluator, passes result down like `progress`).

- [ ] **Step 1: Results card** — in `campaign-run.tsx` replace the instant "Level N cleared" body (lines ~45–73): keep gold badge + title; add `result.lines` as stat rows; add star row — three star glyphs, earned ones `star-pop` staggered, unearned muted outline; buttons: **Retry** (chase stars — now shown on passed too, reuses existing `onRetry`), **Next level** (`hasNext`), **Back to list**.
- [ ] **Step 2: Wire pass flow** in `campaign.tsx` where stage flips to `'passed'`: 

```ts
const res = evaluator.result()! // non-null on passed
const prev = bestStars(level.id)
const firstPass = !loadCampaign().completed.includes(level.id)
completeLevel(level.id)
recordStars(level.id, res.stars)
levelPassed(level.id, { stars: res.stars, prevStars: prev, firstPass })
```

- [ ] **Step 3: Replay list** — completed rows stay tappable (brief + Start, same path as current level); each completed row shows `★★☆`-style best stars, or "—" when `bestStars(id) === 0` (grandfathered). Locked styling unchanged.
- [ ] **Step 4: Verify** — typecheck + full tests; manual check deferred to Task 11.
- [ ] **Step 5: Commit** — `feat(campaign): results card w/ star reveal + replay for stars`

---

### Task 7: DailyScreen + RecapCard

**Files:**
- Create: `src/screens/daily.tsx`

**Interfaces:**
- Consumes: `createDailyTracker` (Task 4); `completeDaily`, `getSnapshot` (Task 2); mount pattern + components exactly as campaign-run does: `<DrillCardValues inCampaign />`, `<DrillTrueCount />`, `<PlayScreen campaign={{ decks: 6, onExit }} />`; tutorial.tsx's `DialogPrimitive.Portal` full-screen pattern (`pt-[var(--safe-area-top)]`, felt background).
- Produces: `export function DailyScreen({ onExit }: { onExit(): void })`.

- [ ] **Step 1: Screen** — full-screen portal (tutorial pattern). Slim top HUD: segment label + live progress ("Warm-up · 7/15") + Quit. Subscribe to `events` while mounted, feed `tracker.onEvent`, swap mounted component per `tracker.progress().segment`. Segment transitions get a 1s "Segment cleared — next: True count" interstitial (rise-in).
- [ ] **Step 2: Finish** — when `tracker.finished()`: call `completeDaily()`, then render RecapCard (inline component, same file) from `getSnapshot()`:
  - per-category "today vs baseline": today's `DailyEntry.byCategory` accuracy vs mean of up-to-7 prior entries — **hide deltas entirely when fewer than 3 prior entries exist** (SPEC B6, no fake baselines);
  - card-values speed delta (today avg ms vs baseline) — derive today's avg from the warm-up segment's events tracked locally while mounted;
  - `bestMoment` line if set; XP earned today; streak row ("🔥 12 — freeze earned!" when the tick banked one).
  - Done button → `onExit()`.
- [ ] **Step 3: Quit mid-way** — confirm-free instant exit, no tick, no completion XP (per SPEC B5).
- [ ] **Step 4: Verify** — typecheck; behavior verified in Task 11 browser pass (screen is composition, logic already unit-tested in Tasks 2/4).
- [ ] **Step 5: Commit** — `feat(daily): 3-segment daily screen + skill-delta recap`

---

### Task 8: StreakChip + useRewards hook

**Files:**
- Create: `src/components/StreakChip.tsx`
- Create: `src/components/useRewards.ts`

**Interfaces:**
- Consumes: `subscribeChanges`, `getSnapshot`, `localDateStr` (Task 2).
- Produces:

```ts
export function useRewards(): RewardsState      // useSyncExternalStore(subscribeChanges, getSnapshot)
export function StreakChip({ onOpen, hidden }: { onOpen(): void; hidden?: boolean })
```

- [ ] **Step 1: Hook** — 3 lines, `useSyncExternalStore`.
- [ ] **Step 2: Chip** — fixed, `top: calc(var(--safe-area-top) + 12px)`, `right-3`, `z-40`; flame emoji + `streak.current`; today unticked (`streak.lastTick !== localDateStr()`) → slow pulse (reuse/extend existing animation utilities); ticked → static + subtle ✓; `hidden` → `null`. Tap → `onOpen()`. Freeze count as tiny snowflake badge when > 0.
- [ ] **Step 3: Verify** — typecheck.
- [ ] **Step 4: Commit** — `feat(streak): floating streak chip + useRewards binding`

---

### Task 9: Stats screen rank block

**Files:**
- Modify: `src/screens/stats.tsx`

**Interfaces:**
- Consumes: `useRewards` (Task 8), `rankFor` (Task 2).

- [ ] **Step 1:** New first section above Card Values (existing `SectionTitle` + `Card size="sm"` pattern, stats.tsx:69–81): rank name (gold, prominent), XP total, progress bar to `nextAt` (plain div bar, gold on muted track; hidden at Blacklisted), streak current/best/freezes row.
- [ ] **Step 2:** Verify typecheck; commit — `feat(stats): rank + streak section`

---

### Task 10: App shell wiring

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/screens/campaign.tsx` (one prop: `onRunActive`) — coordinate with Task 6 owner; integrator resolves the merge.

**Interfaces:**
- Consumes: `startRewards` (2), `StreakChip`/`useRewards` (8), `CelebrationLayer` (5), `DailyScreen` (7).

- [ ] **Step 1: Boot** — `useEffect(() => startRewards(), [])` (teardown returned ⇒ StrictMode-safe).
- [ ] **Step 2: Mount** — `<CelebrationLayer />` and `<StreakChip hidden={showTutorial || showDaily || campaignRunning} onOpen={() => setShowDaily(true)} />` beside the Toaster; `{showDaily && <DailyScreen onExit={() => setShowDaily(false)} />}` beside the TutorialFlow conditional. `campaignRunning` from new `<CampaignScreen onRunActive={setCampaignRunning} />` prop.
- [ ] **Step 3: Daily hero card** — sibling of TutorialSuggestionCard (App.tsx:35–40 pattern), on play tab when today unticked: "Daily · 3 min · 🔥 12" + Start → opens Daily; collapses to slim "✓ Daily done" row once ticked (no card at streak 0 + ticked).
- [ ] **Step 4: Verify** — typecheck + full test suite.
- [ ] **Step 5: Commit** — `feat(app): wire rewards boot, chip, celebrations, daily entry`

---

### Task 11: Integrate + full verify (integrator agent + main thread)

**Files:** whole tree (read), fixes where seams disagree.

- [ ] **Step 1:** `npm run typecheck && npm test && npm run build` — fix seam mismatches (prop names, import paths) until green.
- [ ] **Step 2:** Cross-check every SPEC B10 unit bullet has a matching test; add any missing.
- [ ] **Step 3:** Browser pass (vite dev, main thread does this personally per house loop) — SPEC B10 manual list verbatim: Daily E2E (3 segments → recap → streak tick → chip updates); hybrid credit via 30 drill answers; tiers fire + coalesce under rapid events; reload survives xp/streak/history/stars; StreakChip safe-zone on iOS viewport; level pass → results card + star reveal; replay improves stars, pays only delta; grandfathered levels show "—" and stay playable.
- [ ] **Step 4:** Commit fixes — `fix(engagement): integration seams`

---

## Self-review notes (done at write time)

- Spec coverage: B1 structural (engine subscribes only — enforced by Task 2 having no game imports); B2→T2; B3→T2/T9; B4→T2/T5; B5→T4/T7/T8/T10 + streak in T2; B6→T7; B7→T3/T6; B8/B9 no code; B10→T2/T3/T4/T11. No gaps.
- Type consistency: `LevelResult`/`result()` (T3=T6), `Celebration`/`nextCelebration` (T2=T5), `useRewards` (T8=T9), `levelPassed` object arg (T2=T6), countCheck fields (T1=T2) — all verbatim from SPEC B2/B7.
- index.css single-owner (T5); campaign.tsx touched by T6+T10 — flagged for integrator.
