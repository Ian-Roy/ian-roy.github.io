# Escape from Circle Lake

A gust drops the picnic bell’s ribbon in the middle of Circle Lake. Row out to fetch it and race Moss, the bell-ringer, in a game of shore tag. Moss runs around the bank and can tag the boat as it lands. Reach a patch of sand first and the explorer can jump out and outrun him. Each escape ends with a replayable victory scene.

The game is a static site with no account or backend. From the repository root, run `python3 -m http.server 8765` and open `http://localhost:8765/circle-lake/`. The checked-in `app.js` includes D3, so visitors and GitHub Pages do not need a build step. Google Fonts is optional; local fallbacks are provided.

## Chapters and controls

All six chapters are available from the start. Each opens with a short introduction and an optional story. **How to play** introduces rowing, the tools, and the journal. On phones, use **Chapters** and **Tools** at the top. On larger screens, both stay in the sidebar. Players can retry without a limit. The monster starts at a random point on the shore on each attempt.

| Chapter | Monster speed | Boat |
| --- | --- | --- |
| 1 | 2× | Straight from the center |
| 2 | 3× | Straight from the center |
| 3 | 3.25× | Straight from the center; the journal explains why escape is impossible under these rules |
| 4 | 3.25× | Free steering |
| 5 | 4× | Free steering |
| 6 | Starts at 4× | Free steering; each win moves the next speed halfway toward 1 + π |

In chapters 1–3, select a shore point and press **Start rowing**. To aim with a keyboard, focus the lake and use the left and right arrow keys. Pressing Start before choosing a point displays a reminder.

In chapters 4–6, start rowing and steer with the arrow keys or drag the touch joystick. The joystick sits below the lake in portrait and beside it in landscape. Let go to stop rowing. **More steering** has on-screen direction buttons, and Settings lets you put the joystick under either thumb.

The steering controls also offer a fixed heading (0° up, 90° right, 180° down, 270° left) and clockwise or counterclockwise circles at the boat's current radius. Move away from the center before choosing a circle. **Stop oars**, another steering input, or pausing cancels a fixed heading or circle.

Chapter 6 saves the highest speed the player has beaten there. A loss leaves the next challenge speed unchanged. Speeds approach 1 + π from below; floating-point precision eventually limits further increases. The target is a challenge goal, not a claim about the global pursuit limit. See [MATHEMATICS.md](MATHEMATICS.md) for the model and its limits.

## Explorer’s tools

Trace and Replay are unlocked from the start, as is Plan route in chapters 4–6. The **How to use the tools** section explains each tool and how to circle. Circle buttons appear once you start rowing in steering chapters. Open **More steering → Set heading** to enter an exact direction. The other four tools unlock through short, retryable multiple-choice activities. Completing an activity unlocks and activates its tool. Select an unlocked tool to turn it on or off; unlocks persist independently of the active selection and chapter completion.

- **Trace** shows the travelers' paths. During free steering, the live trace shows the most recent 240 simulation steps; Replay retains the full recorded trip.
- **Ruler** compares the boat's direct distance with the monster's shore distance.
- **Compass** marks the shore point opposite the monster and the diameter through the center.
- **Safe shore** marks direct dashes with a solid green band outside the bank. Dotted red marks the remaining shore. The compass star sits beyond this band, while the rust-colored trace follows the actual bank. In free steering, green means an immediate straight, full-speed dash wins even against a monster heading directly to that destination. Red means this test gives no guarantee; another route may still succeed. The display samples the shore, so very narrow regions can be missed.
- **Circles** shows the ring where lap times match. Open **Compare circles** to draw and adjust a second loop. Being inside the critical circle gives the boat greater maximum angular speed, not an automatic win.
- **Replay** plays or scrubs through an attempt and can compare it with the previous one. It retains at most the two latest attempts in the current chapter and resets on reload or chapter change.
- **Plan route** is optional and available only in chapters 4–6. Turn it on before starting, then tap points on the lake in the order to visit them; coordinates can also be entered. Undo or clear points before rowing. The boat follows the plan until it finishes or manual steering takes over. Turning the tool off, starting a new attempt, or changing chapters clears the plan.

## The journal

The Ruler starts with a measuring cord. An optional foldout shows how bending one radius of cord along the bank marks a one-radian turn at the middle. Players can lay successive cords on a diagram in the journal, even if they skip the tool. The shore investigation revisits the cord after the player has seen half the shore unroll and met π.

The **Journal** opens each available investigation directly. After two consecutive tags in one chapter, the game offers an optional clue next to the race controls. Chapters 1 and 2 suggest Ruler and Compass. Chapter 3 offers the shore map. **Open shore map** stays available at the lake after you dismiss the clue, retry, or return later. The final page of that investigation completes chapter 3. Chapters 4 and 5 offer a comparison of two small loops, with a separate sand map for players who want to study the exits. An uninterrupted run of wins through chapter 4 leaves that discovery for chapter 5. An abandoned start leaves the streak alone, and an escape clears it for that chapter.

A chapter 5 win offers the measured comparison of a radial dash and a tangent. Chapter 6 suggests Circles after two tags. Players can read the five-page record-board proof in chapter 6 and are invited to it after an escape. It derives the radial-dash limit and explains why halving the remaining speed gap always leaves a positive gap in the ideal sequence.

## Progress and settings

Chapter completion, the selected chapter, unlocked tools, each chapter’s tag streak (up to two), the loop discovery, chapter 6’s best winning speed, and joystick handedness are saved in local storage under `circle-lake-progress-v1`. Chapter 3 is marked complete by reaching the final page of its π investigation; the other chapters are completed by escaping. Attempts, planned routes, and replay history are kept in memory only. Clearing site data removes saved progress; if storage is unavailable, the game remains playable without saving.

Settings includes an **Unlock all tools** testing shortcut. It does not mark chapters complete.

## Development

The simulation is in `src/model.ts`, geometry helpers are in `src/tools.ts` and `src/shore-trace.ts`, and rendering and interactions are in `src/app.ts`. Chapter prose lives in `src/story.ts`. Tool lessons, journal pages and their diagrams live in `src/field-guide.ts`.

```sh
npm ci
npm run build
npm test
```

`npm run build` type-checks and bundles the TypeScript into the checked-in `app.js`, then fingerprints the JavaScript and CSS URLs in `index.html`. Rebuild after changing either asset and include the generated files with the source changes. Tests require Node 22.18 or newer for TypeScript type stripping.

For the browser playthrough, serve the repository as described above, start Chromium with remote debugging on port 9222, and run `node tests/browser.mjs`. See [AGENTS.md](AGENTS.md) and [DESIGN.md](DESIGN.md) for project guidance and design intent.
