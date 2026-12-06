# MERGE CONFLICT — Frontend specification (display / big screen)

Part of [the main specification](../docs/SPEC.md). Read that first: Sections 2 (architecture), 3 (protocol), 5 (data files) apply here.
Section numbers are shared across all spec files, so "Section 3" or "9.1" mean the main spec unless the number starts with 7.

---

## 7. Display client (big screen)

### 7.1 General

- Route `/display/`. Plain TypeScript + canvas 2D, no framework.
- **Virtual resolution 1920×1080**, scaled to fit the window with letterboxing. Keep important UI inside a **5% safe margin** (TV overscan).
- `requestAnimationFrame` renders the latest server state every frame; no client simulation, no interpolation needed at 60 Hz snapshots.
- Hidden cursor, `F` toggles fullscreen, `M` mutes, `?debug=1` shows hit/hurt boxes, tick, snapshot rate, and connection RTT.
- No start screen: the page follows the server as soon as it loads. Sound plays at once if the browser allows autoplay, otherwise from the first click or key press (see 7.5).
- Look: pixel arcade, as in the character select design. Every scene is drawn on the one canvas over an arena: the Terminal Arena in the menus (darkened), the match's arena in the fight and (darkened) on the result. Big titles use the design's color font (CC BY 3.0, `assets/fonts/`, license files stay next to it; the copy with the reversed gradient is noted in `changes.txt`); everything else is JetBrains Mono.
- Auto-reconnect with backoff (200 ms → 2 s). While disconnected show a "Reconnecting…" overlay; on reconnect the server resends the current phase.
- `?dev=1` (only if the server reports `dev:true`): keyboard acts as two virtual controllers via `devInput` — P1: `A/D/W` move, `S` block, `J` punch, `K` ult; P2: `←/→/↑` move, `↓` block, `1` punch, `2` ult.

### 7.2 Scenes (driven only by `phase` messages)

**Lobby**
- Big title `MERGE CONFLICT`, subtitle `RESOLVE IT WITH YOUR FISTS` (no full stop) at heading size, about half the title's height, in the same color font with the gradient reversed: orange at the top, white at the bottom
- Header above the QRs: `SCAN TO FIGHT`.
- Left QR labelled `PLAYER 1 — WORKS ON MY MACHINE`, right QR `PLAYER 2 — NOT ON MINE`. They must be readable from 10 m: QR side ≥ 28% of screen height, high contrast, quiet zone included.
- When a slot becomes `READY`, its QR is replaced by `P1 READY ✓` (resp. P2). While only one is present: `Waiting for challenger…`.
- When both are present: huge `LET'S FIGHT!` banner (`banner:"LETS_FIGHT"`) with the announcer saying it, then the server moves to select.
- A small corner text `Queue: N` when `queueLength > 0`, during LOBBY and FIGHT. There is no corner QR; the only QRs are the two join QRs.

**Character select**
- **Picks are shown live on the big screen**, so an audience can follow. Each side shows the fighter its player has in the spotlight on the phone: idle animation (sliding in on each change), name, the four `ui` stats, ultimate name, tagline, and `CHOOSING...` or `LOCKED IN ✓`. A side with no pick yet shows `?`. No countdown: nothing is picked automatically.
- A roster of all five runs along the bottom (HUD head and name), marked `1P` / `2P` where each player is looking.
- **Versus:** once both are locked, the title becomes `THE MATCHUP`, the roster and the facts go away, both fighters appear idle and facing each other with their names, and the announcer says P1's name, "versus", P2's name. The server holds the phase for `timing.versusMs`.

**Arena select**
- Laid out like character select: title `CHOOSE THE ARENA` and one panel per player with its badge and tag, `VS` between them. **Picks are shown live on the big screen**: each panel runs the arena its player has in the spotlight on the phone (sliding in on each change), with its name and `CHOOSING...` or `LOCKED IN ✓`; a side with no pick yet shows `?`. All six arenas run along the bottom as stills (`assets/arena/<id>.png`), marked `1P` / `2P`. Once both are locked the roster and the status lines go away and the panels grow.
- Same pick: both panels light up, the title becomes the arena's name over `BOTH PLAYERS AGREE`. Different picks: the highlight hops between the two panels under `SHUFFLING...`, slows down and stops on the server's `outcome.arenaId` after 70% of `outcome.ms`; the rest shows the arena's name and the other panel stays dimmed (`src/scenes/arenaShuffle.ts`).

