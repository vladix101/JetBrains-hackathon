# Protocol fixtures

One JSON file per message type, `<type>[.<variant>].json` (docs/SPEC.md, 3.8). The part before the first
dot is the `t` field, except for `phase.*`, whose variant is the phase.

| Direction | Files |
|---|---|
| Controller → Server | `hello`, `hello.queue_only`, `select`, `selectArena`, `lock`, `input`, `queue`, `leave`, `ping` |
| Display → Server | `hello.display`, `devInput` (plus `ping`) |
| Server → Controller | `you*`, `phase*`, `hud`, `haptic`, `pong`, `error` |
| Server → Display | `phase*`, `snap`, `pong` |
