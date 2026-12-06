# MERGE CONFLICT — Technical Specification

> A Street-Fighter-style booth game for the JetBrains hackathon. Fighters are JetBrains IDEs.
> Two players scan QR codes, their phones become controllers, the fight is shown on a big screen.
> Server: Kotlin + Ktor on a laptop. Clients: plain web pages (TypeScript + canvas). No native apps.

Tagline on screen: **MERGE CONFLICT — Resolve it with your fists**

---

## 0. How to use this document (read first, Claude Code)

- This file plus [`backend/SPEC.md`](../backend/SPEC.md) (Section 6), [`frontend/SPEC.md`](../frontend/SPEC.md) (Section 7) and [`phone/SPEC.md`](../phone/SPEC.md) (Section 8) are the single source of truth. Read this file and the spec of the part you are changing before writing code.
- Build in the order of **Section 10 (Milestones)**. Do not start a milestone before the previous one meets its acceptance criteria.
- The **protocol (Section 3)** and the **data files (Section 5)** are contracts shared by three codebases. If you change either, update this file and the fixtures in `protocol-fixtures/` in the same commit.
- Anything marked **ASSUMPTION** is a default chosen because the team has not decided yet. Implement the default, keep it configurable where cheap, and list it in the final summary of your work. Anything marked **TBD (design)** is waiting on art/design: implement a placeholder that is obviously a placeholder.
- If something is ambiguous and not covered here, ask the human before building on a guess, unless a wrong guess is cheap to undo.
- Game logic lives in a pure Kotlin package with **no Ktor imports** so it is unit-testable. Run all tests before declaring any milestone done.
- Keep dependencies minimal. No frontend framework. No database.

---

## 1. Product overview

**Context.** JetBrains hackathon. The game must draw people to the JetBrains booth. Pitch: 5 min + 3 min Q&A. The demo is the pitch, so it must be robust and instantly understandable from 10 m away.

**Core loop.** 1v1 fighting game. Five playable characters, one flat arena, 2D side view.

**Flow.**
1. Big screen shows the lobby with two QR codes (left = P1, right = P2).
2. Two people scan, phones become controllers. Everyone else who scans waits in a queue.
3. Players pick a character on their phones and lock in.
4. Players pick an arena the same way. The same pick is played; two different picks are shuffled.
5. Loading screen with tips (Clash-Royale style), then the fight (best of 3 rounds, ASSUMPTION).
6. Result screen: `Build successful` / `Build failed`, a character-specific defeat error, a "why you lost" tip for the loser and a "why you won" one for the winner, and on the phones a funnel link to JetBrains (optional reward for the winner).

**Characters (5):** IntelliJ IDEA, PyCharm, WebStorm, CLion, GoLand.

**Non-goals (v1).** Offline operation as a requirement (dropped; LAN mode is a bonus), accounts, persistence beyond a stats counter, native mobile apps, rollback netcode, more than 5 characters, platforms/stairs/multi-level arenas, bots (stretch goal only).

**Deployment model.** Everything runs on one laptop. The laptop is connected by HDMI to a TV/monitor and runs a browser (kiosk/fullscreen) showing the display page. Phones reach the laptop either through a public HTTPS tunnel (primary: `cloudflared tunnel --url http://localhost:8080`) or through the LAN / laptop hotspot (fallback). The code must not care which; see Section 9.

---

## 2. Architecture

```
 Phone P1 ─┐                                         ┌─ Display (browser, HDMI to TV)
           ├── WebSocket ──►  Ktor server (laptop)  ◄┤   canvas renderer, QR codes, audio
 Phone P2 ─┤                 • lobby / queue         └─ (more displays allowed)
 Phone N… ─┘                 • authoritative game sim, 60 Hz
 (queued)                    • serves static web apps + REST
```

- **Server is authoritative.** Clients send inputs only; the display renders what the server says. No client-side game logic, no prediction.
- **Transport:** WebSocket, JSON text frames, one connection per client. TCP ordering is relied upon.
- **One mutable-state owner:** a single coroutine (the "game actor") owns lobby, queue, and match state. Socket handlers only post messages to it through a `Channel`. No locks.

### 2.1 Repository layout

```
merge-conflict/
  README.md                    (run instructions, venue checklist)
  docs/SPEC.md                 (this file: shared overview and contracts)
  protocol-fixtures/           (one JSON file per message type; used by Kotlin AND TS tests)
  data/
    globals.json
    characters.json
    tips.json
    reward-codes.txt           (optional, one code per line, git-ignored)
  settings.gradle.kts          (Gradle root; includes backend)
  package.json                 (npm workspace root: shared, frontend, phone)
  shared/                      (TypeScript used by frontend and phone: protocol.ts, constants.ts)
  backend/                     (Kotlin + Ktor)
    SPEC.md
    src/main/kotlin/com/mergeconflict/...
    src/main/resources/static/ (build output of frontend/ and phone/, git-ignored)
    src/test/kotlin/...
  frontend/                    (display app, Vite, TypeScript strict, served at /display/)
    SPEC.md
    index.html + src/
    public/assets/             (art, audio, fonts)
  phone/                       (controller app, Vite, TypeScript strict, served at /play/)
    SPEC.md
    index.html + src/
```

### 2.2 Tech stack

| Part | Choice |
|---|---|
| Language/runtime | Kotlin 2.x on JDK 21 |
| Server framework | Ktor 3.x (latest stable), Netty engine |
| Ktor plugins | WebSockets, ContentNegotiation (kotlinx.serialization JSON), StatusPages, CallLogging, static content; CORS only in dev |
| JSON | kotlinx.serialization with `classDiscriminator = "t"`, `ignoreUnknownKeys = true` |
| Build | Gradle (Kotlin DSL, version catalog). A Gradle task `buildWeb` runs `npm ci && npm run build`; the Vite apps write their output into `backend/src/main/resources/static` |
| Web | TypeScript (strict), Vite (one app each in `frontend/` and `phone/`), no UI framework, canvas 2D for the display |
| QR | `qrcode` npm package, bundled locally, generated in the browser |
| Font | JetBrains Mono (OFL), bundled locally (`@fontsource/jetbrains-mono`) — TBD (design) may override |
| Tests | Kotlin: JUnit5 + Ktor `testApplication`; Web: Vitest |

