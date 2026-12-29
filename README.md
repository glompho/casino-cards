# Casino (Cassino)

A browser implementation of **Royal Casino** (Cassino), the classic two-player "fishing" card game with captures, builds and sweeps, played with a numerical value for every card. In hand: 2–10 pips, J 11, Q 12, K 13, A 14, 2♠ 15, 10♦ 16. On the table: A 1, 2♠ 2, 10♦ 10, everything else face value. A card you play keeps its in-hand value for the whole play; only once trailed does it become worth its table value. Play solo against a built-in bot; the first player to 21 points wins the match.

**Play online:** <https://glompho.github.io/casino-cards/> — installable as an offline app on desktop and phones. Source: <https://github.com/glompho/casino-cards>.

## Features

- Complete two-player Royal Casino rules: value-based captures (a played ace is 14, 2♠ 15, 10♦ 16; loose cards use table values), single and multiple builds with any cards (a played ace counts 14 in a build, not 1), adding matching groups to any build and raising a single build owned by the opponent up to 16 (you may never raise your own build or fold one of your own builds into another), trailing, reservations, sweeps, the residue and hand scoring.
- Solo play against a heuristic bot that only sees its own hand and public information. It never adds a same-value group to a build the opponent started, nor starts a new build of a value the opponent already owns (the opponent holds the matching card and moves next), while still allowing raises and falling back to the unfiltered legal list if needed.
- Two play modes, toggled in the main menu: **Auto** is the legal-play chooser — click or tap a card in your hand and pick from the legal options, each with a plain-English description; the highlighted option previews the table cards it touches, hand cards with any non-trail play sit in a mustard frame, and dragging highlights every legal target. **Manual** hides all of those hints: selecting a card offers only **Trail**, **Take** and **Build**; pick table cards/builds yourself and the app validates the attempt (invalid tries just tick), with `T`/`K`/`B` shortcuts. On desktop the action area keeps a fixed height (a dashed slot when nothing is selected), so selecting and deselecting a card never shifts the table or hand.
- Completed-hand move history: once a hand is scored, **History** (or `H`) lists every play grouped by hand with running match totals. Tapping any play opens a read-only full-board replay — both hands face up, table, builds, piles, sweeps and scores — with the cards moved by that play highlighted and Prev/Next stepping through the hand. A **Last hand summary** shortcut and per-hand **Hand summary** buttons reopen scorecards (archived hands open as read-only recaps). History is locked while a hand is still in play.
- Subtle synthesized sound and haptics: a soft card flick for plays, trails, builds and adds, a snap for captures, a little ascending chime for sweeps, and a very quiet tick for invalid taps; supported phones also get a light vibration on your captures and sweeps. A persisted **Sound & vibration** header toggle (or `M`) mutes both; sound defaults to on and is remembered across matches.
- Main menu and auto-save/resume: the app opens on a centred main menu with **New game**, **Continue**, **Abandon** and **Rules**. The current match is saved in `localStorage` after every move, including the hand archives used by history review; **Continue** reloads the same table with a brief "Match restored" toast, **New game** starts fresh and replaces the save, and **Abandon** deletes the save and returns to the menu. In-game, **Menu** returns to the main menu while keeping the match resumable.
- Forgiving controls on every input: on phones the action panel is a bottom-pinned sheet with stacked full-width actions, and the first tap arms an action while a second tap or the clear **Play** button commits it. On desktop you can drag a hand card onto a table card to play the matching capture/build/add in Auto mode (or to select that table card in Manual mode), or onto empty table space to try Trail. Use `1`–`4` to pick a card, `Enter` to play the highlighted action (Auto) or `T`/`K`/`B` to try Trail/Take/Build (Manual), and `Esc` to cancel; key badges and hints appear only after keyboard input, and `?` opens a compact controls sheet. Starting a new game mid-match asks for confirmation.
- Installable offline PWA: a web app manifest, home-screen icons and a generated service worker let the game be installed on a phone or desktop and replayed offline, including the auto-saved match.
- Bot pacing: the bot waits a human-feeling 600–950 ms in open positions, only about 220 ms when it has a single legal play, and shows a little shuffling-card indicator while it thinks.
- Scoring hints on every face-up card: aces, 10♦ and 2♠ carry a vermilion `+1` / `+2` badge, every spade carries a mustard `♠` badge (builds summarise their hidden cards with the same chips), and a small legend in the player dock explains both.
- Fast on crowded tables: option generation is bounded (up to 20 captures, 10 builds and 14 adds per hand card, strongest first) so a table piled with low cards cannot freeze the game.
- Live table showing loose cards, builds (with owner and value), captured piles, sweep counts, stock size and whose turn it is.
- Per-hand score summary, match score and a built-in Rules dialog.
- A hand-printed look instead of a stock UI: flat solid colours (warm paper, navy ink, a painted blue table, vermilion / mustard / teal highlights), thick uneven ink borders, square corners, zero shadows or gradients, handwritten headings and labels, and small squiggle accents.
- All rules live in plain TypeScript with no React dependency and are shared by the UI, the bot and the tests.