**Loading**
- Design: `temp-assets/LoadingScene.ts`, ported to the canvas at the same 1920×1080 coordinates. Black with a banded radial glow, `LOADING` with animated dots, a "Tip of the Day" panel and a mock progress bar. No matchup, branding or arena.
- The tip is the one the server sent (the phones show the same one), typed in on a green "added line" that fades. The tips are the list from `temp-assets/tips.ts`, copied to `data/tips.json`. The prototype's 10 s rotation is not used: the screen lasts 7 s.
- Bar phases and timing come from `shared/src/loading.ts`, shared with the phone. The bar shows `READY!` just before the end.
- The server controls the duration (`timing.loadingMinMs`, 7000).
- The prototype's body font was not delivered; JetBrains Mono is used.

**Fight**
- Arenas: the one chosen in arena select, from `arenaId` in the `FIGHT` and `RESULT` phases (`src/render/arenas.ts`), so a display reloaded mid-match shows the right one. The floor of each lies under the fighters' feet, and the camera never moves, so there is no parallax.
- **City Arena** (design: `artifacts/city-arena.html`): a night skyline from `assets/arena/city.png` (320×180, scaled 6×), animated in `src/render/cityArena.ts`: windows switch on and off, stars twinkle, the river ripples and the tower lights blink. Until the image has loaded the screen is plain dark blue.
- **Japan**, **Mountains** and **Motherboard** arenas (designs: `artifacts/japan-arena.html`, `mountains-arena.html`, `motherboard-arena.html`): a 320×180 picture each, scaled 6× and animated pixel by pixel (`src/render/pixelArena.ts` and one file per arena). Japan: drifting clouds, falling cherry petals, a flickering lantern. Mountains: clouds, wind swirls, birds, wind on the hill and a monk walking up to the monastery. Motherboard: signals on the traces, blinking LEDs, a light chase on the floor pads and now and then a "boot" burst. `artifacts/extract_arenas.py` writes their pictures and data from the design pages into `assets/arena/`. The designs' fullscreen key and hint are left out.
- **Sakura Arena** (design: `artifacts/sakura-arena.html`, "Sakura Rooftop"), drawn procedurally in `src/render/sakuraArena.ts`: a rooftop at sunset with cherry trees and string lights. Clouds drift, stars and city windows twinkle, the bulbs breathe and petals fall. 480×270 scaled 4×. The big screen uses no image file for it; `assets/arena/sakura.png`, a still of the design, is only the thumbnail on the phone and in the arena select roster.
- **Terminal Arena** (design: `artifacts/terminal-arena.html`), drawn procedurally in `src/render/arena.ts`: code rain with near and far columns, CRT monitors and a command-line floor. 640×360 scaled 3×. The big screen uses no image file for it (`assets/arena/terminal.png`, a still of the design, is only the thumbnail on the phone and in the arena select roster). The design's `topCalmRows` (5) and `centerDim` (0.4) are on, for readability. On it: the two fighters, entities, VFX.
- **HUD** (design: `artifacts/hud.html`, code in `src/render/hud.ts`): drawn on a 320×180 pixel grid scaled 6×; P2 mirrors P1.
  - Each side: a round portrait with the character's head, the character name in the arcade font, a thin green health bar, a thinner red ult bar under it and one round-win pip per round to win.
  - The health bar is anchored at the portrait and empties from the timer's end. The damage just taken stays as a pale trail for 400 ms, then drains; each loss also flashes the bar. At `hp/max ≤ 0.25` the bar blinks. On the bar, both the share of max HP and the points are shown (`80% · 480 HP`) at the timer's end, the share nearer the timer; the share decides a timed-out round.
  - A full ult bar blinks and lights the dot in the emblem at the end of the health bar.
  - Status row under the pips: `Low memory` with a yellow warning icon when `hp/max ≤ 0.25`; a drop icon when `LEAK` is active; a "hypnotized" swirl when `REVERSED`; a broken shield and `Block disabled` when `GUARD_BROKEN` (also over the head); `Warming up…` when `WARMUP` is active.
  - Top center: round timer, seconds only, in the arcade font.
  - `P1` / `P2` is shown over each fighter's head, not in the HUD.
