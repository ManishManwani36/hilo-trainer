# True Count — Hi-Lo card counting trainer

A web app to practice card counting while playing blackjack. Mobile-first, dark, minimal.
Source of truth for scope, API contract, and design. Built from the knowledge in
"How To Count Cards: It's Easier Than You'd Think" (Blackjack Apprenticeship).

## 1. Distilled knowledge (from the video)

Four skills, in training order:

1. **Perfect basic strategy** — prerequisite. "If you can't follow perfect basic strategy
   100% of the time, card counting is useless."
2. **Hi-Lo card values** — 2–6 → **+1** · 7–9 → **0** · 10, J, Q, K, A → **−1**.
3. **Running count (RC)** — add the value of every card you *see*, from the first card
   after the shuffle until the cut card. The count carries across rounds. A complete
   deck always nets to exactly **0** (balanced count) — the basis of the countdown drill.
4. **True count (TC)** — `RC ÷ decks remaining`, "ignore the remainder" → truncate toward
   zero. Video's own examples (these are canonical test fixtures):
   - RC 10, 5 decks left → TC 2
   - RC 10, 1 deck left → TC 10
   - RC 15, 3 decks left → TC 5
   - RC −12, 4 decks left → TC −3
   - RC 8, 3 decks left → TC 2 (ignore remainder)

Betting: the video says bet according to your advantage (TC) without giving a ramp.
We use the standard beginner ramp: **bet units = clamp(TC − 1, 1, 8)**, surfaced as a
hint, labeled as a guideline.

## 2. App structure

Four bottom tabs (state-switched, no router): **Play · Drills · Learn · Stats**.

### Learn
Static page: the 4 steps above, the Hi-Lo value table, the TC worked examples from the
video, and how the drills map to them. Short. No fluff.

### Drills (3 drills, each maps to a skill)
- **Card Values** — a card flashes; tap **+1 / 0 / −1**. Instant right/wrong feedback,
  streak counter, rolling accuracy + avg response time. Endless; Stop ends the session
  and records stats.
- **Deck Countdown** — one shuffled deck, ONE card held back face-down. Tap (or
  auto-deal: slow 1.2s / medium 0.8s / fast 0.5s) through the 51 visible cards while a
  timer runs. At the end, enter your running count. Since a full deck nets 0, the
  correct RC = −(hiloValue of the hidden card). App validates, reveals the hidden card,
  records time + correctness.
- **True Count** — random RC (−18…+18, ≠0) and decks remaining (1–6 whole decks, per the
  video). Enter the TC (truncate toward zero). Instant feedback, streak, accuracy.

### Play (the main event)
Full blackjack vs dealer, one player seat, while you keep the count in your head.

Rules (fixed, standard 6-deck Vegas shoe):
- 6 decks, cut card at 75% penetration → reshuffle between rounds once passed.
- Dealer stands on all 17s (S17). Dealer peeks for blackjack on A or 10 upcard.
- Blackjack pays 3:2. Double on any first two cards. Double after split allowed.
- Split once (no resplit). Split aces receive one card each, then stand.
- No surrender, no insurance.

Training layer:
- **Count is hidden.** RC counts only cards the player has *seen* — the dealer's hole
  card contributes only once revealed. `visibleCards(state)` is the single source.
- **Count check**: after every 3rd round settles, a dialog asks "Running count?" —
  numeric entry, feedback with the true answer, accuracy recorded.
- **Peek**: a small button reveals RC / TC / decks remaining for 2s. Peeks are counted
  in stats (training wheels — the goal is zero).
- **Strategy coach** (toggle, default on): action deviating from basic strategy →
  non-blocking toast "Book says: Hit" + strategy error recorded.
- **Bet hint** (toggle, default on): during betting, show suggested units from TC.
- Bankroll starts 1000, unit 25, bet 1–8 units via stepper.

