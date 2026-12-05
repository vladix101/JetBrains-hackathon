# MERGE CONFLICT — Phone specification (controller)

Part of [the main specification](../docs/SPEC.md). Read that first: Sections 2 (architecture), 3 (protocol), 4.2 (controls), 5 (data files) apply here.
Section numbers are shared across all spec files, so "Section 3" or "9.1" mean the main spec unless the number starts with 8.

---

**ASSUMPTION:** character portraits belong to the frontend asset tree (7.4, [frontend spec](../frontend/SPEC.md)). The phone loads them from the same server at `/display/assets/characters/<id>/portrait.png`.

## 8. Controller client (phone)

### 8.1 General

- Route `/play/`. Mobile-first, plain TypeScript. Works in mobile Chrome and Safari. Landscape is the primary orientation for the fight.
- Required behavior: `<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">`, `touch-action: none` on the controller surface, `overscroll-behavior: none`, `user-select: none`, `-webkit-touch-callout: none`, `contextmenu` prevented, no double-tap zoom. Use **Pointer Events** with multi-touch (thumb 1 on the stick, thumb 2 on buttons simultaneously).
- On load: read `?slot=` from the URL, generate/read `clientId`, connect to `/ws/controller`, send `hello`. Reconnect automatically with the same `clientId`; on reconnect the server restores the state. The exception is `error{code:"replaced"}` (the same `clientId` connected somewhere else, usually a second tab): the phone stays disconnected, or the two would keep kicking each other off. `Use here` reconnects and takes over. The close reason `replaced` counts the same as the error message.
- Heartbeat: a phone that slept or changed networks can hold a socket that looks open but delivers nothing, leaving a stale screen (for example "in line" after being promoted). While connected the phone sends `ping{auto:true}` every 2 s, and at once when the page becomes visible again. If one stays unanswered for 6 s (any message counts as an answer), the phone drops the socket, shows "Connecting…" and reconnects.
- Keep the screen awake with the `nosleep.js` package: it uses `navigator.wakeLock` where available (needs HTTPS, so works through a tunnel) and on plain HTTP (LAN mode) falls back to a hidden looping video, best effort. It is enabled on the first tap.
- Fullscreen: on touch devices the page asks for fullscreen on the first tap (browsers do not allow it on load), and again on the next tap if the user leaves it. Tapping a link does not trigger it. iPhone Safari has no page fullscreen; there it is fullscreen only when opened from the Home Screen.
- Haptics: `navigator.vibrate` where available (Android). Never rely on it.
- If the phone is in portrait during FIGHT, show a full-screen "Rotate your phone" overlay; the stick/buttons are disabled until landscape. Select/lobby/result screens work in both orientations.
- Styling is split so the design can be replaced without touching logic. `src/theme.css` holds the look (**TBD (design)**: currently a placeholder) and lists the class names, states and CSS variables available to it. `src/style.css` holds only the layout and behaviour the controls need. TypeScript sets no colors or fonts, except the fight controller's pixel art in `src/art/pad.ts`.

### 8.2 Screens