## Quick start

Requires **Node.js 20.19 or newer** (developed on Node 24).

```bash
npm install
npm run dev       # http://localhost:5173
npm run lint      # Biome lint (TypeScript + React hooks rules)
npm test          # rules and flow test suites
npm run build     # type-check (tsc --noEmit) + production build to dist/
npm run verify    # lint + build + tests
npm run preview   # serve the production build
```

Append `?fast=1` to the URL (for example `http://localhost:5173/?fast=1`) to shorten the bot's thinking pause to 40 ms. This is intended for automated playtesting.

## Deploying to GitHub Pages

This repository is already deployed at <https://glompho.github.io/casino-cards/> by the workflow below. The game is a fully static site — no server-side code, API or database — so `dist/` can be served by any static host.

The included workflow (`.github/workflows/deploy.yml`) lints, tests, builds and deploys on every push to `main` or `master`:

1. To deploy your own copy, create a public GitHub repository (public is required on the free plan) and push this project to it.
2. In the repository, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.
3. Push to `main` (or run the workflow manually from the **Actions** tab). The deploy job prints the published URL: `https://<owner>.github.io/<repo>/`.

Asset paths adapt automatically: `vite.config.ts` reads the repository name from `GITHUB_REPOSITORY` in Actions and sets Vite's `base` to `/<repo>/` for project pages. A user/organisation site (`<owner>.github.io`) stays at `/`.

- **Custom domain:** set a repository variable `VITE_BASE_PATH` to `/` (under **Settings → Secrets and variables → Actions → Variables**) and add the domain in Pages settings.
- **Manual build for a project page:** set `VITE_BASE_PATH=/<repo>/` for the build, e.g. `VITE_BASE_PATH=/Casino-Cards/ npm run build` (PowerShell: `$env:VITE_BASE_PATH='/Casino-Cards/'; npm run build`), then publish the contents of `dist/` with your preferred static host or branch-based Pages setup.
- Local `npm run dev`, `npm run build` and `npm run preview` keep using `/`; only the GitHub Actions build derives a repository subpath automatically.
- The production build includes the generated `sw.js`, so the Pages site is installable and works offline after the first online visit; `npm run preview` is handy for testing that locally.

## How to play

The full rules are in the in-app **Rules** dialog. In brief:

