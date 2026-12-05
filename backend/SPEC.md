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
  net/Routes.kt         // static, REST, WS endpoints
  net/Messages.kt       // sealed @Serializable message classes (match Section 3 exactly)
  net/Connection.kt     // wrapper around a WS session: outbound Channel, rate limiting
  app/GameActor.kt      // the single coroutine that owns everything below
  app/Lobby.kt          // slots, queue, idle/reconnect timers
  app/Flow.kt           // phase machine: LOBBY → SELECT → LOADING → FIGHT → RESULT
  game/                 // PURE KOTLIN, no ktor imports
    Match.kt  Fighter.kt  Combat.kt  Physics.kt  Entities.kt  Statuses.kt  Input.kt
  data/Defs.kt          // CharacterDef, Globals, TipDef + loader/validator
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

### 6.3 Concurrency and game loop

- One `GameActor` coroutine on a dedicated single-thread dispatcher. WS handlers translate frames into `ActorMsg` objects and send them via `Channel`. Outbound per-connection channels are `CONFLATED` for `snap`/`hud` and buffered for the rest, so a slow phone can never stall the loop.
- Fixed timestep with an accumulator: `acc += now - last; while (acc >= tickNs && steps < 5) { step(); acc -= tickNs }`. Sleep ≤ 1 ms between iterations. The loop must tolerate jittery wakeups (Windows timer granularity). If it falls more than 5 ticks behind, drop the backlog and log a warning.
- Simulation runs only in `FIGHT`. In other phases the actor idles on its channel with timers (`delay`) for phase timeouts.

### 6.4 Lobby, slots, queue (precise rules)

- Two slots, each `EMPTY` or `OCCUPIED(clientId)`. A controller joins with `hello{slot}`:
  - `slot` given and free (and phase is LOBBY): claim it → `you{SLOT}`.
  - `slot` given but taken, or phase is not LOBBY, or `slot` is null: append to the FIFO **queue** (max 20; beyond that `error{code:"queue_full"}`) → `you{QUEUED, queuePos}`.
  - Same `clientId` already known: re-attach to its previous slot/queue position (reconnect), cancel its grace timer.
- The lobby shows `READY` for an occupied slot (`P1 READY ✓`). When both slots are occupied: banner `LETS_FIGHT` for `lobbyBannerMs`, then `CHARACTER_SELECT`.
- A disconnected controller keeps its slot for `reconnectGraceMs` (8 s), then the slot is freed and the queue head is promoted. In `FIGHT`, a disconnect pauses the match up to the grace period, then the disconnected player forfeits (opponent wins, `reason:"forfeit"`).
- **Idle kick:** occupying a slot without locking a character within `idleKickMs` (45 s), or being promoted from the queue and not responding within `queueConfirmMs` (20 s; any message from the phone counts), frees the slot with `you{IDLE, reason:"idle_timeout"}` and promotes the next in queue.
- Queue promotion happens whenever a slot frees in LOBBY or when a match ends. Promoted phones receive `you{SLOT, slot}` and a short vibration (`haptic`).
- After `RESULT` (≥ `resultMinMs`) both slots are released (unless `WINNER_STAYS`), queue head → P1, next → P2, others keep their order. Players from the finished match who want to play again send `queue` (the result screen has a button) and go to the back.

### 6.5 Character select

- Each player sends `select` freely (changes allowed until locked) and `lock{locked:true}`. Unlock allowed until both are locked.
- Both locked → wait `afterLockMs` (1500) → `LOADING`. If `selectTimeoutMs` (25 s) elapses, auto-lock a random character for anyone undecided and proceed.
- ASSUMPTION: both players may pick the same character (mirror match). The display tints P2's sprite (hue shift) so the fighters are distinguishable.

### 6.6 Loading and result

- `LOADING`: choose a random tip (alternate `game`/`ide` kinds), send `phase LOADING` with `minMs`; transition to `FIGHT` after `minMs` and after the display reports readiness (display sends nothing; just wait `minMs`).
- `RESULT`: build the payload from the loser's `defeat`; attach `funnel`. If `REWARD_CODES_FILE` is set, pop the next unused code, include it only in the winner's controller message, and append it to `issued-codes.log` (timestamp, clientId, code). If codes run out, omit `code` silently.
- Update in-memory stats (`matches`, `picks`, `wins`) for `GET /api/stats`.

### 6.7 Validation and robustness

- Reject or ignore: messages from a controller not owning the slot referenced, `select` outside CHARACTER_SELECT, unknown characters, malformed JSON (log, drop, keep the socket unless frames are oversize).
- Input bits are masked to the 5 defined bits.
- WebSocket ping/pong every 15 s, timeout 30 s.
- Never throw out of the actor loop: catch per-message, log, continue.

### 6.8 Server tests (must exist)

- Unit tests for `game/`: hit/hurtbox math, startup/active/recovery timing, block vs unblockable, chip damage, meter gain, each ult kind, LEAK DoT and KO by DoT, REVERSED input swap, WARMUP ramp, round timer/timeout/ties, facing rules, jump-over, no stun-lock.
- A headless simulation test: 20 000 ticks of random inputs for all character pairs; assert invariants (`0 ≤ hp ≤ max`, `x` within arena, no negative frames, no exceptions).
- Contract test for all `protocol-fixtures/`.
- Integration test with Ktor `testApplication`: one display + two fake controllers complete lobby → select → fight (scripted inputs until KO) → result, plus a reconnect case and a queue-promotion case.
