# Tetris Game — Bug Audit Report

## Audit scope and method

This audit reviewed the complete repository as provided: `index.html`, `script.js`, `style.css`, the four bundled audio files, and the background image. The application is a static, dependency-free HTML/CSS/JavaScript canvas game; there is no package manifest, build step, framework, or test suite.

Validation was performed without changing game source code in Chromium using the local `index.html` file:

- Desktop layout: 1024 × 768 viewport.
- Mobile portrait layout: 390 × 844 viewport.
- Mobile landscape layout: 844 × 390 viewport.
- Keyboard interaction: ArrowDown while the game is running.
- Source-path analysis of lifecycle, state, collision, rotation, line clearing, scoring, and input handling.

## Findings summary

| ID | Category | Severity | Priority | Platform |
| --- | --- | --- | --- | --- |
| BUG-001 | Game lifecycle / performance | High | P1 | Both |
| BUG-002 | Controls | Medium | P1 | PC |
| BUG-003 | Input repeat | Medium | P1 | PC |
| BUG-004 | Mobile controls | High | P1 | Mobile |
| BUG-005 | Responsive layout | High | P1 | Both |
| BUG-006 | Restart / pause UX | High | P1 | Both |
| BUG-007 | Console / asset loading | Low | P3 | Both |
| BUG-008 | Preview rendering performance | Low | P3 | Both |
| BUG-009 | Spawn distribution | Low | P3 | Both |

## Detailed findings

### BUG-001 — Repeated Play Game clicks start concurrent game loops

- **Category:** Game lifecycle / performance
- **Affected file and line:** `script.js:540` through `script.js:560`, invoked by `script.js:565`
- **Description:** Every click calls `main()` again. Each invocation creates independent state, installs two additional window-level keyboard listeners, and starts an unbounded `requestAnimationFrame` loop. None of these are cancelled and the Play Game button remains enabled.
- **Steps to reproduce:**
  1. Open the game.
  2. Select **Play Game** two or more times.
  3. Use a movement key and observe the board over several frames.
- **Expected behavior:** A game should have one active state, one input handler pair, and one animation loop. Starting an active game should be prevented or should replace the prior game cleanly.
- **Actual behavior:** Multiple states update and render in alternating animation callbacks. Input is handled once per listener, and CPU/audio work grows with each click. The visual result can flicker or appear to progress unpredictably.
- **Severity:** High
- **Priority:** P1
- **Platform:** Both
- **Suggested solution:** Track the active animation-frame ID and game state; disable or change the start button while running, and cancel/replace the existing loop and listeners before any new game starts.

### BUG-002 — Arrow controls also scroll the page

- **Category:** Controls / UI
- **Affected file and line:** `script.js:333` through `script.js:350`
- **Description:** Keyboard handlers register movement but do not call `preventDefault()` for arrow keys. The browser therefore processes its native scrolling action as well as the game action.
- **Steps to reproduce:**
  1. Start a game in a 1024 × 768 desktop viewport.
  2. Ensure the page is scrolled to the top.
  3. Press ArrowDown.
- **Expected behavior:** The key should move the active piece only.
- **Actual behavior:** The game receives the input and Chromium also scrolls the document. The audit recorded a 36 px page scroll after one ArrowDown press; the document is 828 px tall in a 768 px viewport.
- **Severity:** Medium
- **Priority:** P1
- **Platform:** PC
- **Suggested solution:** Suppress the browser default for recognized game keys while a game is active, without suppressing unrelated keys.

### BUG-003 — Held keys do not continue repeating after the first repeat

- **Category:** Controls
- **Affected file and line:** `script.js:305` through `script.js:331`
- **Description:** In `INPUT_STATE_REPEATING`, `HandaleInputs()` calculates `shouldRepeat` but never returns it. Its result is therefore `undefined` (falsy) for every frame after the first repeat transition.
- **Steps to reproduce:**
  1. Start a game.
  2. Hold ArrowLeft, ArrowRight, or ArrowDown for longer than 400 ms.
  3. Keep holding the key.