Single command for the whole product: `./gradlew run`.

---

## 3. Shared contract: network protocol

All messages are JSON objects with a string discriminator field `t`. Unknown fields must be ignored. Max inbound frame size 1 KB (server closes the socket on violation). Protocol version constant: `PROTOCOL_VERSION = 1`.

### 3.1 Endpoints

| Path | Purpose |
|---|---|
| `GET /` | Redirect to `/display/` |
| `GET /display/` | Display app (big screen) |
| `GET /play/` | Controller app. Join URLs: `/play/?slot=1`, `/play/?slot=2`, `/play/` (queue only). `/play` must redirect to `/play/` |
| `WS /ws/display` | Display socket |
| `WS /ws/controller` | Controller socket |
| `GET /api/config` | `{ "protocol":1, "lanBaseUrl":"http://192.168.1.23:8080", "dev":false, "tickHz":60 }` |
| `GET /api/characters` | Public subset of `data/characters.json` (everything except server-only simulation internals is fine to expose; simplest: expose the whole file) |
| `GET /api/tips` | `data/tips.json` |
| `GET /api/stats` | `{ "matches":12, "picks":{"clion":7,...}, "wins":{...}, "uptimeS":1234 }` (in-memory, resets on restart) |

### 3.2 Bit masks and enums (identical in Kotlin and TS)

```
INPUT BITS:  LEFT=1  RIGHT=2  UP=4  PUNCH=8  ULT=16  DOWN=32
Phase:       LOBBY | CHARACTER_SELECT | ARENA_SELECT | LOADING | FIGHT | RESULT
CharacterId: "intellij" | "pycharm" | "webstorm" | "clion" | "goland"
ArenaId:     "city" | "terminal" | "japan" | "mountains" | "motherboard" | "sakura"
FighterState:IDLE | WALK | BACK (backward walk) | BLOCK | JUMP | PUNCH | ULT | HITSTUN | BLOCKSTUN | KO | WIN
Status:      REVERSED | LEAK | WARMUP | GUARD_BROKEN
```

### 3.3 Controller → Server

```ts
type C2S =
  | { t: "hello"; v: 1; clientId: string; slot: 1 | 2 | null }   // first message after connect
  | { t: "select"; characterId: CharacterId }                      // only valid in CHARACTER_SELECT
  | { t: "selectArena"; arenaId: ArenaId }                         // only valid in ARENA_SELECT
  | { t: "lock"; locked: boolean }                                 // "ready" in either select phase; both locked => proceed
  | { t: "input"; seq: number; bits: number }                      // level-triggered: sent when bits change
  | { t: "queue" }                                                 // join queue (e.g. after a match)
  | { t: "leave" }                                                 // free my slot / leave queue
  | { t: "ping"; ts: number; auto?: boolean }
```

- `ping` with `auto: true` is the phone's heartbeat (every 2 s, see [`phone/SPEC.md`](../phone/SPEC.md), 8.1). The server answers it with `pong` like any `ping`, but it does not count as player activity.
- `clientId`: random UUID stored in the phone's `localStorage` (fallbacks: `sessionStorage`, memory). It identifies a person across reconnects.
- `input` is **level-triggered**: the server keeps the last `bits` per slot and applies them every tick. Send on change, plus a keepalive every 2 s. Ignore a message whose `seq` is lower than the last seen. Rate limit: drop silently above 120 msgs/s per client.
- A press and release that both arrive between two ticks still counts as a press. `seq` is tracked per connection.

### 3.4 Server → Controller

```ts
type S2C_Controller =
  | { t: "you"; status: "SLOT" | "QUEUED" | "IDLE"; slot?: 1 | 2; queuePos?: number; reason?: string }
      // re-sent on every change. reason e.g. "idle_timeout", "slot_taken", "forfeit"
  | { t: "phase"; phase: Phase; /* payload by phase, see 3.6 */ }
  | { t: "hud"; hp: number; maxHp: number; meter: number; ultReady: boolean;
      effects: { name: "REVERSED" | "LEAK" | "WARMUP" | "GUARD_BROKEN"; msLeft: number }[] }   // 10 Hz in FIGHT + immediately on change
  | { t: "haptic"; pattern: number[] }                             // ms on/off pattern; Android only on the client
  | { t: "pong"; ts: number }
  | { t: "error"; code: string; message: string }
```

- `you.reason` values: `"slot_taken"`, `"idle_timeout"`, `"forfeit"`, `"match_over"`.
- `error.code` values: `"queue_full"`, `"replaced"`, `"protocol_version"`, `"bad_message"`. See [`backend/SPEC.md`](../backend/SPEC.md), 6.4 and 6.7.

### 3.5 Display ⇄ Server

```ts
type D2S =
  | { t: "hello"; v: 1; role: "display" }
  | { t: "devInput"; slot: 1 | 2; bits: number }   // honored only when server runs with --dev
  | { t: "ping"; ts: number }

type S2C_Display =
  | { t: "phase"; phase: Phase; /* payload by phase */ }
  | { t: "snap"; /* see 3.7, sent every tick during FIGHT */ }
  | { t: "pong"; ts: number }
```

On connect (and reconnect) the server immediately sends the current `phase` (and a `snap` if in FIGHT) so clients can be stateless.

### 3.6 Phase payloads

