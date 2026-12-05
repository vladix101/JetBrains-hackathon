# MERGE CONFLICT — Backend specification (Ktor server)

Part of [the main specification](../docs/SPEC.md). Read that first: Sections 2 (architecture), 3 (protocol), 4 (game rules), 5 (data files) apply here.
Section numbers are shared across all spec files, so "Section 3" or "9.1" mean the main spec unless the number starts with 6.

---

## 6. Server specification (Ktor)

### 6.1 Package layout

```
com.mergeconflict
  Application.kt        // main(), config parsing, module wiring
  config/AppConfig.kt   // CLI args + env
  config/Lan.kt         // LAN IPv4 detection, join base URL
  net/Routes.kt         // static, REST, WS endpoints
  net/Messages.kt       // sealed @Serializable message classes (match Section 3 exactly)
  net/Connection.kt     // wrapper around a WS session: outbound Channel, rate limiting
  app/GameActor.kt      // the single coroutine that owns everything below; runs the game loop
  app/GameState.kt      // all mutable state and message routing, synchronous and testable without sockets
  app/Ports.kt          // ClientPort and Clock, so app/ can be tested with fakes
  app/Rewards.kt  app/Stats.kt
  app/Lobby.kt          // slots, queue, idle/reconnect timers
  app/Flow.kt           // phase machine: LOBBY → SELECT → LOADING → FIGHT → RESULT
  game/                 // PURE KOTLIN, no ktor imports
    Match.kt  Fighter.kt  Combat.kt  Physics.kt  Entities.kt  Statuses.kt  Input.kt
    Snapshot.kt         // the wire shape of `snap` and its events
  data/Defs.kt          // CharacterDef, Globals, TipDef + loader/validator
  data/DataStore.kt     // holds the loaded data; reloads it in dev
```

### 6.2 Configuration (CLI args and/or env, args win)

| Name | Default | Meaning |
|---|---|---|
| `PORT` | 8080 | Listen port |
| `BIND` | 0.0.0.0 | Must not be localhost-only, phones connect from outside |
| `DEV` / `--dev` | false | Allows `devInput`, permissive CORS, verbose logs |
| `PUBLIC_BASE_URL` | unset | Optional override for join URLs (see 7.3). Normally not needed |
| `DATA_DIR` | `./data` | Where JSON data files are read from (hot-reloadable in dev) |
| `WINNER_STAYS` | false | After a match, winner keeps their slot (ASSUMPTION: both slots are released) |
| `REWARD_CODES_FILE` | unset | If set, one unused code is attached to the winner's `funnel.code` |

On startup log: the bound port, detected LAN IPv4 addresses, and the three URLs a human needs (`/display/`, `/play/?slot=1`, `/api/config`). Fail fast with a clear message if a data file is invalid.

- Arguments are the lower-case names with dashes: `--port 9000` or `--port=9000`, `--public-base-url`, `--reward-codes-file`, and so on. `--dev` and `--winner-stays` need no value. An unknown option or a bad value aborts startup.
- LAN detection lists private addresses first and puts virtual interfaces (Docker, VM bridges) last.
- Hot reload (dev only): the files are re-read on REST requests and when a match moves into character select or back to the lobby, so a running match never changes. A broken edit is logged and the last good data stays.
- While a web app has no build output, `/display/` or `/play/` serves a placeholder page.

### 6.3 Concurrency and game loop

- One `GameActor` coroutine on a dedicated single-thread dispatcher. WS handlers translate frames into `ActorMsg` objects and send them via `Channel`. Outbound per-connection channels are `CONFLATED` for `snap`/`hud` and buffered for the rest, so a slow phone can never stall the loop.
- Fixed timestep with an accumulator: `acc += now - last; while (acc >= tickNs && steps < 5) { step(); acc -= tickNs }`. Sleep ≤ 1 ms between iterations. The loop must tolerate jittery wakeups (Windows timer granularity). If it falls more than 5 ticks behind, drop the backlog and log a warning.
- Simulation runs only in `FIGHT`. In other phases the actor idles on its channel with timers (`delay`) for phase timeouts.
- Events of a replaced (conflated) snapshot are carried into the newer one, so no VFX or sound event is lost.
- A phase change away from `FIGHT` discards pending `snap`/`hud`. A client that lets 64 other messages pile up is disconnected.

### 6.4 Lobby, slots, queue (precise rules)

- Two slots, each `EMPTY` or `OCCUPIED(clientId)`. A controller joins with `hello{slot}`:
  - `slot` given and free (and phase is LOBBY): claim it → `you{SLOT}`.
  - `slot` given but taken, or phase is not LOBBY, or `slot` is null: append to the FIFO **queue** (max 20; beyond that `error{code:"queue_full"}`) → `you{QUEUED, queuePos}`.
  - Same `clientId` already known: re-attach to its previous slot/queue position (reconnect), cancel its grace timer.
- The lobby shows `READY` for an occupied slot (`P1 READY ✓`). When both slots are occupied: banner `LETS_FIGHT` for `lobbyBannerMs`, then `CHARACTER_SELECT`.
- A disconnected controller keeps its slot for `reconnectGraceMs` (8 s), then the slot is freed and the queue head is promoted. In `FIGHT`, a disconnect pauses the match up to the grace period, then the disconnected player forfeits (opponent wins, `reason:"forfeit"`).
- **Idle kick:** occupying a slot without locking a character within `idleKickMs` (5 min), or being promoted from the queue and not responding within `queueConfirmMs` (20 s; any message from the phone counts, except a heartbeat `ping{auto:true}`), frees the slot with `you{IDLE, reason:"idle_timeout"}` and promotes the next in queue.
- Queue promotion happens whenever a slot frees in LOBBY or when a match ends. Promoted phones receive `you{SLOT, slot}` and a short vibration (`haptic`).
- After `RESULT` (≥ `resultMinMs`) both slots are released (unless `WINNER_STAYS`), queue head → P1, next → P2, others keep their order. Players from the finished match who want to play again send `queue` (the result screen has a button) and go to the back.