- **Deal.** A fresh 52-card deck each hand. Both players get 4 cards and 4 cards go face up to the table. When both hands are empty, 4 more are dealt to each (nothing more to the table) until the deck is empty: six deals, 24 cards each plus the 4 initial table cards. The non-dealer leads, and the deal alternates each hand.
- **Cards.** In hand: 2–10 are worth their number, J 11, Q 12, K 13, **A 14**, **2♠ 15**, **10♦ 16**. On the table (once trailed): **A 1**, **2♠ 2**, **10♦ 10**, everything else face value. A card played from hand keeps its in-hand value for the whole play — capturing, building, adding, raising — until it is trailed.
- **Capture.** Your played card's value V takes any loose table cards that can be split into groups adding up to V (using table values), plus any builds worth V, all at once. A king (13) can take a 10+3, a queen+ace (12+1), another king, and more together. A played ace (14) takes 14-groups such as king+ace or queen+2 (never a lone table ace). A played 2♠ (15) takes 15-groups such as king+2, queen+3 or 9+6; a played 10♦ (16) takes 16-groups such as king+3, queen+4 or 9+7. On the table, 2♠ counts 2 and 10♦ counts 10 in any group. Taking less than you could is allowed.
- **Build.** Any card may build. Combine your card with loose table cards into a *single* build (one group summing to V) or a *multiple* build (two or more groups each summing to V). The played card counts its in-hand value (ace 14, 2♠ 15, 10♦ 16); loose table cards count table values. So an ace cannot be used as a 1 in a build. V is 2–16, and you must hold a card of value V afterwards: 2–10 by number, J 11, Q 12, K 13, A 14, 2♠ 15, 10♦ 16. Only a card of value V can capture the build, and it takes the whole build. (10♦ can never start, join or raise a build, since there is no second 16-value card to reserve.)
- **Add to a build.**
  - *Add a group:* the played card (in-hand value) plus loose helpers (table values) form one or more new groups equal to the build's value. The build becomes multiple. A played ace is itself a 14-group; ace + loose ace makes a 15-group; ace + loose 2 makes a 16-group.
  - *Raise:* on a single build owned by the opponent only, add the played card's in-hand value (ace 14, 2♠ 15, 10♦ 16, K 13, Q 12, J 11, pips) to the build's value, up to 16, and hold a matching card. You become the owner. You may never raise your own build, and you may never fold one of your own builds into the raised build. Loose cards may join as whole groups equal to the new value, and at most one existing single build worth the new value that is not yours may be folded in (never a multiple build).
- **Trail.** Play any card face up to the table without capturing or building; it is now worth its table value (ace 1, 2♠ 2, 10♦ 10). You may not trail if you were the last player to add to a build still on the table.
- **Reservations.** After each of your plays you must still hold a matching card for every build you were the last to add to, or the play is illegal. Matching uses in-hand values: an ace covers any number of 14-builds, 2♠ any number of 15-builds, 10♦ any number of 16-builds, a king any number of 13-builds, and so on.
- **End of the hand.** The last player to capture takes any cards left on the table. These are the *residue* and never count as a sweep.
- **Scoring.** Most cards 3, most spades 1, each ace 1, 10♦ (Big Casino) 2, 2♠ (Little Casino) 1, each sweep 1. Ties for most cards or most spades score nothing for either player. That is 11 base points plus sweeps.
- **Winning.** First to 21 or more wins. If both pass 21 in the same hand, the higher total wins; equal totals mean another hand is played.