### Stats (localStorage, key `truecount:stats:v1`)
- Card Values: attempts, accuracy, best streak, avg response ms.
- Countdown: runs, accuracy, best time.
- True Count: attempts, accuracy, best streak.
- Play: hands, count-check accuracy, strategy accuracy, peeks, bankroll delta.
- Reset all (confirm dialog).

## 3. Architecture

- React 19 + Vite + TS strict. No router, no state library — `useReducer` + props.
  localStorage via a small typed helper (`src/lib/stats.ts`).
- `src/lib/**` is **pure TS** — no React, no DOM. All game logic + tests live here.
- Screens: `src/screens/{play,drills,learn,stats}.tsx` (sub-components beside them if a
  file grows past ~250 lines). Shared visual components in `src/components/`
  (e.g. `PlayingCard.tsx`, `TabBar.tsx`). shadcn primitives in `src/components/ui/`.

## 4. API contract (exact — UI codes against this, lib implements this)

```ts
// src/lib/cards.ts
export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs'
export type Rank = 'A'|'2'|'3'|'4'|'5'|'6'|'7'|'8'|'9'|'10'|'J'|'Q'|'K'
export interface Card { rank: Rank; suit: Suit }
export const RANKS: readonly Rank[]
export const SUITS: readonly Suit[]
export function buildDeck(): Card[]                              // 52 cards
export function buildShoe(decks: number): Card[]
export function shuffle<T>(arr: readonly T[], rng?: () => number): T[]  // Fisher-Yates, non-mutating

// src/lib/hilo.ts
export function hiloValue(card: Card): -1 | 0 | 1
export function runningCount(cards: readonly Card[]): number
export function decksRemaining(cardsRemaining: number): number   // cardsRemaining/52 → nearest 0.5, min 0.5
export function trueCount(rc: number, cardsRemaining: number): number // Math.trunc(rc / decksRemaining(cardsRemaining))
export function suggestedBetUnits(tc: number): number            // clamp(tc − 1, 1, 8)

// src/lib/blackjack.ts
export type Action = 'hit' | 'stand' | 'double' | 'split'
export type Phase = 'betting' | 'player' | 'settled'             // dealer plays synchronously inside act()
export interface HandValue { total: number; soft: boolean }
export interface PlayerHand { cards: Card[]; bet: number; doubled: boolean; done: boolean; fromSplit: boolean }
export type Outcome = 'win' | 'lose' | 'push' | 'blackjack'
export interface RoundResult { outcome: Outcome; delta: number } // one per player hand
export interface GameState {
  shoe: Card[]                 // cards not yet dealt
  dealt: number                // cards dealt since shuffle (for penetration + decksRemaining)
  phase: Phase
  dealer: Card[]               // [upcard, holecard, ...hits]
  holeRevealed: boolean
  hands: PlayerHand[]
  activeHand: number
  bankroll: number
  unit: number
  roundsPlayed: number         // settled rounds since game start
  needsShuffle: boolean        // cut card passed; nextRound() reshuffles
  results: RoundResult[] | null
}
export function handValue(cards: readonly Card[]): HandValue
export function isBlackjack(cards: readonly Card[]): boolean
export function isBust(cards: readonly Card[]): boolean
export function newGame(opts?: { decks?: number; bankroll?: number; unit?: number; rng?: () => number }): GameState
export function deal(state: GameState, betUnits: number): GameState   // phase betting → player (or settled on naturals)
export function act(state: GameState, action: Action): GameState      // advances; auto-plays dealer + settles when player done
export function availableActions(state: GameState): Action[]
export function nextRound(state: GameState): GameState                // settled → betting; reshuffles if needsShuffle
export function visibleCards(state: GameState): Card[]                // every card the player has SEEN (hole only if revealed) — RC source

// src/lib/strategy.ts
export function basicStrategy(
  cards: readonly Card[],
  dealerUp: Card,
  opts: { canDouble: boolean; canSplit: boolean },
): Action
```

