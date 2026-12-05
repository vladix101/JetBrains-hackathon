# JetBrains Hackathon

**MERGE CONFLICT** — a 1v1 booth fighting game. Phones are the controllers, the fight runs on a big screen.

The backend is implemented and the phone controller has a placeholder look apart from character select. The display is still a placeholder, so the game is not playable end to end yet.

Server (needs JDK 21):

```
./gradlew run                      # builds the web apps, then serves on :8080
./gradlew run -x buildWeb          # server only, e.g. without a suitable Node
./gradlew run --args="--dev"       # dev mode: devInput, CORS, data files reloaded on change
./gradlew test                     # server tests
```

Options and environment variables are listed in [backend/SPEC.md](backend/SPEC.md), 6.2.

Phone app (needs Node 22+):

```
npm install
npm test           # unit tests
npm run build      # outputs to backend/src/main/resources/static/play
npm run dev        # Vite dev server on /play/, proxies to a server on :8080
```

The final design goes in [phone/src/theme.css](phone/src/theme.css); its header lists the available class names and variables.

| Folder | Part | Specification |
|---|---|---|
| `backend/` | Kotlin + Ktor server, game simulation | [backend/SPEC.md](backend/SPEC.md) |
| `frontend/` | Display app (big screen) | [frontend/SPEC.md](frontend/SPEC.md) |
| `phone/` | Controller app (phones) | [phone/SPEC.md](phone/SPEC.md) |
| `shared/` | TypeScript protocol types used by `frontend/` and `phone/` | |
| `data/` | Game data (JSON) | |
| `protocol-fixtures/` | Example protocol messages for contract tests | |

Start with the [main specification](docs/SPEC.md): overview, protocol, game rules, data files, milestones.

## Credits

Title font: ["Hyper Street Fighter 2 (Color)"](https://fontstruct.com/fontstructions/show/1957929) by Patrick H. Lauke, licensed under [CC BY 3.0](http://creativecommons.org/licenses/by/3.0/).