```ts
// LOBBY
{ t:"phase", phase:"LOBBY",
  slots: [{ slot:1, status:"EMPTY"|"READY" }, { slot:2, status:"EMPTY"|"READY" }],
  queueLength: number, banner: null | "LETS_FIGHT" }

// CHARACTER_SELECT
{ t:"phase", phase:"CHARACTER_SELECT",   // no countdown and no automatic pick; once both are
                                         // locked it stays for versusMs (the display shows the matchup)
  slots: [{ slot:1, characterId: CharacterId|null, locked: boolean },
          { slot:2, characterId: CharacterId|null, locked: boolean }] }

// ARENA_SELECT
{ t:"phase", phase:"ARENA_SELECT",
  slots: [{ slot:1, arenaId: ArenaId|null, locked: boolean },
          { slot:2, arenaId: ArenaId|null, locked: boolean }],
  outcome?: { arenaId: ArenaId, shuffled: boolean, ms: number } }   // once both locked; ms until LOADING

// LOADING
{ t:"phase", phase:"LOADING", arenaId:ArenaId, tip:{ id:string, text:string }, minMs:number,
  matchup:{ p1:CharacterId, p2:CharacterId } }

// FIGHT   (details come in "snap")
{ t:"phase", phase:"FIGHT", arenaId:ArenaId }

// RESULT
{ t:"phase", phase:"RESULT", winnerSlot:1|2, arenaId:ArenaId,
  fighters: { "1":{characterId}, "2":{characterId} },
  loser:{ slot:1|2, characterId, defeat:{ error:string, traits:string, message:string } },
  rounds:[number,number], untilMs:number /* epoch ms when server returns to LOBBY */,
  funnel:{ url:string, label:string, code?:string }   // `code` only present in the winner's controller message
}
```

Controller messages use the same payloads; in CHARACTER_SELECT the controller additionally gets `opponent: { characterId, locked }`, in ARENA_SELECT `opponent: { arenaId, locked }`.

### 3.7 Snapshot (`snap`), every tick during FIGHT

Coordinates are in **virtual arena units** (1920×1080). `x` = horizontal center of the fighter. `y` = height above the floor (0 = standing on floor, positive up). The display converts: `screenY = FLOOR_Y - y`.

```json
{
  "t": "snap", "tick": 1234,
  "round": { "n": 1, "phase": "FIGHT", "framesLeft": 1800, "wins": [0, 0] },
  "f": [
    { "slot": 1, "char": "clion", "x": 640, "y": 0, "face": 1, "st": "PUNCH", "sf": 3, "sd": 16, "combo": 2,
      "hp": 512, "max": 600, "meter": 43.5, "fx": ["LEAK"], "freeze": 0 },
    { "slot": 2, "char": "intellij", "x": 1100, "y": 0, "face": -1, "st": "IDLE", "sf": 0, "sd": 0, "combo": 0,
      "hp": 900, "max": 900, "meter": 12, "fx": ["WARMUP"], "freeze": 0 }
  ],
  "ent": [
    { "id": 7, "kind": "boilerplate", "owner": 1, "x": 800, "y": 0, "w": 700, "h": 420, "age": 12 },
    { "id": 8, "kind": "strike_marker", "owner": 2, "x": 700, "y": 0, "w": 260, "h": 1000, "age": 20, "armedIn": 34 }
  ],
  "ev": [
    { "e": "hit", "slot": 2, "x": 1050, "y": 160, "dmg": 25, "blocked": false },
    { "e": "ult_start", "slot": 1, "char": "clion" }
  ]
}
```

- `st` = fighter state, `sf` = frames spent in this state, `sd` = total frames of this state if it is finite (attacks, hitstun), else 0. The display picks an animation frame from `sf/sd`.
- `combo` = which hit of the combo a `PUNCH` is (1-3), 0 in every other state. A follow-up can start while `st` stays `PUNCH`.
- `round.phase`: `INTRO` | `FIGHT` | `KO`. `wins` are round wins for slots 1 and 2.
- `ev` is a list of one-shot events for VFX/audio. Event types: `hit`, `block`, `ult_start`, `status_on`, `status_off`, `ko`, `round_start`, `round_end`, `warmup_done`.
- `freeze` > 0 means hitstop is active (display may add shake/flash).
- For entities, `x` is the horizontal center and `y` the height of the box bottom.
- `kind` is the projectile's or puddle's `entityKind` from `characters.json`, or `strike_marker`.
- Event `slot`: for `hit` and `block` the fighter that was hit (`x`, `y` = contact point); for `ult_start`, `status_on`, `status_off`, `warmup_done` and `ko` the fighter concerned; for `round_end` the round winner, absent on a tie. `round_start` and `round_end` carry the round number `n`.
- `status_on`/`status_off` carry `status`. The end of `WARMUP` is reported only as `warmup_done`.

### 3.8 Contract tests

`protocol-fixtures/<type>[.<variant>].json` holds at least one valid example per message type (naming: `protocol-fixtures/README.md`). Kotlin tests must deserialize every fixture and re-serialize it to an equal JSON tree (numbers compare by value, so `640` equals `640.0`); Vitest must type-check/parse the same fixtures against `shared/src/protocol.ts`. This is the guard against the three codebases drifting.

---

## 4. Game rules and simulation (normative)

All durations are in **ticks (frames) at 60 Hz** unless suffixed `Ms`. All lengths are in virtual units. These numbers are **starting values for playtesting**; they live in `data/*.json`, never in code.

### 4.1 World

- Arena 1920×1080, one flat floor at `floorY = 900`. Fighter `x` is clamped to `[minX, maxX] = [100, 1820]`. Spawn x: P1 560, P2 1360, facing each other.
- No platforms, no stairs, no crouch.
- Hurtbox: 120 wide × 300 tall, anchored at (x, y) bottom-center. Pushbox: 100 wide × 300 tall.
- **Facing** is toward the opponent and updates only while grounded and in `IDLE`/`WALK`/`BACK`/`BLOCK`. It must not flip during attacks or in the air.

### 4.2 Controls (from the phone)

- Joystick → four directions: `LEFT`, `RIGHT`, `UP` (jump), `DOWN` (block). Diagonals are combinations. Two buttons: `PUNCH`, `ULT`.
- **Block = holding the stick down while grounded and not attacking** (state `BLOCK`). No block button. A blocking fighter stands still, also on a down diagonal, and blocks everything blockable from the front. Pressing `PUNCH`/`ULT` leaves the block to attack. If `UP` and `DOWN` are both set (keyboard only), `UP` wins.
- Walking away from the opponent (state `BACK`) does not block. ASSUMPTION: it stays slower, at `backWalkMultiplier` (0.6) of walk speed.
- **Combo:** `PUNCH` is the first of three hits, see 4.8.
- Input buffer: a `PUNCH`/`ULT` press arriving up to 4 frames before the fighter becomes actionable fires on the first actionable frame.
- The buffer does not age during hitstop. Inputs have no effect during the round `INTRO`. `LEFT` and `RIGHT` together cancel out.