Engine notes:
- `rng` is injectable everywhere randomness happens (seedable tests). Default `Math.random`.
- Naturals: dealer peek happens at `deal()`; player/dealer blackjack settles immediately.
- Dealer draws to 17+, stands on all 17s (soft included). Hole card flips
  (`holeRevealed: true`) whenever dealer must show: dealer blackjack or dealer play.
  If all player hands bust, dealer still reveals hole (real casinos do; keeps RC honest).
- Split aces: one card each, auto-done. Doubled hands: one card, auto-done.
- `delta` per hand: blackjack +1.5×bet, win +bet, push 0, lose −bet. Bankroll updates at settle.

## 5. Basic strategy chart (6-deck, S17, DAS — exact table, tests depend on it)

Hard totals (no pair, no ace-as-11):
- 5–8: hit. 9: double vs 3–6, else hit. 10: double vs 2–9, else hit.
- 11: double vs 2–10, hit vs A. 12: stand vs 4–6, else hit.
- 13–16: stand vs 2–6, else hit. 17+: stand.

Soft totals (ace counted as 11):
- A2/A3: double vs 5–6, else hit. A4/A5: double vs 4–6, else hit.
- A6: double vs 3–6, else hit.
- A7: double vs 3–6 (fallback stand), stand vs 2/7/8, hit vs 9/10/A.
- A8/A9: stand.

Pairs (when `canSplit`):
- A,A / 8,8: always split. 10s: never. 9,9: split vs 2–6 and 8–9; stand vs 7/10/A.
- 7,7: split vs 2–7. 6,6: split vs 2–6. 5,5: never (play as hard 10).
- 4,4: split vs 5–6. 3,3 / 2,2: split vs 2–7.

Fallbacks when double unavailable (`canDouble: false`): hard 9/10/11 → hit;
soft A2–A6 → hit; A7 → stand vs 3–6. (10-valued cards J/Q/K/10 are equivalent everywhere.)

## 6. Design direction (UI)

**"Midnight card room"** — refined-minimal, dark only.
- Background: near-black with a green-felt undertone (≈ hsl(160 18% 5%)), subtle radial
  vignette. Surfaces one step lighter. Cream/bone foreground (≈ hsl(40 30% 92%)).
- Accents: suit-red (≈ hsl(355 65% 52%)) used sparingly (wrong answers, hearts/diamonds);
  muted brass/gold (≈ hsl(42 45% 58%)) for the count, streaks, emphasis. Never both loud at once.
- Fonts (already installed, `@fontsource-variable/*`): **Fraunces** display for brand +
  headings, **Instrument Sans** for UI/body, **JetBrains Mono** (tabular) for every
  number that changes: counts, timer, bankroll.
- Playing cards: pure CSS/SVG component. Cream face, 2.5/3.5 aspect, rank + suit glyph
  in corners + large center pip. Red hearts/diamonds, near-black spades/clubs. Deal =
  slide+fade, flip = 3D rotateY. CSS transitions only — no animation library.
- Mobile-first: bottom tab bar (44px+ targets), action buttons in thumb reach, single
  column. Desktop: centered `max-w-md` column — the phone layout, framed.
- Update `index.html` title to "True Count" + set `<meta name="theme-color">`.
- Toasts via the installed sonner `<Toaster>`.

## 7. Verification bar (all must pass)

- `npx tsc -b --noEmit` clean · `npm run test` green · `npm run build` clean.
- Tests must cover: hiloValue for all 13 ranks; full-deck RC = 0; the five TC video
  fixtures above verbatim; suggestedBetUnits clamps; blackjack payout 3:2; S17 dealer
  stands on soft 17; bust settles −bet; split/double flows; hole-card visibility in
  visibleCards; strategy spot checks (16v10 hit, 12v4 stand, 12v2 hit, 11v6 double,
  11vA hit, A7v9 hit, A7v3 double, 8,8vA split, 9,9v7 stand, 5,5v6 double-as-10).

---

# Addendum A — Tutorial, Settings, Shoe clarity, Campaign (v2)

## A1. Settings (persisted)

