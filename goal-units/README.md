# Goal Units!

A client-side, illustrated fraction story at `/goal-units/`. No build step, backend, accounts, or audio. D3 v7 is loaded from the pinned CDN URL in `index.html`; the artwork is local SVG code.

## Preview

From the repository root:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Open `http://127.0.0.1:8765/goal-units/`. Use an HTTP server rather than opening the HTML file directly, because the app uses JavaScript modules.

Touch the illustrations or use Tab and Enter/Space. “Show clues” outlines the active objects. Arrow keys and background swipes turn pages; hashes support direct links and browser history. “Pause motion” stops ambient movement and makes subsequent mathematical transformations immediate. System reduced-motion preferences are respected. No essential interaction depends on discovering a surprise.

## Editing

- `content.js`: all page prose, hints, descriptions, and scoring amounts.
- `app.js`: page scenes, interactions, grouped-piece animation, and navigation.
- `art.js`: reusable team characters, helmets, footballs, fans, and score icons.
- `model.js`: fraction naming and composition rules.
- `puzzle-model.js`: pure combination, partner-rule, and removal logic.
- `puzzles.js` / `puzzles.css`: D3 puzzle boards, direct editing, feedback, and the solution gallery.
- `styles.css`: responsive book layout, focus cues, and ambient motion.
- `EDITORIAL.md`: teaching decisions, simplifications, and source references.

The whole keeps the same size throughout the book. It begins undivided. A field goal first splits it into two and names a half, then the same strip becomes a six-box ruler with that half visibly grouped as three sixths. A safety follows the same sequence for one third and two sixths. From then on, every puzzle keeps the common six-box ruler; larger outlines preserve halves and thirds as meaningful groups instead of replacing them with notation. Two-whole scenes stack equal full-sized strips.

The story uses Goal Units until the final conversion page. The collections compare scoring amounts; they do not imply that extra kicks can happen independently of touchdowns. Illustrated plays restart when revisited. Puzzle attempts, saved final-puzzle combinations, and optional discoveries are remembered for the current browser session, without local storage or tracking; reloading starts a fresh session.

## Score-piece puzzles

The free-mix puzzles build one whole, one and one third, and one and two thirds. An intervening illustration revisits the touchdown plus extra kick. The next puzzle offers just touchdown and extra-kick pieces to practice a football-specific partner rule: add an extra kick immediately after a touchdown, with at most one star attached to each touchdown. The final hunt restores all four score choices. Earlier freely mixed sixths remain valid fraction arithmetic.

Tap a score piece to add it. Tap any placed piece to remove it; a visible minus cue identifies the removal action, and the entire tile is the target. Undo and Clear sit beside the chosen-piece workspace as secondary controls. In partner-rule puzzles, removing a touchdown also removes its attached star, while removing only the star leaves the touchdown.

An oversized addition briefly previews the excess using a rose outline and stripes, then restores the accepted attempt. All whole strips retain their size. With reduced motion, the preview remains static until the next input. Neither overshoots nor editing erase saved solutions.

The first hunt asks for all seven unordered score combinations making two Goal Units with the partner rule. An exact arrangement celebrates and saves itself in the next collection space; there is no separate check button. A duplicate identifies its existing collection card and clears only the current attempt after feedback. Saved cards survive page revisits.

The cover and ending also link to **Roll a Goal!**, a replayable final hunt. Its die chooses from 9⁄6 through 18⁄6, scales the D3 board, and computes the exact number of legal combinations for that target. A reroll is always available and starts a fresh collection. The upper bound is deliberate: 18⁄6 has 14 combinations, while the originally considered 60⁄6 has 220 and is not realistically collectable in this interface. The arithmetic and published research behind these choices are documented in `EDITORIAL.md`.

## Responsive and GitHub Pages behavior

The title and first short sentence appear initially; **More story** expands the remaining prose. Landscape places this compact reading column beside the interaction. Longer puzzles scroll inside their own frame. Translucent page-turn arrows remain visible at the book edges and become clearer after inactivity, hover, or keyboard focus. On narrow screens they straddle the frame edge so they do not cover the fraction controls. Portrait still works, but landscape is the primary optimized layout for this edition.

All imports and assets use relative paths, and navigation uses URL hashes, so `/goal-units/` can be served directly by GitHub Pages without rewrite rules or a build step. The repository homepage links to the book in its project index.

## Checks

Run the fraction and manuscript tests with Node:

```sh
node --test goal-units/tests/model.test.mjs goal-units/tests/puzzle-model.test.mjs
```

For browser checks, keep the preview server running and launch a separate local Chromium instance with remote debugging. Use a temporary browser profile, not your regular profile:

```sh
chromium --headless --remote-debugging-port=9222 --user-data-dir=/tmp/goal-units-test-profile about:blank
node goal-units/tests/browser.mjs
```

The browser test uses Node's built-in `fetch` and `WebSocket` (Node 22+), so no package installation is required. `BOOK_URL` and `CDP_URL` can override the defaults. The suite checks fraction quantities, the common sixths ruler, real pointer interactions, automatic puzzle scoring, all seven fixed-hunt solutions, random target counts and rerolling, replay, navigation/history, motion cancellation, small-screen hit targets, the 844×390 landscape layout, and accessible control names/keyboard reachability. It does not replace testing with children or a real screen reader.