### 4.3 State machine

| State | Enter when | Leaves when |
|---|---|---|
| IDLE / WALK / BACK / BLOCK | grounded and actionable | input changes, attack pressed, hit |
| JUMP | `UP` while grounded and actionable | landing. Horizontal velocity is fixed at takeoff (-walk, 0, +walk). No attacks and no block in the air |
| PUNCH | `PUNCH` while grounded and actionable | startup → active → recovery, then actionable; a queued combo hit (4.8) starts instead. Whiff adds `whiffExtraRecovery` (CLion) |
| ULT | `ULT` pressed, `meter == 100`, grounded and actionable | defined per ult; meter set to 0 on start |
| HITSTUN | hit by an unblocked attack | `hitstun` frames elapsed |
| BLOCKSTUN | hit while in `BLOCK` or `BLOCKSTUN` and attack is blockable | `blockstun` frames elapsed |
| KO | `hp <= 0` | round reset |
| WIN | round won | round reset |

Jump physics: `vy = +jumpVelocity` at takeoff, `vy -= gravity` per tick, land when `y <= 0`. Fighters can pass over each other while either has `y > 60`; pushboxes only collide when both are at `y <= 60`. On landing with overlap, push apart.

### 4.4 Tick order (deterministic order, every tick)

1. Read latest input bits per slot; apply status transforms (`REVERSED` swaps LEFT/RIGHT).
2. If hitstop is active: decrement, skip steps 3–6 (hit effects freeze both fighters), still emit snapshot.
3. Advance fighter state machines and movement.
4. Spawn/advance entities (projectiles, delayed strikes).
5. Resolve all hits **simultaneously** (attacks and entities vs hurtboxes). Each attack instance can hit once. A fighter in `HITSTUN` or `KO` cannot be hit again until 8 frames after leaving hitstun (anti stun-lock); the follow-ups of a landing combo are the exception (4.8). Mutual hits in the same tick both land.
6. Apply damage, pushback, hitstun/blockstun, statuses, hitstop (`hitstopHit` / `hitstopBlock`), meter gain, events.
7. Tick statuses (LEAK damage, durations, WARMUP ramp).
8. Resolve pushbox overlap and clamp to arena. Update facing.
9. Check KO and the round timer.
10. Emit snapshot.

### 4.5 Damage, block, meter

- Unblocked hit: `damage * damageMultiplier * defender.damageTakenMultiplier * attacker warm-up factor`, rounded.
- `damageMultiplier` (`globals.json`, 2.0) scales all damage: punches, ults, chip and LEAK ticks. The damage values in `characters.json` are before it. Raise it if rounds still run out of time.
- Blocked hit on a blockable attack: `damage * blockChipRatio` (0.15) and `blockstun`. Attacks flagged `unblockable` / `ignoresBlock` ignore the block state.
- Ult meter 0–100. Gain: `+meterPerDamageDealt * damage` for the attacker, `+meterPerDamageTaken * damage` for the defender (applies to blocked chip too, using chip damage). Meter is **not** gained from DoT.
- Moving also fills the meter, slowly: `meterPerSecondMoving` (2.0, so 50 s of constant movement from empty) while walking either way or jumping. Only real displacement counts: standing, blocking, pushing into a wall, hitstop, intro and KO give nothing.
- Chip damage is taken from the damage after both multipliers, then rounded once.
- A fighter in `BLOCKSTUN` keeps blocking. "From the front" is judged by the attacker's position for body attacks and by the direction of travel for entities.
- A fighter hit in the air falls while in `HITSTUN`. Pushback is applied at once.
- HUD "low memory" threshold: `hp / maxHp <= lowHpRatio` (0.25).

### 4.6 Rounds and match

- ASSUMPTION: best of 3 (`roundsToWin = 2`), 45 s per round.
- Round: `INTRO` (120 frames, "Round N" then "FIGHT!") → `FIGHT` → `KO` (150 frames, banner "K.O." / "Time out").
- Timeout: the larger share of one's own max HP (`hp / maxHp`) wins the round, not the larger number. Equal shares, or both fighters KO'd on the same tick: the round is replayed once; if that also ties, a server-side coin flip picks the round winner (either slot). Between rounds HP is restored to full. The ult meter carries over to the next round of the same match (a replayed round too) and starts at 0 in a new match.
- Match ends when a slot reaches `roundsToWin`. Then phase `RESULT`.

### 4.7 Statuses

- **REVERSED** (PyCharm ult): the server swaps LEFT/RIGHT of the victim's inputs for `durationFrames`. The controller is informed only to mirror the joystick graphic and show a banner; **the client must never invert input itself** (double inversion).
- **LEAK** (CLion ult): `tickDamage` HP every 60 frames for `durationFrames`, not blockable, can KO. Display: drip trail on the fighter and a drop icon next to the HP bar. It is applied by a drop that hits, and by the **puddle** a missed drop leaves (see the ult kinds in 5.2).
- **WARMUP** (IntelliJ passive): at round start walk speed and damage dealt start at `startFactor` and ramp linearly to 1.0 over `durationFrames`. Emits `warmup_done`.
- "Round start" for `WARMUP` is the start of the round's `FIGHT` phase, after `INTRO`. Applying a status that is already active restarts it. No status carries over to the next round.
- **GUARD_BROKEN** (all combos): the fighter cannot block for `guardBreakFrames` (300, 5 s). Holding down does nothing, so a diagonal walks instead. Display: a broken shield over the head, `Block disabled` by the HP bar and a `P# GUARD BROKEN` strip.

### 4.8 Combos

Every character has a combo of three hits: `punch`, then the two entries of `combo` in `characters.json`, each with its own damage, timing, hitbox and pushback.