| Server state | Screen |
|---|---|
| connecting | "Connecting…" |
| `error.code = "replaced"` | "Opened somewhere else." and a `Use here` button (8.1) |
| `you.status = QUEUED` | "You're #N in line" with live position; promoted → vibration + "You're up! You are Player N" and an `I'm here` button (see below) |
| `you.status = IDLE` (kicked) | "Timed out. Scan the QR code again." |
| LOBBY (slot held) | "You are P1 — waiting for challenger…" |
| CHARACTER_SELECT | Carousel of the five characters with a `READY!` button (see 8.2.1). Shows the opponent's pick/lock state |
| ARENA_SELECT | One card per arena and a `READY!` button (see 8.2.3). Shows the opponent's pick/lock state |
| LOADING | `LOADING...`, the tip of the day and a progress bar (see 8.2.2), for `minMs` (7 s) |
| FIGHT | The controller (8.3) |
| RESULT | Arcade look like select: `YOU WIN!` / `YOU LOSE` in the color font, "Build successful" / "Build failed", a panel that says why (loser: `defeat` error, traits, message under "Why you lost"; winner: the winning character's `victory.title` and `victory.message` from `/api/characters` under "Why you won"), a funnel button (`funnel.label` → opens `funnel.url` in a new tab), the winner's `code` if present (tap to copy), a `Play again` button (sends `queue`) |

**ASSUMPTION:** `I'm here` button. A promoted phone has nothing to send while it waits in the lobby, so the server would drop it after `queueConfirmMs` (6.4). The button sends one `ping` without `auto`, which counts as a response. The heartbeat (8.1) does not count.

**ASSUMPTION:** the result screen stays up after the match. When the server frees the slot (`you.status = IDLE` without `reason: "idle_timeout"`), a phone that just finished a match keeps showing its result, so the funnel button, reward code and `Play again` stay reachable. It leaves the result when the player is queued, is promoted again or is kicked for idling.

#### 8.2.1 Character select

Design source: `temp-assets/CharacterSelectScene.ts`, a 1920×1080 Phaser prototype. The phone rebuilds that look in HTML/CSS, resized so text stays readable; it does not use Phaser.

- Header: `1P`/`2P` badge with the player tag, `SELECT YOUR IDE`, and the opponent's status and pick.
- Center: the chosen character in a spotlight, its two neighbours smaller and greyed. Arrows rotate the carousel and send `select`. The character shown on entry is sent too, so the display and the opponent see it.
- Left: stat bars of five blocks. Right: tagline and ultimate name. Bottom: `READY!`, which sends `select` then `lock{locked:true}`. Then `WAITING FOR P2...` and `LET'S FIGHT!`.
- The choice is final after `READY!`; the phone offers no unlock (the server still accepts one, 6.5).
- Title font: "Hyper Street Fighter 2 (Color)" by Patrick H. Lauke (CC BY 3.0), in `phone/public/fonts/` with its `license.txt` and `readme.txt`, which must stay with it. The README carries the credit.
- Landscape: stats, spotlight and details side by side. Portrait: spotlight on top, the two panels below.
- Player colors everywhere on the phone: 1P red, 2P blue.
- **TBD (design):** the prototype refers to files that have not been delivered: fighter data (per-character colors, strengths, weaknesses, ultimate descriptions, HP and CHARGE stats), the one-color body font, arena background, sprites and mockups. Until then the phone uses `ui` and `tagline` from `characters.json` (speed, power, defense, range), the player color as accent, a monospace body font, a plain background and the portrait or its initial letter.

#### 8.2.2 Loading screen

Design source: `temp-assets/LoadingScene.ts`. Rebuilt in HTML/CSS, not Phaser. It lasts `timing.loadingMinMs` (7000) between arena select and the fight, on the phone and the display.

- Black with a banded radial glow; `LOADING` with animated dots in the title font.
- "Tip of the Day" panel with the one tip the server sent, typed in on a green "added line" that then fades. Both screens show the same tip. The tips are the list from `temp-assets/tips.ts`, copied to `data/tips.json`. The prototype rotates every 10 s; in 7 s it would never rotate.
- Mock progress bar of 36 segments with joke phase names and file names. It fills up and shows `READY!` just before the screen ends.
- The timing and phase list live in `shared/src/loading.ts`, used by both screens.

#### 8.2.3 Arena select

- Header like character select: badge, `SELECT ARENA`, the opponent's status and pick, so the players can agree.
- Built like character select, without the side panels: the chosen arena's picture in the spotlight, its two neighbours smaller and greyed, its name below between two arrows. Arrows rotate through the six arenas (City, Terminal, Japan, Mountains, Motherboard, Sakura) and send `selectArena`. The arena shown on entry is sent too, so the opponent sees it.
- `READY!` sends `selectArena` then `lock{locked:true}` and is final. Then `WAITING FOR P2...`, and `LET'S FIGHT!` for the same pick or `SHUFFLING...` for different ones. The winner of a shuffle is revealed only on the big screen.
- The pictures are the display's `/display/assets/arena/<id>.png`.

### 8.3 Fight controller

- Design: `artifacts/controller.html`, pixel art on its 400×185 grid: a dark striped backdrop, round dark buttons with a thin rim, picture icons instead of labels. The art is drawn into small canvases by `src/art/pad.ts`; the design's demo buttons are left out, and its fixed joystick stays floating.
- **Left half: floating joystick.** The first touch in the left half sets the stick origin; radius ≈ 70 px (scaled by screen). Dead zone 25% of radius. `LEFT`/`RIGHT` when |dx| > 35% of radius; `UP` when dy < −50% of radius; `DOWN` (block, 4.2) when dy > 50% of radius. Diagonals combine bits. Draw the stick and the active direction clearly. The arrow of every active direction turns gold. When untouched, the stick rests faintly in the middle of the left half.
- **Right half:** a large `PUNCH` button (fist; a ring spreads on each press) with a smaller `ULT` button (bolt) to its left. `ULT` shows the meter as a red ring and is disabled until `hud.ultReady`: the bolt is grey and a tap shakes the button. When ready the bolt turns gold and the button pulses; using it sends out a burst of rings.
- Send `input{seq, bits}` only when `bits` changes (≤ 60 msgs/s), plus a keepalive every 2 s. Send `bits = 0` on `pointercancel`, `blur`, `visibilitychange`, and when a connection drops.
- The screen holds only the joystick, `PUNCH` and `ULT`: no HUD, HP bar, connection indicator or banners. HP is on the big screen; a lost connection switches to "Connecting…". (The portrait "Rotate your phone" overlay and the `?debug=1` overlay still apply.)
- On `hud.effects` containing `REVERSED`: mirror the joystick graphic for `msLeft`. **Do not invert bits locally**; the server does it.
- On `haptic` messages: vibrate with the given pattern. Server sends haptics on hit taken, ult ready, and promotion from the queue.

### 8.4 Controller tests

Vitest unit tests for the stick-to-bits mapping (dead zone, diagonals, thresholds) and the input sender (change-only sending, keepalive, reset on blur). `?debug=1` shows live `bits`, RTT (from the heartbeat's `ping`/`pong`), and `seq`.