- **Expected behavior:** After the delay, the piece should continue to move at the configured repeat interval until key release.
- **Actual behavior:** The input fires immediately, then at most once when the 400 ms charging threshold is crossed; subsequent 5 ms repeat checks do not trigger movement.
- **Severity:** Medium
- **Priority:** P1
- **Platform:** PC
- **Suggested solution:** Return the repeat decision in the repeating branch and verify the intended repeat rate with automated input tests.

### BUG-004 — No touch controls are implemented

- **Category:** Mobile controls
- **Affected file and line:** `index.html:12` through `index.html:23`; `script.js:29` through `script.js:36`; `script.js:333` through `script.js:350`
- **Description:** The UI exposes only a Play Game button and the input layer listens only for `keydown` and `keyup`. There are no touch, pointer, swipe, or on-screen movement/rotation controls.
- **Steps to reproduce:**
  1. Open the game on a touch-only mobile device.
  2. Start the game.
  3. Attempt to move, rotate, soft-drop, or hard-drop a piece using the screen.
- **Expected behavior:** Mobile players should have a supported method to control every game action.
- **Actual behavior:** After starting, the player cannot control the pieces on a touch-only device.
- **Severity:** High
- **Priority:** P1
- **Platform:** Mobile
- **Suggested solution:** Define and implement an accessible mobile input scheme (on-screen buttons and/or documented swipe/tap gestures) with equivalent game actions.

### BUG-005 — Fixed-size game layout clips and overflows on common viewports

- **Category:** Responsive layout / UI
- **Affected file and line:** `script.js:11` through `script.js:16`, `script.js:110` through `script.js:111`, `style.css:7` through `style.css:18`, `style.css:21` through `style.css:29`, `style.css:48` through `style.css:54`
- **Description:** The game board is fixed at 400 × 800 canvas pixels (410 × 810 including the border), while the flex container has no responsive direction, scaling, wrapping, or overflow strategy. The body is vertically centered at a fixed `100vh` height.
- **Steps to reproduce:**
  1. Start the game at 1024 × 768.
  2. Repeat at 390 × 844 (mobile portrait) and 844 × 390 (mobile landscape).
- **Expected behavior:** The full board, score, preview, and play controls should remain visible and usable without horizontal clipping or vertically off-screen content.
- **Actual behavior:**
  - At 1024 × 768, the document is 828 px tall, so the page scrolls even before browser keyboard scrolling is considered.
  - At 390 × 844, the document is 508 px wide and 866 px tall. The container begins at x = -132.5 px; the board begins at x = -112.5 px and the sidebar extends beyond the right edge.
  - At 844 × 390, the board spans y = -250 px to y = 560 px, so both the title/top and the lower board area are inaccessible without scrolling.
- **Severity:** High
- **Priority:** P1
- **Platform:** Both (especially Mobile)
- **Suggested solution:** Use responsive sizing and layout breakpoints: constrain the board to available viewport space, stack/reflow the sidebar for narrow screens, and avoid a fixed-height centered body for content taller than the viewport.

### BUG-006 — No pause or active-game restart path exists

- **Category:** Game state / UI
- **Affected file and line:** `index.html:21`; `script.js:29` through `script.js:36`; `script.js:527` through `script.js:537`
- **Description:** The game has no paused state, pause/resume control, or restart control during active play. The `r` input is only evaluated when `state.gameOver` is already true. Pressing Play Game as a workaround triggers BUG-001 rather than restarting safely.
- **Steps to reproduce:**
  1. Start a game.
  2. Try to pause or restart before game over.
  3. Press `r`, then try Play Game again.
- **Expected behavior:** Players should be able to pause/resume and intentionally restart an in-progress game without creating concurrent game instances.
- **Actual behavior:** `r` has no effect during play; no pause/resume option exists; Play Game starts another loop.
- **Severity:** High
- **Priority:** P1
- **Platform:** Both
- **Suggested solution:** Add explicit running/paused states and controls, and make restart reset the existing state rather than invoking another `main()` lifecycle.