- **Chaining:** a `PUNCH` press during hit 1 or 2 queues the next hit. A press up to `comboWindowFrames` (21, 350 ms) after the punch ended also continues. Otherwise the next press starts again at hit 1, as does the press after hit 3. A miss or a block does not stop the chaining.
- **Ending:** being hit (also in blockstun), jumping, using the ult or a new round resets the combo. Walking and holding block keep the window open.
- **Landing:** if a punch hits cleanly, a queued follow-up starts right after the active frames, skipping the recovery, so the victim cannot recover in between. The follow-up of a clean hit may hit a victim who is in hitstun or in the anti stun-lock grace. A new combo may not.
- **Guard break:** three clean hits in a row (the whole combo, none blocked or missed) give the victim `GUARD_BROKEN`.
- The third hits of IntelliJ (thrown test tube) and PyCharm (venom spit) are long-reach melee hits: they are not projectiles and cannot be dodged once active. The flying tube and venom are only drawn; the tube's splash does no damage.

---

## 5. Data files

### 5.1 `data/globals.json`

```json
{
  "tickHz": 60,
  "arena": { "width": 1920, "height": 1080, "floorY": 900, "minX": 100, "maxX": 1820, "spawnX": [560, 1360] },
  "physics": { "jumpVelocity": 26, "gravity": 1.0, "airPassHeight": 60,
               "hurtbox": { "width": 120, "height": 300 }, "pushbox": { "width": 100, "height": 300 } },
  "combat": { "blockChipRatio": 0.15, "hitstopHit": 5, "hitstopBlock": 3, "stunLockGraceFrames": 8,
              "ultMeterMax": 100, "meterPerDamageDealt": 0.15, "meterPerDamageTaken": 0.25, "meterPerSecondMoving": 2.0,
              "lowHpRatio": 0.25, "inputBufferFrames": 4, "backWalkMultiplier": 0.6,
              "damageMultiplier": 2.0, "comboWindowFrames": 21, "guardBreakFrames": 300 },
  "match": { "roundsToWin": 2, "roundSeconds": 45, "introFrames": 120, "koFrames": 150 },
  "timing": { "lobbyBannerMs": 2000, "selectIdleKickMs": 300000, "afterLockMs": 1500,
              "loadingMinMs": 7000, "resultMinMs": 12000, "idleKickMs": 300000,
              "reconnectGraceMs": 8000, "queueConfirmMs": 20000, "arenaShuffleMs": 4500, "versusMs": 5500 },
  "funnel": { "url": "https://www.jetbrains.com/", "label": "Try JetBrains IDEs free" }
}
```

### 5.2 `data/characters.json`

`punch` is the first hit of the combo and `combo` holds the second and third (4.8). Hitbox convention (facing right, mirrored when facing left): `offsetX` = distance from fighter center to the box's near edge, `offsetY` = height of the box bottom above the feet. A projectile's `spawnOffsetX` is measured the same way, and its `entityKind` is the `kind` sent in `snap`. Projectile and delayed-strike ults need `recovery` > 0. `ui` values (1–5) only drive the stat bars on the select screen.