```ts
// src/lib/settings.ts  (localStorage key: truecount:settings:v1)
export type DeckCount = 1 | 2 | 4 | 6 | 8
export interface Settings {
  decks: DeckCount          // default 6
  coach: boolean            // default true
  hint: boolean             // default true
  tutorialDone: boolean     // default false
}
export const defaultSettings: Settings
export function loadSettings(): Settings           // merges stored partials over defaults; corrupt/missing → defaults
export function saveSettings(patch: Partial<Settings>): Settings  // merge + persist + return
```
Play's Coach/Hint toggles move to this store (persisted). Deck difficulty labels:
1 — "Single deck · easiest", 2 — "Double deck", 4 — "Four decks", 6 — "Vegas shoe", 8 — "Grinder".

## A2. Training events (tiny pub/sub — the campaign's sensory system)

```ts
// src/lib/events.ts
export type TrainingEvent =
  | { type: 'cardValueAnswer'; correct: boolean; ms: number }
  | { type: 'countdownFinish'; correct: boolean; seconds: number; speed: 'tap' | 'slow' | 'medium' | 'fast' }
  | { type: 'trueCountAnswer'; correct: boolean }
  | { type: 'handSettled'; outcomes: Outcome[]; decks: number }
  | { type: 'countCheck'; correct: boolean }
  | { type: 'strategyDecision'; followedBook: boolean }
  | { type: 'peek' }
  | { type: 'shoeShuffled' }
export function emit(e: TrainingEvent): void
export function subscribe(fn: (e: TrainingEvent) => void): () => void  // returns unsubscribe
```
Screens emit at the moment the thing happens (drills on each answer; play on settle,
count-check close, peek press, action vs book, reshuffle). Stats keep using stats.ts
directly — events are additive, not a stats refactor.

## A3. Shoe / hand clarity (Play)

- Header: "Hand N" (N = settled hands + 1 while a hand is live; the just-settled hand keeps
  its own number until Next hand). Never "Round".
- Shoe chip next to it: "6 decks · 3.5 left" (decksRemaining of undealt cards).
- When a settle leaves `needsShuffle`: SettlePanel shows "Cut card out — new shoe next hand".
- After the reshuffle happens (nextRound): betting panel shows a one-hand banner
  "New shoe — count resets to 0" and `shoeShuffled` is emitted.