- Round banners: `Round N`, `FIGHT!`, `K.O.`, `Time out`.
- VFX driven by `ev`: hit spark, block spark, screen shake on hits and ults, flash on hitstop (`freeze > 0`), ult-start cut-in text of the ult name, and the same strip reading `P# GUARD BROKEN` on that `status_on`.
- Combos (designs: `artifacts/intellij-combo.html`, `pycharm-combo.html`, and the character pages of CLion and WebStorm): each hit has its own animation, picked by `combo` in the snapshot. CLion and WebStorm have their sparks in the sheet. For IntelliJ and PyCharm the sparks, IntelliJ's bulb flash, the thrown tube with its splash and the venom spit are drawn in `src/render/combo.ts`, listed per hit in the manifest's `comboFx`. The tube and venom cross the third hit's reach and stop at whoever they reach; they decide nothing. The tube's pool fades within a second, since it harms nobody.
- IntelliJ ult (design: `artifacts/intellij-ult.html`): during startup the screen dims, speed lines and a glowing bulb appear; the boilerplate wall then grows in, shedding code glyphs. The design plays this as a 6 s cut-scene; in the game it follows the real timing of the ult, and the wall is drawn as large as its hitbox (three panels of the art side by side).
- PyCharm ult (design: `pycharm-ult.html`): screen dim and hypnotic spiral behind the snake, whose neck sways and eyes glow; when the cone turns active, sound waves and notes cross its whole reach. Whoever is `REVERSED` gets the design's spiral icon over the head.
- WebStorm ult (design: `webstorm-ult.html`): storm clouds, crackling spirit, an orb thrown at the target spot, a ground ring as wide as the strike with a spinner that fills until it arms, then lightning, shockwave, debris and a scorch mark. The orbiting browser tabs of the design are left out, because the character's frames already carry them.
- CLion ult (design: `clion-ult.html`): rings and memory blocks pulled in, a claw slash, the chrome drop flying with leaking drops falling off it, a burst where it ends. The design's forward lunge is left out, because CLion stays put. Bleeding fighters drip drops in CLion's colors. A **puddle** is drawn as a pixel pool as wide as its entity, under the fighters, with glow and bubbles, fading in its last second. TBD (design): the delivered page shows one variant only; a second one (hit versus miss) and the puddle art are still to come.
- GoLand combo (design: `goland-combo.html`): a kunai slash, a jumping kick and a dashing double slash with afterimages, all baked into her sheet. The dash moves only the picture and she slides back; the server position does not change. Her hit-stops are the server's.
- GoLand ult (design: `goland-ult.html`): screen dim, rings and motes at her feet, a leap, and a flash at her hand for each of the three kunai, which are drawn on their entities, tilted along their flight, with a trail. The design's three kunai are three real projectiles.
- Jumps (designs: `artifacts/<name>-jump.html`): each character's `JUMP` strip holds the airborne poses (IntelliJ tucks up, PyCharm springs out straight and curls up again, CLion somersaults, WebStorm's tail whips, GoLand's hair and legs trail), timed by the server's `sf` over the 52 ticks in the air; someone hit in the air falls in the last pose. What stays on the floor is drawn at take-off and landing by `src/render/jumpFx.ts`, picked by the manifest's `jumpFx`: IntelliJ's bursting tubes and chemical cloud, PyCharm's speed lines and dust, CLion's chrome puddle and drops, WebStorm's whirlwind, GoLand's wind streaks. The designs' crouch before the jump and squash on landing are left out, because the game's jump starts and ends at once; their sideways drift too, since the server moves the fighter.
- These ults follow the real timing of the ult, not the designs' 6 s cut-scenes. The code is in `src/render/ults/`; it needs the character's `ultFx` in the manifest and otherwise the generic cone and strike shapes are drawn.
- A projectile stays visible for about half a second after the server removes it. One that hits on its spawn tick is never in a `snap`, so it is shown from the character data.
- `HURTBOX`, `lowHpRatio`, the meter maximum and `roundsToWin` are copied into the display code, because the API does not expose `data/globals.json`. Change both together.

**Result**
- Arcade look, laid out like character select: `P<n> WINS!` in the design's color font with the round score under it, then one panel per player (`1P` / `2P` badge, tag and character name). The winner's panel has a yellow border.
- In each panel a green `BUILD SUCCESSFUL` or red `BUILD FAILED` block, then the fighter, who plays the winning or the character-specific defeat animation.
- Under each fighter a box that says why. Loser: `defeat.error` (e.g. `NullPointerException`) with "Why you lost": `traits` and `message`. Winner: the winning character's `victory.title` and `victory.message` under "Why you won" (read from `/api/characters`). The boxes are big enough for a message that wraps onto two lines. Keep on screen at least `resultMinMs`.
- Show a countdown "NEXT FIGHT IN N" until `untilMs`.