```json
{
  "characters": [
    {
      "id": "clion", "name": "CLion", "title": "Chrome Seal", "language": "C/C++",
      "tagline": "Fastest. Every miss hurts.",
      "ui": { "speed": 5, "power": 3, "defense": 1, "range": 2 },
      "stats": { "hp": 600, "walkSpeed": 9, "damageTakenMultiplier": 1.0 },
      "punch": { "damage": 25, "startup": 4, "active": 3, "recovery": 9, "whiffExtraRecovery": 10,
                 "hitbox": { "offsetX": 60, "offsetY": 130, "width": 150, "height": 80 },
                 "hitstun": 12, "blockstun": 8, "pushbackHit": 20, "pushbackBlock": 40 },
      "combo": [
        { "damage": 22, "startup": 5, "active": 3, "recovery": 10, "whiffExtraRecovery": 10,
          "hitbox": { "offsetX": 60, "offsetY": 130, "width": 180, "height": 80 },
          "hitstun": 14, "blockstun": 8, "pushbackHit": 20, "pushbackBlock": 40 },
        { "damage": 38, "startup": 8, "active": 4, "recovery": 18, "whiffExtraRecovery": 12,
          "hitbox": { "offsetX": 60, "offsetY": 100, "width": 210, "height": 140 },
          "hitstun": 24, "blockstun": 12, "pushbackHit": 140, "pushbackBlock": 60 }
      ],
      "ult": { "id": "memory_leak", "name": "Memory Leak", "kind": "projectile",
               "startup": 14, "recovery": 22,
               "projectile": { "entityKind": "leak_drop", "spawnOffsetX": 80, "speed": 24, "width": 110, "height": 90, "bottom": 120, "lifetimeFrames": 34, "pierces": false,
                               "puddle": { "entityKind": "leak_puddle", "width": 220, "height": 20, "durationFrames": 360 } },
               "damage": 35, "blockable": true,
               "status": { "name": "LEAK", "durationFrames": 480, "tickDamage": 10, "tickEvery": 60 },
               "hitstun": 16, "blockstun": 10, "pushbackHit": 80, "pushbackBlock": 50 },
      "passive": null,
      "defeat": { "error": "Segmentation fault (core dumped)", "traits": "fastest, misses hurt", "message": "Pick your shots." },
      "victory": { "title": "Exit code 0", "message": "Fast, clean, nothing leaked on your side." }
    },
    {
      "id": "intellij", "name": "IntelliJ IDEA", "title": "The Scientist", "language": "Java/Kotlin",
      "tagline": "Strong, slow start. Predicts everything.",
      "ui": { "speed": 2, "power": 5, "defense": 5, "range": 3 },
      "stats": { "hp": 900, "walkSpeed": 5.5, "damageTakenMultiplier": 1.0 },
      "punch": { "damage": 40, "startup": 9, "active": 4, "recovery": 16, "whiffExtraRecovery": 0,
                 "hitbox": { "offsetX": 60, "offsetY": 130, "width": 170, "height": 90 },
                 "hitstun": 14, "blockstun": 9, "pushbackHit": 20, "pushbackBlock": 45 },
      "combo": [
        { "damage": 30, "startup": 7, "active": 4, "recovery": 16, "whiffExtraRecovery": 0,
          "hitbox": { "offsetX": 60, "offsetY": 60, "width": 190, "height": 100 },
          "hitstun": 16, "blockstun": 9, "pushbackHit": 20, "pushbackBlock": 45 },
        { "damage": 45, "startup": 10, "active": 5, "recovery": 24, "whiffExtraRecovery": 0,
          "hitbox": { "offsetX": 60, "offsetY": 120, "width": 490, "height": 100 },
          "hitstun": 26, "blockstun": 14, "pushbackHit": 160, "pushbackBlock": 70 }
      ],
      "ult": { "id": "generate_boilerplate", "name": "Generate Boilerplate", "kind": "projectile",
               "startup": 30, "recovery": 20,
               "projectile": { "entityKind": "boilerplate", "spawnOffsetX": 100, "speed": 9, "width": 700, "height": 420, "bottom": 0, "lifetimeFrames": 150, "pierces": false },
               "damage": 120, "blockable": true,
               "hitstun": 24, "blockstun": 14, "pushbackHit": 120, "pushbackBlock": 70 },
      "passive": { "id": "warmup", "name": "JIT warm-up", "status": "WARMUP",
                   "durationFrames": 600, "startFactorSpeed": 0.7, "startFactorDamage": 0.8 },
      "defeat": { "error": "NullPointerException", "traits": "strong, slow start", "message": "You attacked before warmup. Block first." },
      "victory": { "title": "0 errors, 0 warnings", "message": "Fully warmed up and unstoppable." }
    },
    {
      "id": "pycharm", "name": "PyCharm", "title": "Snake Charmer", "language": "Python",
      "tagline": "Slow, long reach. Hypnotizes.",
      "ui": { "speed": 2, "power": 2, "defense": 3, "range": 4 },
      "stats": { "hp": 750, "walkSpeed": 5, "damageTakenMultiplier": 1.0 },
      "punch": { "damage": 24, "startup": 8, "active": 4, "recovery": 14, "whiffExtraRecovery": 0,
                 "hitbox": { "offsetX": 60, "offsetY": 120, "width": 200, "height": 70 },
                 "hitstun": 13, "blockstun": 8, "pushbackHit": 20, "pushbackBlock": 40 },
      "combo": [
        { "damage": 22, "startup": 6, "active": 4, "recovery": 14, "whiffExtraRecovery": 0,
          "hitbox": { "offsetX": 60, "offsetY": 160, "width": 230, "height": 90 },
          "hitstun": 16, "blockstun": 8, "pushbackHit": 20, "pushbackBlock": 40 },
        { "damage": 34, "startup": 10, "active": 5, "recovery": 22, "whiffExtraRecovery": 0,
          "hitbox": { "offsetX": 60, "offsetY": 140, "width": 380, "height": 90 },
          "hitstun": 24, "blockstun": 12, "pushbackHit": 140, "pushbackBlock": 60 }
      ],
      "ult": { "id": "snake_charm", "name": "Snake Charm", "kind": "cone",
               "startup": 24, "active": 8, "recovery": 24,
               "hitbox": { "offsetX": 40, "offsetY": 0, "width": 700, "height": 220 },
               "damage": 15, "blockable": false,
               "status": { "name": "REVERSED", "durationFrames": 240 },
               "hitstun": 10, "blockstun": 0, "pushbackHit": 0, "pushbackBlock": 0 },
      "passive": null,
      "defeat": { "error": "IndentationError", "traits": "slow, long range", "message": "Too slow up close. Keep your distance." },
      "victory": { "title": "All tests passed", "message": "Charmed them from a safe distance." }
    },
    {
      "id": "webstorm", "name": "WebStorm", "title": "Storm Spirit", "language": "JavaScript/TypeScript",
      "tagline": "Fast and fragile. Hit and run.",
      "ui": { "speed": 4, "power": 4, "defense": 1, "range": 3 },
      "stats": { "hp": 650, "walkSpeed": 8, "damageTakenMultiplier": 1.25 },
      "punch": { "damage": 30, "startup": 4, "active": 3, "recovery": 10, "whiffExtraRecovery": 0,
                 "hitbox": { "offsetX": 60, "offsetY": 130, "width": 180, "height": 80 },
                 "hitstun": 12, "blockstun": 8, "pushbackHit": 20, "pushbackBlock": 40 },
      "combo": [
        { "damage": 28, "startup": 5, "active": 3, "recovery": 10, "whiffExtraRecovery": 0,
          "hitbox": { "offsetX": 60, "offsetY": 130, "width": 220, "height": 80 },
          "hitstun": 14, "blockstun": 8, "pushbackHit": 20, "pushbackBlock": 40 },
        { "damage": 48, "startup": 8, "active": 8, "recovery": 14, "whiffExtraRecovery": 0,
          "hitbox": { "offsetX": 60, "offsetY": 120, "width": 260, "height": 100 },
          "hitstun": 24, "blockstun": 12, "pushbackHit": 140, "pushbackBlock": 60 }
      ],
      "ult": { "id": "async_await", "name": "async / await", "kind": "delayed_strike",
               "startup": 14, "recovery": 20, "markerFrames": 45, "strikeActiveFrames": 10,
               "strike": { "width": 260, "height": 1000, "bottom": 0 },
               "damage": 180, "blockable": false,
               "hitstun": 22, "blockstun": 0, "pushbackHit": 40, "pushbackBlock": 0 },
      "passive": null,
      "defeat": { "error": "undefined is not a function", "traits": "fast, weak defense", "message": "Hit and run." },
      "victory": { "title": "Promise fulfilled", "message": "You never stood still long enough to get hit." }
    }
  ]
}
```

Ult kinds (all four must be implemented as data-driven kinds, not per-character code paths):

