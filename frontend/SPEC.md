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
- First screen is a **"Click to start"** overlay (audio autoplay unlock). After it, the scene follows the server.
- Auto-reconnect with backoff (200 ms → 2 s). While disconnected show a "Reconnecting…" overlay; on reconnect the server resends the current phase.
- `?dev=1` (only if the server reports `dev:true`): keyboard acts as two virtual controllers via `devInput` — P1: `A/D/W` move, `S` block, `J` punch, `K` ult; P2: `←/→/↑` move, `↓` block, `1` punch, `2` ult.

### 7.2 Scenes (driven only by `phase` messages)

**Lobby**
- Big title `MERGE CONFLICT`, subtitle `Resolve it with your fists.`
- Header above the QRs: `SCAN TO FIGHT`.
- Left QR labelled `PLAYER 1 — WORKS ON MY MACHINE`, right QR `PLAYER 2 — NOT ON MINE`. They must be readable from 10 m: QR side ≥ 28% of screen height, high contrast, quiet zone included.
- When a slot becomes `READY`, its QR is replaced by `P1 READY ✓` (resp. P2). While only one is present: `Waiting for challenger…`.
- When both are present: huge `LET'S FIGHT!` banner (`banner:"LETS_FIGHT"`), then the server moves to select.
- A small corner text `Queue: N` when `queueLength > 0`, and a small generic QR (`/play/`) "Scan to join the queue" is always visible in the corner during LOBBY and FIGHT.

**Character select**
- Shows both players' current choice and lock state (`LOCKED IN`), portraits with names, titles, ult name, and the four stat bars (`ui` values). No countdown: nothing is picked automatically.

**Loading**
- Background art (TBD design), `P1 character vs P2 character`, and the tip in large type. Minimum duration is controlled by the server.

**Fight**
- Arena background (parallax, ≥ 2 layers; TBD design), floor line, the two fighters, entities, VFX.
- **HUD** (IDE-themed):
  - Health bars are styled as **indexing progress bars**. A small label above each bar reads `Indexing…` normally; when `hp/max ≤ 0.25` it switches to `Low memory` with a yellow warning icon and the bar turns yellow/red.
  - Below the HP bar: ult meter; a drop icon when `LEAK` is active; `Warming up…` tag when `WARMUP` is active; a "hypnotized" swirl when `REVERSED`.
  - Top center: round timer (monospace, build-timer look; TBD design) and round-win pips.
  - Names: `P1` / `P2` plus character name.
- Round banners: `Round N`, `FIGHT!`, `K.O.`, `Time out`.
- VFX driven by `ev`: hit spark, block spark, screen shake on hits and ults, flash on hitstop (`freeze > 0`), ult-start cut-in text of the ult name.

**Result**
- Winner side: `Build successful` (green). Loser side: `Build failed` (red).
- Play the loser's character-specific defeat animation, then show an IDE-style error popup with `defeat.error` (e.g. `NullPointerException`), followed by a "Why you lost" panel: `traits` and `message`. Keep on screen at least `resultMinMs`.
- Show a countdown "Next fight in N" until `untilMs`.

### 7.3 Join URL construction (important)

The display builds QR contents itself: `joinBase + "/play/?slot=" + n`.

- If the display page was opened via a non-localhost host (tunnel hostname or LAN IP), `joinBase = location.origin`. This makes tunnels work with zero configuration: open the display through the tunnel URL.
- If the display page is on `localhost`/`127.0.0.1`, use `lanBaseUrl` from `/api/config` (server-detected LAN IPv4; if several, the first private address; `PUBLIC_BASE_URL` overrides everything).
- Stretch: optional `?wifi=SSID:PASSWORD` shows an extra small QR `WIFI:T:WPA;S:<ssid>;P:<password>;;` labelled "1. Join Wi-Fi" (for LAN mode at venues).

### 7.4 Asset contract (for designers)

```
frontend/public/assets/
  characters/<id>/manifest.json
  characters/<id>/<state>.png      // horizontal strip of frames, transparent, FACING RIGHT
  characters/<id>/portrait.png     // select/result screens
  characters/<id>/defeat.png       // character-specific defeat animation strip (+ manifest entry)
  arena/bg-far.png  bg-mid.png  floor.png   // 1920x1080, parallax layers
  ui/...                           // optional PNGs; HUD can also be drawn procedurally
  audio/...                        // sfx + music (ogg/mp3)
  fonts/
```

```json
{
  "frameWidth": 512, "frameHeight": 512,
  "anchor": { "x": 256, "y": 500 }, "scale": 1.0,
  "states": {
    "IDLE":     { "file": "idle.png",   "frames": 6, "fps": 8,  "loop": true  },
    "WALK":     { "file": "walk.png",   "frames": 6, "fps": 12, "loop": true  },
    "BACK":     { "file": "back.png",   "frames": 6, "fps": 10, "loop": true  },
    "BLOCK":    { "file": "block.png",  "frames": 2, "fps": 8,  "loop": true  },
    "JUMP":     { "file": "jump.png",   "frames": 4, "fps": 10, "loop": false },
    "PUNCH":    { "file": "punch.png",  "frames": 5, "fps": 0,  "loop": false },
    "ULT":      { "file": "ult.png",    "frames": 8, "fps": 0,  "loop": false },
    "HITSTUN":  { "file": "hit.png",    "frames": 2, "fps": 0,  "loop": false },
    "BLOCKSTUN":{ "file": "blockhit.png","frames": 2, "fps": 0, "loop": false },
    "KO":       { "file": "ko.png",     "frames": 4, "fps": 8,  "loop": false },
    "WIN":      { "file": "win.png",    "frames": 4, "fps": 8,  "loop": true  }
  }
}
```

- `anchor` is the pixel inside a frame that sits at the fighter's feet center. `fps: 0` means "stretch frames over the state's duration" using the snapshot's `sf/sd`.
- **Fallbacks are mandatory:** missing state file → draw the `IDLE` frame; missing everything → draw a colored rectangle (hurtbox size) with the character name. The game must be fully playable with zero art.
- Sprites facing right; the renderer mirrors when `face = -1`. P2 mirror matches get a hue shift.
- Logos and branding must come from the official JetBrains brand assets, not redrawn.

### 7.5 Audio

- Web Audio; preload everything in the loading phase. SFX: hit, block, whoosh (punch), ult-start (one per character), KO, round start, UI. Music: lobby loop, fight loop, result sting. Missing files are silently skipped (TBD design).