- Deck selector: compact 1/2/4/6/8 pill row in the betting panel (with difficulty label of
  the selected count). Changing decks mid-shoe → confirm dialog ("Ends the current shoe;
  the count resets") → newGame with the new deck count, bankroll preserved, setting saved.
  Fresh-shoe change (nothing dealt) needs no confirm.
- All "Next round" copy becomes "Next hand". Count-check dialog copy stays.

## A4. Tutorial (interactive, ~3 minutes)

Full-screen stepper overlay (no router; rendered above the tab shell). Progress dots,
Back/Continue, Skip (top-right, always available, sets tutorialDone).

1. **Welcome** — "Casinos fear this. You can learn it in an afternoon." What counting is
   (tracking the ratio of high to low cards), the blueberry-pie analogy: early slices with
   no blueberries mean the rest of the pie is loaded — a shoe that has dealt many low cards
   is loaded with tens and aces.
2. **The values** — the three buckets (2–6 → +1, 7–9 → 0, 10–A → −1) with card visuals.
3. **Try it** — flash cards one at a time; answer +1/0/−1; advance after 5 correct
   (mistakes just show the right answer and keep going).
4. **The running count** — you add every card you SEE, it carries across hands, full deck
   nets 0.
5. **Count a sequence** — 5 cards revealed one by one; user enters the final running count;
   wrong → show the per-card math, let them retry once with new cards.
6. **The true count** — RC ÷ decks remaining, ignore the remainder; one worked example
   (RC 8, 3 decks → 2), then one interactive: RC −6, 2 decks → −3.
7. **How to practice here** — 30-second tour: Play hides the count (Peek is training
   wheels, count checks every 3rd hand, Coach flags off-book plays), Drills isolate skills,
   Campaign ramps difficulty. CTA: "Start Campaign level 1" (or "Start playing").

Completion sets `tutorialDone: true`. Entry points: auto-suggest card on Play when
`!tutorialDone` ("New here? 3-minute tutorial"), and a "Restart tutorial" button on Learn.
Component contract: `src/screens/tutorial.tsx` exports `TutorialFlow({ onDone }: { onDone(): void })`;
App owns when to show it.

## A5. Campaign (progressive challenge)

5th tab: Play · Drills · Campaign · Learn · Stats (flag icon). Linear unlock; progress in
localStorage `truecount:campaign:v1` as `{ completed: string[] }`.

```ts
// src/lib/campaign.ts
export interface Level {
  id: string; n: number; title: string; brief: string
  mode: 'card-values' | 'countdown' | 'true-count' | 'play'
  config?: { decks?: DeckCount; speed?: 'tap' | 'slow' | 'medium' | 'fast' }
  goal: string                       // human-readable goal line shown in the HUD
}
export const LEVELS: Level[]
export function loadCampaign(): { completed: string[] }
export function completeLevel(id: string): void
export function createEvaluator(level: Level): {
  onEvent(e: TrainingEvent): void
  status(): { state: 'active' | 'passed' | 'failed'; progress: string }  // e.g. "12/20 · 95%"
  reset(): void
}
```

Levels (evaluators are pure state machines over TrainingEvents; "session" = since Start/retry):
1. `values-20` — Card values: 20 answers at ≥ 90% accuracy. (fails only below 90% after 20)
2. `values-speed` — Card values: 30 answers, ≥ 90% accuracy, average ≤ 1.5s.
3. `countdown-tap` — Deck countdown (tap): finish with the correct count.
4. `countdown-90` — Deck countdown: correct in ≤ 90s.
5. `tc-10` — True count: 10 correct in a row (a miss resets the streak, not the level).
6. `play-1-deck` — Play, 1 deck: 3 count checks correct in one session, no peeks
   (a peek fails the attempt).
7. `play-strategy` — Play, 2 decks: 10 hands with 100% by-the-book decisions.
8. `countdown-60` — Deck countdown: correct in ≤ 60s.
9. `play-6-deck` — Play, 6 decks: 5 count checks correct, no peeks.
10. `boss` — Play, 6 decks: 20 hands, ≥ 95% book decisions, every count check correct, no peeks.

Campaign screen: level list (done ✓ / current ▶ / locked 🔒 with muted styling), tap current
→ brief + Start. Running a level mounts the target mode with a slim goal HUD (goal line +
live `progress` + Quit). Pass → completion card ("Level N cleared") + unlock next; fail →
"Retry" resets the evaluator (and the mode session where applicable).
Reuse, don't fork: campaign renders the SAME drill components; Play levels mount the play
screen with `campaign={{ decks, onExit }}` — play must accept an optional campaign prop that
(a) forces deck count, (b) uses a separate in-memory game (never touches the saved solo
game), (c) hides the deck selector.

## A6. Persistence rules (audit target)

- Every localStorage read: try/catch, JSON.parse guarded, schema-shape check, fall back to
  defaults without throwing (localStorage may be unavailable — private mode / disabled).
- Every write: try/catch, silent no-op on quota/unavailable.
- Keys are versioned (`:v1`); unknown fields ignored on load, defaults fill missing fields.
- Stats/settings/campaign survive reload; solo Play game state is intentionally in-memory
  only (module-level), documented as such.

## A7. Verification bar (v2 additions)

- Unit tests: settings load/save/merge/corrupt; events emit/subscribe/unsubscribe; every
  campaign evaluator (pass path, fail path, reset) with synthetic event streams; deck-count
  plumbing (newGame respects each DeckCount).
- Manual browser: tutorial end-to-end (all 7 steps incl. both interactives), deck switch
  mid-shoe (confirm → new shoe banner → count reset), shoe chip + cut-card warning appear,
  campaign level 1 pass unlocks level 2 and survives reload, stats survive reload.