| kind | behavior |
|---|---|
| `dash` | After `startup`, the user moves forward `dashSpeed`/tick for `dashFrames`; the hitbox travels with them; one hit max; on hit apply damage + status; on block only chip; whiff leaves the full `recovery` |
| `projectile` | After `startup`, spawn an entity moving forward at `speed` for `lifetimeFrames`; hits once; blockable flag decides block interaction. With a `puddle`, a miss leaves one behind (below) |
| `cone` | After `startup`, a static hitbox is active for `active` frames in front of the user; `blockable:false` means block does not help; applies status on hit |
| `delayed_strike` | At the end of `startup`, record the opponent's current `x`; spawn a `strike_marker` entity there that is harmless for `markerFrames` (warning visual), then a hitbox of `strike` size is active for `strikeActiveFrames`. The caster is actionable after `recovery` while the marker keeps running. Counterplay is movement |

**Puddle** (CLion). A projectile with a `puddle` that reaches the end of its `lifetimeFrames`, or the arena's `minX`/`maxX`, without having touched the opponent lands there as an entity on the floor, `width` wide, for `durationFrames`. It deals no hit. The opponent (never the caster) gets the ult's `status` when their center is in it while they are on the floor, unless they already have that status; it is not blockable, and jumping over it is safe. A player has at most one puddle: a new miss replaces it. A drop that is blocked is used up and leaves nothing. Puddles are removed at the end of a round.

**Volley** (GoLand). A projectile with a `volley` spawns once per entry: `delayFrames` after `startup` (below `recovery`), climbing `rise` units per tick (negative falls). Each shot is its own entity with its own hit, with the ult's `damage`, `hitstun` and the rest. Once a shot of a volley has hit cleanly, the later ones of the same volley also reach the opponent during that hitstun and the grace after it. A caster interrupted before a shot never throws it. A volley cannot have a puddle.

GoLand (first values, to be tuned): 700 HP, walk speed 7.5, no damage modifier; punch and combo 24 / 22 / 38 damage, the third a dash with 380 reach; **Kunai Barrage** is three kunai of 45 damage each, blockable, 7 frames apart in a fan (`rise` 2.4, -0.5, -3.4), so from far away the climbing one can pass overhead. The exact numbers are in `data/characters.json`.

No character uses `dash` at the moment; the kind stays implemented and tested.

### 5.3 `data/tips.json`

Shown on the loading screen (random, one per match) and optionally on the result screen. `kind` is `game` or `ide`; the current list has only `ide` tips about JetBrains AI tooling, so none teaches the controls. It comes from `temp-assets/tips.ts`, and `tips.md` records the official source of each one. Keep a tip on one line, at most about 90 characters, so it reads from 10 m.

```json
{
  "tips": [
    { "id": "i1", "kind": "ide", "text": "Air runs Claude Agent, Codex, Gemini CLI and Junie side by side in one place." },
    { "id": "i2", "kind": "ide", "text": "Air can isolate each agent in its own Git worktree or Docker container." },
    { "id": "i3", "kind": "ide", "text": "Air brings no agents of its own: it detects the ones already on your machine." },
    { "id": "i4", "kind": "ide", "text": "In a JetBrains IDE with Air, double-tap Ctrl to open the prompt window." },
    { "id": "i5", "kind": "ide", "text": "ACP is an open protocol: any ACP agent can plug into JetBrains IDEs and Zed." },
    { "id": "i6", "kind": "ide", "text": "Find more agents in the ACP Agent Registry, launched by JetBrains and Zed." },
    { "id": "i7", "kind": "ide", "text": "Since 2025.2 your IDE is an MCP server: Settings | AI | MCP Server." },
    { "id": "i8", "kind": "ide", "text": "Via the IDE's MCP server, agents can run inspections and safe Rename refactorings." },
    { "id": "i9", "kind": "ide", "text": "Junie reads the code, writes a plan, makes the change, runs tests, hands you a diff." },
    { "id": "i10", "kind": "ide", "text": "Build your own IDE plugin in Kotlin with the IntelliJ Platform Plugin Template." }
  ]
}
```

Per-character "why you lost" (`defeat`) and winner (`victory`) texts live in `characters.json`, not here. The `victory` texts are placeholders (TBD design).

---

## 6. Server specification (Ktor)

Moved to [`backend/SPEC.md`](../backend/SPEC.md).

---

## 7. Display client (big screen)

Moved to [`frontend/SPEC.md`](../frontend/SPEC.md).

---

## 8. Controller client (phone)

Moved to [`phone/SPEC.md`](../phone/SPEC.md).

---

## 9. Running it and the venue checklist

### 9.1 Commands

```
./gradlew run                        # builds web (buildWeb) and starts the server on :8080
./gradlew run --args="--dev"         # dev mode (keyboard devInput, CORS)
npm run dev                          # Vite dev servers with proxy to :8080 for HMR
./gradlew test                       # server tests;   npm test             # web tests
cloudflared tunnel --url http://localhost:8080   # public HTTPS URL for phones (primary mode)
```

`buildWeb` is skipped while there is no `package-lock.json`. To start only the server (no suitable Node), use `./gradlew run -x buildWeb`.

Workflow at the venue (tunnel mode): start the server → start the tunnel → open the **tunnel URL + `/display/`** in Chrome on the laptop (fullscreen, or `--kiosk` on the HDMI display) → the QR codes automatically point at the tunnel.
Fallback (LAN mode): laptop hotspot or a travel router, open `http://<laptop-ip>:8080/display/`, QR codes point at that IP. Allow the port in the OS firewall.

### 9.2 Checklist

- Laptop on power, sleep/screensaver off, audio output set to the HDMI display, display scaling checked, TV overscan off or the safe margin verified.
- Test the tunnel's WebSocket and measure latency with at least 3 different phones (iOS Safari, Android Chrome) on **mobile data** and on Wi-Fi.
- Android may warn "Wi-Fi has no internet" on a hotspot-only network; test that the browser still reaches the laptop.
- Rehearse: queue of 5 people, a phone locking its screen mid-fight, airplane-mode reconnect, killing the display tab and reloading it.
- Have the LAN fallback verified before the event starts.
- The display and controller are plain web pages, so the display can also run on any device with a browser (laptop, TV browser, tablet), which matters for events with different hardware (mention in the pitch).

---

## 10. Milestones and acceptance criteria

