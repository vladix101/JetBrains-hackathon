# JetBrains Hackathon

**MERGE CONFLICT** — a 1v1 booth fighting game. Phones are the controllers, the fight runs on a big screen.

The project is currently a skeleton: source files are placeholders and nothing builds or runs yet.

| Folder | Part | Specification |
|---|---|---|
| `backend/` | Kotlin + Ktor server, game simulation | [backend/SPEC.md](backend/SPEC.md) |
| `frontend/` | Display app (big screen) | [frontend/SPEC.md](frontend/SPEC.md) |
| `phone/` | Controller app (phones) | [phone/SPEC.md](phone/SPEC.md) |
| `shared/` | TypeScript protocol types used by `frontend/` and `phone/` | |
| `data/` | Game data (JSON) | |
| `protocol-fixtures/` | Example protocol messages for contract tests | |

Start with the [main specification](docs/SPEC.md): overview, protocol, game rules, data files, milestones.