### BUG-007 — A nonexistent audio URL produces a console load error

- **Category:** Console / asset loading
- **Affected file and line:** `script.js:43`
- **Description:** `Sound.playGameSound` constructs an audio resource at `sound/PlayGameSound` without the `.mp3` extension. The repository contains `sound/PlayGameSound.mp3`, not the referenced path. Loading the page produced a browser `Failed to load resource: net::ERR_UNEXPECTED` console error.
- **Steps to reproduce:**
  1. Open `index.html` in Chromium.
  2. Inspect browser console events or network failures.
- **Expected behavior:** All declared local asset URLs should resolve without console errors.
- **Actual behavior:** The extensionless audio URL fails to load. The object is also unused, so it adds failure noise without functionality.
- **Severity:** Low
- **Priority:** P3
- **Platform:** Both
- **Suggested solution:** Correct or remove the unused audio declaration, and handle rejected audio playback promises where appropriate.

### BUG-008 — Preview-canvas clearing draws far outside its canvas

- **Category:** Performance
- **Affected file and line:** `script.js:217` through `script.js:218`
- **Description:** The next-piece canvas is 160 × 160 (`NEXT_PIECE_SIZE`), but each animation frame attempts to clear a 400 × 800 rectangle using main-board dimensions.
- **Steps to reproduce:**
  1. Start a game.
  2. Inspect `Rander()` and the `next-piece` canvas dimensions.
- **Expected behavior:** The preview canvas should clear only its own bounds.
- **Actual behavior:** The rendering context clips the oversized operation, preserving visual output but doing unnecessary work every frame.
- **Severity:** Low
- **Priority:** P3
- **Platform:** Both
- **Suggested solution:** Clear the preview using its own width and height (or the preview-size constant) and include a rendering-boundary test.

### BUG-009 — Piece spawn columns are incorrectly restricted for smaller pieces

- **Category:** Random generation / gameplay
- **Affected file and line:** `script.js:155` through `script.js:165`
- **Description:** The X spawn range for every piece is calculated from `SHAPES[0].length`, which is the four-column I-piece matrix. Three-column pieces can safely spawn at x = 7 and the two-column O-piece at x = 8, but they are restricted to x = 0 through x = 6.
- **Steps to reproduce:**
  1. Start many games and record initial X positions for J/L/S/T/Z and O pieces.
  2. Compare the values with their matrix widths and the 10-column board.
- **Expected behavior:** Each tetromino should be drawn from all valid spawn columns for its own width, or deliberately use a documented centered spawn rule.
- **Actual behavior:** All pieces use the I-piece range, reducing spawn variety and excluding valid right-side positions for smaller shapes.
- **Severity:** Low
- **Priority:** P3
- **Platform:** Both
- **Suggested solution:** Calculate the range from the selected shape's dimensions (or define explicit spawn coordinates per tetromino).

## Areas reviewed with no confirmed defect

- Collision checks reject solid cells beyond the side and bottom boundaries and reject occupied settled cells (`script.js:266` through `script.js:300`).
- Rotation is rejected when the rotated matrix does not fit, preventing an overlap or out-of-bounds rotation (`script.js:499` through `script.js:516`). This implementation has no wall-kick behavior, but that is a gameplay rule choice rather than a confirmed defect.
- The line-compaction algorithm correctly counts contiguous and separated full rows in source-path analysis (`script.js:402` through `script.js:424`).
- Score display updates from the current cleared-line total every frame, and persisted high-score loading works for a numeric saved value (`script.js:250` through `script.js:251`, `script.js:545` through `script.js:548`). No scoring formula was specified, so the one-point-per-line rule is not classified as a bug.

## Test limitations