**M0 — Skeleton.** Repo layout, Gradle + Vite wired, `./gradlew run` serves placeholder pages at `/display/` and `/play/`, `/api/config` works, data files load and validate, CI-less `./gradlew test` and `npm test` pass.
*Accept:* opening the three URLs works; invalid JSON in `data/` aborts startup with a clear error.

**M1 — Moving square, end to end.** Phone joystick moves a square on the display via the real WebSocket path, through a tunnel on mobile data.
*Accept:* two phones control two squares; perceived latency is fine; `?dev=1` keyboard works; reconnect restores control.

**M2 — Lobby, slots, QR, queue.** Two QR codes, `P1 READY ✓`, `LET'S FIGHT!`, idle kick, reconnect grace, FIFO queue with promotion, join URL rules of 7.3.
*Accept:* integration test for slot claim, kick, reconnect, queue promotion passes; manual test with 4 phones.

**M3 — Fight core with one placeholder character.** Everything in Section 4 using rectangles: movement, jump, punch, block, hitstop, HP, meter, rounds, timer, KO, tie handling. Fixtures + contract tests.
*Accept:* all server unit tests and the 20 000-tick invariant test pass; two people can play a full best-of-3 with rectangles.

**M4 — Full flow and HUD.** Character select (stat bars, lock-in), loading with tips, round banners, fight HUD (portraits, health and ult bars, `Low memory`), result screen (`Build successful/failed`, defeat panel, funnel button, reward code), phones' screens from 8.2.
*Accept:* a complete cycle LOBBY → RESULT → LOBBY runs repeatedly without restart; stats endpoint increments.

**M5 — The characters.** All punches, ults (the four kinds), passive WARMUP, statuses REVERSED/LEAK with their HUD/phone effects, per-character defeat data.
*Accept:* per-ult unit tests pass; each ult is playable and visibly distinct even with placeholders.

**M6 — Art, animation, audio.** Asset contract of 7.4, fallbacks verified, parallax arena, VFX, sound, hue-shifted mirror matches, defeat animations.
*Accept:* swapping any asset file changes the game with no code change; deleting an asset falls back gracefully.

**M7 — Polish and rehearsal.** Screen shake, haptics, debug overlays, README with the venue checklist, load rehearsal with 8+ phones, balance pass on `data/*.json`.
*Accept:* 30-minute soak test (repeated matches, random disconnects) without a crash or a stuck phase.

**Stretch (only after M7):** solo bot opponent (an `InputSource` interface in `game/` makes this easy), `WINNER_STAYS` playtest, Wi-Fi QR helper, Kotlin/Wasm rendering experiments (not required).

---

## 11. Assumptions and open questions (human to confirm)

| # | Topic | Current default (implemented) | Question |
|---|---|---|---|
| 1 | Match format | Best of 3 rounds, 45 s each | Is that too long for booth throughput? A single 60 s round is an easy switch (`match` in `globals.json`) |
| 2 | After a match | Both slots released, queue head becomes P1/P2, previous players rejoin via `Play again` | Prefer arcade style "winner stays" (`WINNER_STAYS=true`)? |
| 3 | Block | Decided: hold the stick down (no block button). Walking away no longer blocks | Should walking back stay slower than walking forward? |
| 4 | Mirror matches | Allowed, P2 gets a hue shift | Or forbid duplicate characters? |
| 5 | Reward / funnel | Link button on both phones; winner gets a code only if a codes file is provided | What does JetBrains actually offer (unique codes, one shared link, QR)? Final URL? |
| 6 | Art format | Spritesheet strips per state, with fallbacks | Will designers deliver full animations or only static poses? (Static poses already work via the fallback.) |
| 7 | Solo play | Not in v1 | Do you want a bot for visitors who arrive alone (stretch)? |
| 8 | Meter between rounds | Decided: carries over within a match | None |
| 9 | HUD/timer visual design | Placeholder | TBD design |
| 10 | Tip wording | The 10 sourced tips from `temp-assets/tips.ts` (see `tips.md`) | Check tip 4 ("double-tap Ctrl") on macOS before the demo. Add control tips for first-time players? |
| 11 | Idle kick | A lone player waiting in the lobby loses the slot after `idleKickMs` (5 min), since nothing can be locked yet | Stop the timer while there is no challenger? |
| 12 | Second tie | A random slot wins the round | Or should P1 always win it? |
| 13 | Solo testing | `devInput` only moves fighters in a running match; two controllers are needed to start one | Should dev mode be able to start a match from the keyboard? |
| 14 | Boilerplate projectile | 420 tall, above the jump height of about 350, so it can only be blocked | Intended? |
| 15 | Memory Leak | Decided: a thrown drop; a miss leaves a puddle for 6 s that starts the bleed. Assumed: a blocked drop leaves none, one puddle per player, no new bleed while already bleeding; startup 14, range about 800 | Do those hold up in playtesting? |
| 16 | Combos | Decided: three hits per character; the third hits of IntelliJ and PyCharm are long-reach melee; a landed combo disables block for 5 s. Assumed: PUNCH chains also on a miss or block; "three hits in a row" means one whole combo, so ults and single punches do not count; the tube splash is visual only; WebStorm's third hit deals damage once (its design shows two flashes); damage, reach and frames are first values | Do those hold up in playtesting? |
| 17 | WebStorm balance | Decided: WebStorm was weaker than CLion in everything, so async / await was buffed (damage 140 → 180, warning 54 → 45 frames); then, as that was not enough, its punch and combo too (damage 22/20/36 → 30/28/48, hitbox width 150/180/220 → 180/220/260). HP, damage taken and walk speed are unchanged: low defense, good speed, great power, medium range. At 45 frames the slowest fighters can barely walk out of it from the center | Is it now too strong? |
| 18 | IntelliJ and PyCharm balance | Decided: IntelliJ lost because it was too slow, so its walk speed went from 4.5 to 5.5; PyCharm's punch and combo were weakened (damage 28/25/40 → 24/22/34, hitbox width 250/280/470 → 200/230/380), its ult unchanged. PyCharm is now the slowest walker | Do those hold up in playtesting? |