Reference: [Pagat's Royal Casino](https://www.pagat.com/fishing/royal_casino.html), based on the values used by [Card Commons Casino](https://play.jamesdamore.com/casino/) (J 11, Q 12, K 13, played ace 14), with house rules: 2♠ 15 and 10♦ 16 while played from hand, all three worth table value once trailed, and played cards using their in-hand value even in builds.

## Rules notes and clarifications

- **In-hand vs table values.** A played card always counts its in-hand value (ace 14, 2♠ 15, 10♦ 16) for the whole play: capturing, starting a build, adding a group, or raising. Loose table cards always count their table value (ace 1, 2♠ 2, 10♦ 10, J 11, Q 12, K 13). A played ace therefore cannot be used as a 1 in a build and cannot take a lone table ace; it becomes a 1 only when trailed.
- **Rule 5.1 ownership and folding (raise).** Only a single build owned by the *opponent* can be raised: increasing the value of your own build is illegal, no matter what card you hold for the new total. A single build raised by a played card may fold in loose groups equal to the new value and at most one existing *single* build of the new value that you do not own. A multiple build can never be raised or folded in, your own build can never be folded in, a multiple build's value can never change, and at most one build can be folded per play. A raise with no folded extras stays single; the raised value cannot exceed 16. Adding a matching group at the *same* value to any build, including your own, remains legal and makes it multiple.
- **Rule 5.2 helpers (add a group).** Only the played card and loose table cards may be used, never a second build. The played card counts its in-hand value.
- **Reservation timing.** The requirement is checked after every play, including captures and new builds that use up a matching card you were relying on.
- **Residue.** Awarded at hand end only, and never scored as a sweep.

## Project structure

```
.github/workflows/deploy.yml  GitHub Actions: verify, build and deploy dist/ to Pages
index.html               App shell, PWA/manifest meta tags and Vite entry point
vite.config.ts           Vite/Vitest config, Pages base resolution, service-worker generator
biome.json, tsconfig.json  Lint rules and strict TypeScript settings
package.json             Scripts (dev, lint, test, build, verify) and dependencies
public/cards/            53 card SVGs (52 faces + back.svg) and LICENSE.txt
public/fonts/            Self-hosted Mali woff2 files and OFL.txt
public/icons/            PWA icons (192, 512, maskable 512, apple-touch 180)
public/manifest.webmanifest  Installable web app manifest (relative URLs, any base path)
src/
  App.tsx                Entry component: loading state, then the board
  main.tsx, index.css    React bootstrap; Tailwind CSS v4 and table/felt styles
  game/                  Pure TypeScript rules, no React
    cards.ts             Deck, card ids, labels, asset names, values, SCORE_POINTS
    types.ts             Play, Build, tables, state, hand archives, summaries, constants
    partitions.ts        Subset-sum/partition helpers and best-first card ordering
    legal.ts             Capture/build/add/trail enumeration + validatePlay
    apply.ts             applyPlayCore: applies one validated play (pure, no log text)
    hand.ts              Deals, hand archives, finishHand, scoring, applyHandPlay, startNextHand
    labels.ts            Human-readable option and log descriptions
    history.ts           replayHand and reviewDetail: pure replay of archived hands for move history
    bot.ts               buildBotView, giftsOpponentBuild filter and the 1-ply heuristic chooseBotPlay
    game.ts              boardgame.io adapter: phases, moves, turn order, endIf
    testUtils.ts         Shared fixtures, seeded RNG and play keys for the Vitest suites
  ui/
    useGame.ts           Hook wrapping a local boardgame.io client, with auto-save/restore
    persistence.ts       Versioned localStorage save/load helpers and boardgame.io SYNC restore
    sound.ts             Synthesized Web Audio cues, guarded vibration and separate sound prefs
    Board.tsx            Table, hand, chooser, drag-and-drop, shortcuts, history/sound wiring, bot timer
    MetaLine.tsx         Dealer badge, pile/sweeps line and bot thinking indicator
    TablePieces.tsx      Loose table cards and build placards (with drop targets)
    OptionButton.tsx     One action button in the legal-play chooser (touch arm/commit, key hints)
    HandRow.tsx          The player's hand cards, selection frames, drag source and key badges
    CardView.tsx         PlayingCard and CardBack
    Dialog.tsx           Shared modal shell for the dialogs
    ControlsDialog.tsx   Compact controls and gestures cheat sheet (?)
    HistoryDialog.tsx    Completed-hand log drawer with read-only full-board play replay
    NewGameDialog.tsx    "Start a new game?" confirmation guard
    RulesDialog.tsx      Full rules text
    SummaryDialog.tsx    Per-hand score table, match result and read-only archived-hand recap
```

### How it works

- **Rules core.** `src/game/` has no React dependency. `partitions.ts` holds the subset-sum and partition helpers; `legal.ts` exports `validatePlay`, the exact `generateLegalPlays` and the bounded `generateLegalPlaysLimited`, which are the single source of truth for both the UI chooser and the bot. Runtime callers use the limited version: it returns every play on ordinary positions but caps each category per card on crowded tables, listing the strongest options first (ordered by a points/spades/cards heuristic) and flagging the result as truncated. `apply.ts` applies a validated play to the cards, table, piles and sweeps and returns `{ core, swept }`; `hand.ts` layers on dealing, hand completion, scoring, log wording and the boardgame.io moves.
- **Shared helpers.** Value/scoring rules live in one place each: `handValue`/`tableValue`, scoring constants (`SCORE_POINTS`) and card points in `cards.ts`; build totals and "is this build multiple?" in `buildTotal`/`isMultipleBuild`; residue scoring in `scoreHandWithResidue`, shared by the hand finish and the bot's end-of-hand evaluation. The bot derives how many cards share each hand value from the deck itself, so value changes carry through automatically.
- **boardgame.io adapter.** `game.ts` is deliberately thin. It defines two phases: `play` (one `play` move per turn, ordered by `playOrder`) and `handOver` (where `nextHand` rotates the dealer and starts a fresh hand). A game-level `endIf` ends the match once `winner` is set at 21+.
- **Bot candidate filter.** `giftsOpponentBuild` in `bot.ts` rejects a rule-5.2 add at the current value onto an opponent-owned build, and any new build whose value matches an opponent-owned build (the opponent started it, so by reservation they hold that value and move next). Raises stay allowed; if the filtered candidate list is ever empty the bot falls back to the full legal list so it can never get stuck. The bot still sees only `BotView` and stays fair.
- **Client.** The local boardgame.io client is created without a `playerID`, so moves are attributed to whoever's turn it is: seat 0 is always you, seat 1 is the bot.
- **Auto-save.** `useGame.ts` subscribes to the client and saves a compact snapshot (no undo/redo history or transient client fields) to `localStorage` after every update. On startup `persistence.ts` validates the snapshot (including the hand archives) and discards corrupt or stale saves; choosing **Continue** loads it into a fresh client through boardgame.io's internal `SYNC` action (the same one its debug Save/Restore uses), so later moves continue from the saved table. Private browsing or a full storage quota simply falls back to an unsaved in-memory match. Save version 2 (`casino-cards:match:v2`) adds `handArchive`.
- **Move history and replay.** `hand.ts` archives each hand at deal time: the full shuffled deal order, the dealer, the starting match score, every move record and, once scored, its `HandSummary`. `replayHand` in `history.ts` rebuilds the exact state after every archived play with no stored snapshots, so `HistoryDialog` can show a read-only board for any completed hand's play (both hands face up, table, builds, piles, sweeps, scores) and highlight the cards that moved. History stays locked during an active hand; at hand-over or match end it opens from the header, the summary dialog or `H`. Summary dialogs reopen archived hands in a read-only recap mode.
- **Sound and haptics.** `sound.ts` synthesizes four short Web Audio cues with no asset files (band-passed noise flick, click-and-blip snap, three-note sweep chime, low invalid-tap tick), creating the AudioContext lazily on the first gesture and staying silent on initial mount or restore. The latest `G.lastAction` drives cues via `cueForAction` (bot plays are quieter; vibration fires only for your captures and sweeps through guarded `navigator.vibrate`). The header toggle and `M` flip one sound-and-vibration preference persisted separately under `casino-cards:prefs:v1`, so New game and match-save upgrades keep it.
- **Input and layout.** On screens narrower than 640px the table area is the only scrolling region: the player dock, stacked action sheet and hand stay pinned to the bottom of the dynamic viewport. Desktop keeps the fixed-height horizontal chooser and adds drag-and-drop: `pointermove` hit-tests table cards (via `data-loose-id` / `data-build-id`) and resolves the first legal action touching the hovered target; dropping on empty table space trails, or opens the options when trailing is barred. Using the keyboard switches on subtle `1`–`4`, `Enter` and `Esc` keycaps, and any pointer input hides them again; `?` toggles `ControlsDialog`, `H` toggles completed-hand history when available, and `M` mutes sound. **New game** opens `NewGameDialog` once a match has progress (or reaches hand-over), keeping "Keep playing" focused by default.
- **PWA and offline.** `public/manifest.webmanifest` uses relative `start_url`, `scope` and icon paths so it works at `/` or a project subpath. The `serviceWorkerPlugin` in `vite.config.ts` runs on production builds: it scans `dist/` and writes `dist/sw.js` with that build's complete precache list (HTML, hashed assets, all cards, fonts, icons and manifest), then `main.tsx` registers `${BASE_URL}sw.js` only in production. The worker serves navigations network-first with a cached-shell fallback and all other same-origin requests cache-first (`ignoreVary`, because static hosts such as Vite preview send `Vary: Origin`), cleaning up only caches with its own `casino-cards-` prefix on activate. Development never registers a service worker.
- **Bot turn.** When boardgame.io reports that seat 1 is active, `Board.tsx` builds a view with `buildBotView`, checks how many legal plays exist, waits a paced delay (about 220 ms for a forced move, 600–950 ms in open positions, 40 ms with `?fast`), chooses a play with `chooseBotPlay` (reusing the only legal play when there is just one) and submits it through `client.moves.play`. A small shuffling-card indicator plays in the opponent strip while it waits, and is disabled under `prefers-reduced-motion`.

## Testing

```bash
npm test
```

Vitest runs the suites in a few seconds:

- `src/game/cards.test.ts` — deck, Royal hand/table values, scoring constants, card points, asset names and hand-value multiplicities.
- `src/game/legal.test.ts` - captures including 14-, 15- and 16-groups, builds where the played card keeps its in-hand value, adds and raises up to the 16 ceiling (including the rule 5.1 restrictions: no raising your own build and no folding one of your own builds in), 15/16-build reservations, trailing, bounded generation on crowded tables and a legal, fast bot answer there.
- `src/game/hand.test.ts` — hand scoring, residue, the 21-point match rule, dealing and hand flow.
- `src/game/labels.test.ts` — chooser and action-log wording.
- `src/game/history.test.ts` — hand archive recording across deals and hands, `replayHand` matching the live state after every move, and review details for captures, builds, adds, raises and trails.
- `src/game/bot.test.ts` — bot basics, the fairness of `buildBotView`, and the opponent-build gift filter (same-value adds, same-value new builds, raises and own builds still allowed).
- `src/game/flow.test.ts` — complete matches to 21 through the real boardgame.io client using random legal moves, over 8 seeds.
- `src/game/botflow.test.ts` — full bot-vs-random matches (bot wins at least 9 of 12) and bot-vs-bot matches (3 seeds) without dead ends.
- `src/game/exhaustive.test.ts` — cross-checks `generateLegalPlays`, `validatePlay` and `applyPlayCore` against an independent brute-force Royal Casino reference over thousands of random positions (captures, builds, adds and trails), plus targeted tamper and hand-built rule-branch scenarios.
- `src/ui/persistence.test.ts` — auto-save round-trip (including hand archives), corrupt/stale save cleanup, storage-failure fallback, and restoring a snapshot into a real boardgame.io client and continuing the match.
- `src/ui/sound.test.ts` — sound-preference persistence and fallback, plus the action-to-cue mapping.

`npm run verify` runs lint, the production build/type-check and all tests in one go.

## Changing the rules

Rule knowledge is deliberately centralised; if you change a value or scoring rule, update these in step:

1. `cards.ts` — `handValue`, `tableValue`, `cardPoints`, `SCORE_POINTS` (and the asset mapping if a card id changes).
2. `partitions.ts` / `legal.ts` — partition helpers, `validatePlay` and the legal-play generator must agree.
3. `apply.ts` — table, hand, pile and sweep effects of a play.
4. `hand.ts` — dealing, residue (`scoreHandWithResidue`), hand scoring, match end and the hand-over phase.
5. `labels.ts` — option and log wording.
6. `bot.ts` — heuristic weights and value-dependent assumptions (card multiplicities are derived from the deck).
7. Persistence — if the saved shape of `CassinoState` changes, bump `SAVE_VERSION` (and the versioned `SAVE_KEY`) in `ui/persistence.ts` so old snapshots are discarded.
8. Tests — update the independent reference in `exhaustive.test.ts` as well as the focused suites, then run `npm run verify`.
9. Player-facing text — `RulesDialog.tsx` and this README.

## Bot notes

- The bot is a deterministic 1-ply heuristic: it generates legal candidate plays (every legal play on ordinary tables, the strongest bounded set on crowded ones), simulates each, and scores the resulting position. On the final play of a hand it uses the exact `scoreHandWithResidue` result.
- Its evaluation values banked cards and sweeps, discounts loose table cards likely to be taken by the opponent, and weighs its own builds against the probability the opponent can steal them.
- `buildBotView` exposes only the bot's own hand plus public information (table, both captured piles, sweeps, deck size and opponent hand size). The steal probability is a hypergeometric estimate from the unseen cards.
- boardgame.io's built-in MCTS bot is intentionally not used because it can see hidden cards.
- There is a single difficulty level. The bot runs in the browser: it waits 600–950 ms in open positions, about 220 ms when only one legal play exists, and 40 ms with `?fast`.

## Assets and license

- Card art is the public-domain **"Vector Playing Cards" v1.3** SVG deck by Byron Knoll, in `public/cards/` (52 faces plus `back.svg`).
- Files were renamed to `<rank><suit>.svg` (tens use `T`, for example `TD.svg`), face cards use the illustrated versions, and every file was size-optimized with SVGO. `back.svg` comes from the MattCain/svg-playing-cards mirror.
- Full provenance, checksums and the MIT notice for the back.svg repository are in [`public/cards/LICENSE.txt`](public/cards/LICENSE.txt).
- Hand-lettered headings, buttons and labels use **Mali** by The Mali Project Authors (Cadson Demak), free under the SIL Open Font License 1.1. It is self-hosted in `public/fonts/` (`mali-400.woff2`, `mali-700.woff2`) with the license in [`public/fonts/OFL.txt`](public/fonts/OFL.txt), so the game needs no font CDN.
- No license file is included for this project's own source code.

## Known limitations and roadmap

- **Local single-player only.** No online multiplayer, accounts or server; the boardgame.io client runs entirely in the browser.
- **Local auto-save only.** The current match is saved in this browser's `localStorage` and restored after a reload; there is no cross-device or cloud sync, and clearing site data starts fresh.
- **`npm audit` advisories.** `npm audit` reports advisories in boardgame.io's transitive server-side dependencies (koa, socket.io, ws, svelte and others). This app only uses boardgame.io's local client in the browser and never runs those server components.
- **Scope.** Two players only, a standard French-suited deck, no rule variants, and one bot difficulty.
- **Layout.** Designed desktop-first; on phones (<640px) the action sheet and hand are pinned to the bottom with the table scrolling above them, while small landscape phones (≥640px wide) still use the desktop layout and scroll the page.
- **Offline scope.** The PWA works offline after one complete online visit (the service worker precaches the build on install). A hard refresh before the worker has installed, or clearing site data, needs the network again; there is no background sync.
- **Sound and vibration.** Cues need the first user gesture to unlock Web Audio, and haptics rely on `navigator.vibrate`, which some browsers (notably iOS Safari) do not support; vibration silently does nothing there. Move history is intentionally only available once a hand has finished.
- **Possible next steps.** Online play via a boardgame.io server or Colyseus, stronger bots and difficulty levels, options for variants, and reusing the pure rules modules in the planned deckbuilder.