### 7.3 Join URL construction (important)

The display builds QR contents itself: both QRs show `joinBase + "/play/"`, and the server seats each phone in the first free slot.

- If the display page was opened via a non-localhost host (tunnel hostname or LAN IP), `joinBase = location.origin`. This makes tunnels work with zero configuration: open the display through the tunnel URL.
- If the display page is on `localhost`/`127.0.0.1`, use `lanBaseUrl` from `/api/config` (server-detected LAN IPv4; if several, the first private address; `PUBLIC_BASE_URL` overrides everything).
- Stretch: optional `?wifi=SSID:PASSWORD` shows an extra small QR `WIFI:T:WPA;S:<ssid>;P:<password>;;` labelled "1. Join Wi-Fi" (for LAN mode at venues).

### 7.4 Asset contract (for designers)

```
frontend/public/assets/
  characters/<id>/manifest.json
  characters/<id>/<sheet>.png      // grid sheets, or one horizontal strip per state; transparent
  characters/<id>/fx/*.png         // optional: shield, projectile, defeat pop-up
  characters/<id>/portrait.png     // used by the phone's character select
  characters/<id>/hud.png          // head in the HUD's round portrait
  arena/<id>.png                   // arena backdrops; terminal.png and sakura.png are only thumbnails
  arena/<id>.json, <id>-clouds.png // animation data of japan, mountains and motherboard
  audio/manifest.json + files
  fonts/
```

A state takes its frames either from a `row` of the sheet or from its own strip `file`:

```json
{
  "frameWidth": 192, "frameHeight": 128,
  "anchor": { "x": 96, "y": 124 }, "scale": 3,
  "sheet": { "right": "intellij_sheet_right.png", "left": "intellij_sheet_left.png" },
  "hudHead": "hud.png",
  "states": {
    "IDLE":  { "row": 0, "frames": 4, "fps": 6, "loop": true },
    "BACK":  { "row": 1, "frames": 4, "fps": 8, "loop": true, "reverse": true },
    "PUNCH": { "row": 2, "frames": 5, "fps": 0, "loop": false,
               "segments": { "startup": [0, 1], "active": [2, 3], "recovery": [4] } },
    "JUMP":  { "file": "jump.png", "fileLeft": "jump_left.png", "frames": 4, "fps": 10, "loop": false }
  },
  "shield": { "right": "fx/shield_right.png", "left": "fx/shield_left.png",
              "frameWidth": 20, "frameHeight": 64, "frames": 2, "frameMs": 160, "offsetX": 26, "offsetY": 80 },
  "entities": { "boilerplate": { "right": "fx/boilerplate_right.png", "left": "fx/boilerplate_left.png",
              "frameWidth": 56, "frameHeight": 92, "frames": 3, "frameMs": 110,
              "glow": "#087cfa", "glyphs": ["{ }", ";"], "glyphColors": ["#fe2857"] } },
  "comboFx": [ { "kind": "spark", "x": 64, "y": 55, "color": "#ff4fa8" }, null,
               { "kind": "tube", "x": 60, "y": 55, "color": "#ff4fa8" } ],
  "ultCharge": { "color": "#ffe46b", "x": 0, "y": 109 },
  "shine": { "x": 64, "y": 26, "width": 64, "height": 99 },
  "sway": { "top": 25, "neck": 101, "amplitude": 3.5 },
  "ultFx": { "kind": "storm", "right": "fx/strike_right.png", "frameWidth": 36, "frameHeight": 180, "frames": 3,
             "glow": { "file": "fx/ult_glow.png", "x": -30, "y": 86 }, "hand": { "x": 27, "y": 46 } },
  "statusIcons": { "REVERSED": { "right": "fx/hypnosis.png", "frameWidth": 17, "frameHeight": 17, "frames": 4, "frameMs": 125 } },
  "defeatPopup": { "file": "fx/npe_popup.png", "frame": 4, "offsetY": 94 }
}
```