- No automated test suite, device farm, or browser compatibility matrix is present in the repository.
- The audit directly exercised Chromium only. Cross-browser observations are source-based where browser-specific testing was not available.
- The static project does not expose internal state for black-box assertions; line-clear and game-over paths were therefore additionally validated by code-path analysis without altering source files.

## Resolution update

All nine audited findings were fixed. The original issue, implementation, changed files, and verification are recorded below.

| Bug ID | Original issue | Fix implemented | Files changed | Testing performed | Final status |
| --- | --- | --- | --- | --- | --- |
| BUG-001 | Repeated Play Game clicks created concurrent animation loops and duplicate keyboard listeners. | A single managed `requestAnimationFrame` ID is now used. Starting a new game cancels any existing frame, clears held input, and resets the same managed state. Listeners are bound once at initialization. | `script.js`, `index.html` | Repeated start/restart flows; lifecycle code review. | Fixed |
| BUG-002 | Arrow controls also scrolled the browser page. | Recognized game keys call `preventDefault()` only while a game is active. | `script.js` | ArrowDown was tested from scroll position zero on desktop and mobile; final scroll position remained zero. | Fixed |
| BUG-003 | Held movement keys stopped after the first repeat. | Input uses a held-key map with an initial repeat delay and a stable repeat interval; keyup removes the held action. | `script.js` | Held ArrowLeft was exercised for 500 ms; repeat handling and key release were verified. | Fixed |
| BUG-004 | Touch-only players had no game controls. | Added pointer/touch-safe Left, Right, Down, Rotate, and Drop buttons, including hold-to-repeat movement. | `index.html`, `style.css`, `script.js` | All five controls were clicked at 390 x 844; no page scroll or runtime interruption occurred. | Fixed |
| BUG-005 | The fixed board clipped or overflowed common desktop and mobile viewports. | Added responsive grid layouts and viewport-constrained canvas scaling, with portrait and short-landscape rules. | `style.css`, `index.html` | Checked 1920 x 1080, 1366 x 768, 1024 x 768, 390 x 844, 360 x 800, 768 x 1024, and 844 x 390. Every final document size matched its viewport. | Fixed |
| BUG-006 | There was no safe pause/resume or active-game restart. | Added Pause/Resume and Restart controls, `p`/`P` toggle support, active-game `r`/`R` restart, paused rendering, and state resets for board, score, lines, level, and input. | `index.html`, `script.js`, `style.css` | Pause, resume, keyboard restart, and control state were exercised in Chromium. | Fixed |
| BUG-007 | An extensionless audio URL caused a missing-resource console error. | Removed the invalid duplicate audio declaration; the valid `.mp3` start sound is used and audio promise rejections are handled safely. | `script.js` | Asset paths were checked against the bundled sound files and game start was exercised. | Fixed |
| BUG-008 | The preview canvas was cleared with main-board dimensions each frame. | Preview rendering now clears with `previewCanvas.width` and `previewCanvas.height`. | `script.js` | Source-path and running preview render verification. | Fixed |
| BUG-009 | All pieces used the I-piece spawn range. | Spawn X range now derives from the selected shape width. | `script.js` | 2,000 generated pieces per tetromino: observed ranges I 0-6, three-wide pieces 0-7, and O 0-8. | Fixed |

## Post-fix verification summary

- **Gameplay:** Collision boundaries, rotation fit checks, line compaction, spawn ranges, score, lines, and level state were tested through deterministic browser-side game-state checks. Two complete rows cleared correctly; I-piece collision allowed x=6 and rejected x=7.
- **Controls:** Keyboard movement, held-key repeat, hard drop, touch controls, pause/resume, and restart were exercised. Inputs do not modify a paused game.
- **Desktop layout:** No overflow at 1920 x 1080, 1366 x 768, or 1024 x 768.
- **Mobile/tablet layout:** No overflow at 390 x 844, 360 x 800, 768 x 1024, or 844 x 390. Mobile touch targets are 44 px high in portrait.
- **Performance/lifecycle:** There is one managed animation-frame loop and one set of input listeners. Preview rendering uses its own bounds.