How the rules above are applied:

- In `LOBBY` nobody waits in line while a slot is free: the first connected person in the queue takes it, also right after saying hello (for example from the queue-only `/play/` link). Someone seated the moment they join gets no confirm timer and no haptic.
- The `idleKickMs` timer only runs in `LOBBY` and restarts when the match returns there; character select has its own, much longer limit (6.5). As written, it also kicks a lone player who is waiting for a challenger (main spec, Section 11).
- Losing a player in `CHARACTER_SELECT`, `ARENA_SELECT` or `LOADING` (leave, or grace expired) returns to `LOBBY`; the other player keeps the slot.
- Queued phones have the same reconnect grace. A disconnected one keeps its place but is skipped for promotion.
- Sending `leave` during `FIGHT` forfeits immediately. Both players then get `you.reason = "forfeit"`.
- `queue` during `RESULT` gives up the slot at once and joins the back of the line (ignored for the winner with `WINNER_STAYS`).
- Players released after a match get `you{IDLE, reason:"match_over"}`.
- A second connection with the same `clientId` replaces the first, which gets `error{code:"replaced"}` and is closed. The client should not reconnect after that.

### 6.5 Character select

- Each player sends `select` freely (changes allowed until locked) and `lock{locked:true}`. Unlock allowed until both are locked.
- Both locked → wait `versusMs` (5500), while the display reveals and announces the matchup ([frontend spec](../frontend/SPEC.md) 7.2) → `ARENA_SELECT`. The announcement takes up to about 5 s, so do not set it much lower.
- Nobody is ever locked in automatically. The phase lasts until both players lock, or one is gone (back to `LOBBY`).
- A player who has not locked and sends no `select` or `lock` for `selectIdleKickMs` (5 min) is removed with `you{IDLE, reason:"idle_timeout"}`. A locked player waiting for the opponent is never removed. No countdown is sent to clients.
- ASSUMPTION: both players may pick the same character (mirror match). The display tints P2's sprite (hue shift) so the fighters are distinguishable.

### 6.5.1 Arena select

- Same rules as character select, with `selectArena` in place of `select`: free changes until locked, `lock`, no automatic pick, the same `selectIdleKickMs` removal. The idle timers restart on entry. A `lock` without an arena is ignored.
- Both locked → the arena is decided at once and sent as `outcome`. Same choice: that arena, `shuffled:false`, `ms` = `afterLockMs`. Different choices: one of **the two chosen**, at random with equal odds, `shuffled:true`, `ms` = `arenaShuffleMs` (4500). After `ms` → `LOADING`.
- The arena changes no rules; the server only stores it and sends it in `LOADING`, `FIGHT` and `RESULT`.

### 6.6 Loading and result

- `LOADING`: choose a random tip (alternate `game`/`ide` kinds; if there is none of that kind, any tip), send `phase LOADING` with `minMs`; transition to `FIGHT` after `minMs` and after the display reports readiness (display sends nothing; just wait `minMs`).
- `RESULT`: build the payload from the loser's `defeat`; attach `funnel`. If `REWARD_CODES_FILE` is set, pop the next unused code, include it only in the winner's controller message, and append it to `issued-codes.log` (timestamp, clientId, code). If codes run out, omit `code` silently.
- Update in-memory stats (`matches`, `picks`, `wins`) for `GET /api/stats`.
- Forfeited matches count in the stats and earn the winner a code.
- Codes already listed in `issued-codes.log` are never issued again, also after a restart. If the log cannot be written, no code is issued.

### 6.7 Validation and robustness

- Reject or ignore: messages from a controller not owning the slot referenced, `select` outside CHARACTER_SELECT, unknown characters, malformed JSON (log, drop, keep the socket unless frames are oversize).
- Input bits are masked to the 6 defined bits.
- WebSocket ping/pong every 5 s, timeout 10 s, so a phone that vanished is noticed quickly.
- A phone's disconnect and a second connection with the same `clientId` are logged at INFO (first 8 characters of the `clientId`).
- Never throw out of the actor loop: catch per-message, log, continue.
- Controller messages before `hello` are ignored. A wrong protocol version gets `error{code:"protocol_version"}`, an invalid `hello` (blank or over-long `clientId`, bad slot) gets `error{code:"bad_message"}`; both close the socket.
- The 120 msgs/s limit applies to every connection, display included.

### 6.8 Server tests (must exist)

- Unit tests for `game/`: hit/hurtbox math, startup/active/recovery timing, combo chaining and guard break, block vs unblockable, chip damage, meter gain, each ult kind, LEAK DoT and KO by DoT, REVERSED input swap, WARMUP ramp, round timer/timeout/ties, facing rules, jump-over, no stun-lock.
- A headless simulation test: 20 000 ticks of random inputs for all character pairs; assert invariants (`0 ≤ hp ≤ max`, `x` within arena, no negative frames, no exceptions).
- Contract test for all `protocol-fixtures/`.
- Integration test with Ktor `testApplication`: one display + two fake controllers complete lobby → select → fight (scripted inputs until KO) → result, plus a reconnect case and a queue-promotion case.