- `hudHead` is the head in the HUD's portrait, clipped to a circle and the same for both sides; without it the circle stays empty.
- `sway` bends the frames above row `neck` during the ult. `ultFx.kind` picks the choreography (`snake_charm`, `storm`, `leak` or `kunai`) and names its strip. `shine` is the part of the frame a chrome reflection sweeps over. `statusIcons` is shown over whoever has that status.
- `comboFx` has one entry per combo hit (`spark`, `tube` or `venom`, or null for none), at sprite pixels from the feet.
- States: `IDLE WALK BACK BLOCK JUMP PUNCH ULT HITSTUN BLOCKSTUN KO WIN`, `PUNCH2` and `PUNCH3` for the follow-ups of the combo (`PUNCH` is the first hit and the fallback), and optionally `DEFEAT` for the result screen (otherwise `KO` is used there).
- `anchor` is the pixel inside a frame that sits at the fighter's feet center. `scale` should be a whole number (3 matches the arena's pixel size and the 300 high hurtbox). Offsets of `shield`, `ultCharge`, `comboFx` and `defeatPopup` are in sprite pixels from the feet.
- A state can set `cell` (`width`, `height`, `anchor`) when its frames are not the size of the others, as the jump strips are. `jumpFx` is `blast`, `spring`, `puddle`, `tornado` or `wind`.
- `fps: 0` means "stretch frames over the state's duration" using the snapshot's `sf/sd`. `segments` ties frames to the attack's startup, active and recovery times from `characters.json`.
- A `left` sheet (or `fileLeft`) is used when `face = -1`. Without one the renderer mirrors the right-facing art, **which also mirrors logos**, so characters with a logo need both. P2 gets a hue shift in mirror matches.
- **Fallbacks are mandatory:** missing state → a still `IDLE` frame; missing everything → a hurtbox-sized colored block with the character name. The game must be fully playable with zero art.
- Delivered: all five (designs: `artifacts/<name>-character.html`). Every `JUMP` strip is baked: by `artifacts/bake_jumps.py`, and GoLand's by `bake_goland.py`. PyCharm stretches 48 pixels instead of the design's 74, so that its head stays below the health bars. Each `portrait.png` is the first idle frame, cropped with the same box. Rows of the sheets from 8 up in IntelliJ and PyCharm are the combo poses baked by `artifacts/bake_combos.py`; the character design's own punch row of PyCharm, CLion and WebStorm is no longer used. Some design layers are stored in `fx/` but not drawn (`ult_snake`, `ult_body`, `ult_bolt`, `ult_tab*`, `ult_seal`, `target_marker`, `strike_left`). GoLand's designs pose one still sprite in code, so `artifacts/bake_goland.py` bakes all her art; where the pages move cut-out rectangles, which left gaps, the script bends one connected figure instead; her cells are 336×160 (anchor 168, 156) to fit the dash and the jumps. Her lying body is slid towards her feet and her pop-up is broken into two lines; a defeat pop-up is always kept on the screen.
- Logos and branding must come from the official JetBrains brand assets, not redrawn.

### 7.5 Audio

- Web Audio; preload everything up front. SFX: hit, finisher hit (the third combo hit landing), jump (two sounds that take turns, jump by jump, whoever jumps), block, whoosh (punch), ult-start (one per character), character names and "versus", "let's fight", KO (said by the announcer), round start (a bell as the intro ends and the fighters can move), UI. Music: lobby loop, fight loop, result sting. Missing files are silently skipped. Volumes (`src/audio.ts`): effects play at 0.45 of their file level, music at 0.4, the announcer ("let's fight", the matchup and K.O.) at full.
- `assets/audio/manifest.json` lists what exists: `{ "sfx": { "hit": "hit.ogg" }, "music": { "lobby": "lobby.ogg" } }`. Names: `hit`, `hit_finisher`, `jump1`, `jump2`, `block`, `whoosh`, `ult_<characterId>`, `name_<characterId>`, `versus`, `lets_fight`, `ko`, `round_start`, `ui`; music `lobby`, `fight`, `result`. The `lobby` loop also plays in character and arena select, turned down while the announcer speaks; loading is quiet.
- Delivered: `hit`, `hit_finisher`, `jump1`, `jump2`, one voice line per character (used as both `name_<characterId>` and `ult_<characterId>`), `versus` (generated with [Piper](https://github.com/OHF-Voice/piper1-gpl), voice `en_US-joe-medium`, trained on CC0 recordings), `lets_fight`, `ko`, `round_start`, and the `lobby` and `fight` loops. TBD (design): `block`, `whoosh`, `ui` and the `result` sting.
- Sounds are loaded when the page opens. Browsers block audio until a click or key press, so for sound without one, start the display's Chrome with `--autoplay-policy=no-user-gesture-required`.
