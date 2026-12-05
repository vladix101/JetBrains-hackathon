# Character select screen (Phaser 3, 1920x1080, pixel-art arcade style)

- `mockup.png` – P1 choosing (PyCharm in spotlight). `mockup-ready.png` – P1 pressed READY, waiting for P2.
  Both are real screenshots of this code, not a drawing.
- `src/characters.ts` – **all fighter data** (stats 1–5, strengths/weaknesses, ultimate, color). Starting values, tune here.
- `src/CharacterSelectScene.ts` – the scene. Left: stat bars (SPEED, HP, POWER, CHARGE). Right: strengths/weaknesses + ultimate.
  Center: spotlighted fighter, neighbours shrunk and greyed (carousel). Bottom: READY button.
- `src/pixelui.ts` – pixel UI helpers (4 px grid): framed panels, beveled blocks, stepped arrows/spotlight, scanlines, pixelated background.
- `src/fonts.ts` – **fonts in one place** (`FONTS`). To swap the font, change the `url` there; nothing else.
- `src/placeholders.ts` – runtime pixel-art silhouettes (73x112 grid, x4) for fighters without art (IntelliJ, WebStorm, CLion).
  When real art exists: put `<key>.png` (292x448, origin bottom-center) in `assets/characters/` and set `spriteKey` in characters.ts.
- `src/main.ts` + `public/index.html` – standalone demo.

## Assets (local, no CDN)
Copy into `public/assets/`:
- `arena/arena-bg.png` from `../arena-bg/`
- `characters/pycharm-idle.png` from `../characters/pycharm/`
- `fonts/` – included:
  - `hyper-street-fighter-2-color.colr.ttf` – font from the design doc, used for the title. Color font: colors are baked in.
  - `hyper-street-fighter-2-mono.ttf` – our monochrome derivative (blue shadow layer removed, COLR/CPAL dropped with fontTools) so body text can be tinted.
  - `license.txt`, `readme.txt` – must stay next to the font (archive requirement).
  - Credit (CC BY 3.0, needed in the game credits/README): "Hyper Street Fighter 2 (Color)" by Patrick H. Lauke, fontstruct.com/fontstructions/show/1957929. Mono version modified by our team.
  - Brand note: the font name contains "Street Fighter" and recreates the SF2 lettering. If that becomes a problem, swap the url in `fonts.ts` to an OFL pixel font (e.g. Press Start 2P).

## Run the demo
```
npm install
npm run build
npx http-server public   # or WebStorm: right-click public/index.html → Open in Browser
```
Keys: ←/→ or A/D rotate, Enter/Space = READY. URL params: `?index=1`, `?player=P2`, `?state=ready`, `?state=both`.

## Hooking it to the server
```ts
const s = game.scene.getScene('CharacterSelect') as CharacterSelectScene;
s.prev(); s.next(); s.confirm(); s.setOpponentReady(true);
s.events.on('selection-changed', c => ...); s.events.on('ready', c => ...); s.events.on('both-ready', c => ...);
```
Game config must have `pixelArt: true` (see main.ts). Selection is locked after READY. Start the scene with `{ player: 'P1' | 'P2', keyboard: false }` when phones drive it.
