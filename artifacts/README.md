# Design artifacts

Snapshots of the design pages the game is built from, downloaded 2026-12-05. The pages
online will change; these show what the current code follows. Each is one self-contained
file (art included as data URIs): open it in a browser. The hosting site's runtime script
is removed, nothing else is changed.

| File | What | Source |
|---|---|---|
| `terminal-arena.html` | Arena background | https://claude.ai/artifact/EPYnQ8jT3S1voXyXu2swYs |
| `city-arena.html` | Second arena background | https://claude.ai/artifact/435ASadZopEPueb9bPudRA |
| `hud.html` | Fight HUD (health and ult bars, portraits, pips, timer) | https://claude.ai/artifact/PATcvfngRbwuvA7LYVTdgv |
| `japan-arena.html` | Japan arena background | https://claude.ai/artifact/KiXFe5g4fBGkvPQMQS5qMR |
| `mountains-arena.html` | Mountains arena background | https://claude.ai/artifact/27RU7screorqNDNQ13Nzn4 |
| `motherboard-arena.html` | Motherboard arena background | https://claude.ai/artifact/FRuEK4cebWcqiZhWu87XBo |
| `controller.html` | Fight controller on the phone | https://claude.ai/artifact/Nvi3G4eJyejn7GM49Ehep7 |
| `sakura-arena.html` | Sakura arena background | https://claude.ai/artifact/UUZaycmcoghT4sBi8jeiqy |
| `intellij-character.html` | IntelliJ IDEA sprites | https://claude.ai/artifact/6cddecK4tND2AGKkxfuCtt |
| `intellij-combo.html` | IntelliJ IDEA combo | https://claude.ai/artifact/TMuvhsDkpbCnm1pSKSrW8V |
| `intellij-ult.html` | Generate Boilerplate | https://claude.ai/artifact/75YFNq8BDFVTiajg7EzNtc |
| `pycharm-character.html` | PyCharm sprites | https://claude.ai/artifact/6ZGznawC4xCEaHeFEecqLd |
| `pycharm-combo.html` | PyCharm combo | https://claude.ai/artifact/Bb8WoibbACXKNRH7zqNoVU |
| `pycharm-ult.html` | Snake Charm | https://claude.ai/artifact/6WTW12GfTZ7hE9xHGDt9Pf |
| `webstorm-character.html` | WebStorm sprites and combo | https://claude.ai/artifact/AnSNHCVq8Azgh7YYUdvf3d |
| `webstorm-ult.html` | async / await | https://claude.ai/artifact/1bREYYTP4zpowMbVobB9iR |
| `clion-character.html` | CLion sprites and combo | https://claude.ai/artifact/42RSmLs1DUoHNFMLaVnUqx |
| `clion-ult.html` | Memory Leak, one variant; the second is still to come | https://claude.ai/artifact/HGZZGF1qsaWUF7GNQPaCmT |
| `goland-character.html` | GoLand sprite and poses | https://claude.ai/artifact/FUgh2UwuD2yC27r27hvdwj |
| `goland-combo.html` | GoLand combo | https://claude.ai/artifact/8ucKZcs5r7jPrCiaXAiDKm |
| `goland-ult.html` | Kunai Barrage | https://claude.ai/artifact/YPL2JZJCAmYFB52THMw1FP |
| `intellij-jump.html` | IntelliJ IDEA jump | https://claude.ai/artifact/VnLFjAzasbrRoX9j3yaQJW |
| `pycharm-jump.html` | PyCharm jump | https://claude.ai/artifact/UYPjMUvNNX2aunwXAetYCD |
| `clion-jump.html` | CLion jump | https://claude.ai/artifact/EkNQJjUcLbQEZZzP33RtEc |
| `webstorm-jump.html` | WebStorm jump | https://claude.ai/artifact/PeQjEY6YK7pN5F5AYERBzc |
| `goland-jump.html` | GoLand jump | https://claude.ai/artifact/PkbwnPBJ62gBKZGJVYbzoS |

When a design changes, compare the new page with the copy here before replacing it, so the
difference shows what to change in the game. Where the art goes is described in
[`frontend/SPEC.md`](../frontend/SPEC.md), 7.4.

`extract_arenas.py` writes the pictures and data of the Japan, Mountains and Motherboard arenas
into the display's assets; run it again after replacing one of those pages.

The IntelliJ and PyCharm combo pages animate their sprites in code. `bake_combos.py` turns those
poses into rows of the two sprite sheets; run it again after replacing either sheet.

The jump pages also pose their art in code. `bake_jumps.py` makes the strips of the first four
characters from the first idle frame of their sheets, `bake_goland.py` GoLand's; the effects they leave on
the floor are ported to `frontend/src/render/jumpFx.ts`.

The GoLand pages hold one still sprite that they pose in code. `bake_goland.py` makes her sheets, guard,
kunai, pop-up and portraits from `goland-character.html`, with the poses of all three pages copied into the
script (but it bends the figure rather than cutting it apart, which left gaps): after a page changes, carry the new numbers over and run it again. Her `manifest.json` is written by hand.
