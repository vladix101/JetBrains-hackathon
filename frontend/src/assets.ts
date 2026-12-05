// Character art, loaded from assets/characters/<id>/manifest.json (7.4).
// Everything is optional: whatever is missing is drawn procedurally instead.

import { CHARACTER_IDS, type CharacterId, type FighterState, type StatusName } from '@merge-conflict/shared/constants';
import type { StateDef } from './render/anim';

export interface FxStrip {
  right: string;
  left?: string;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  frameMs: number;
}

export interface Manifest {
  frameWidth: number;
  frameHeight: number;
  anchor: { x: number; y: number };
  scale: number;
  /** Grid sheets: states pick a `row`. `left` is used instead of mirroring, to keep logos readable. */
  sheet?: { right: string; left?: string };
  states: Partial<Record<FighterState | 'DEFEAT' | 'PUNCH2' | 'PUNCH3', StateDef>>;
  /** The head in the round portrait of the HUD. */
  hudHead?: string;
  /** Offsets are in sprite pixels from the feet. */
  shield?: FxStrip & { offsetX: number; offsetY: number };
  entities?: Record<string, FxStrip & { glow?: string; glyphs?: string[]; glyphColors?: string[] }>;
  ultCharge?: { color: string; x: number; y: number };
  defeatPopup?: { file: string; frame: number; offsetY: number };
  /** The neck sways during the ult. `top` and `neck` are rows of the frame. */
  sway?: { top: number; neck: number; amplitude: number };
  /** A chrome reflection sweeps this part of the frame while idle and during the ult. */
  shine?: { x: number; y: number; width: number; height: number };
  /** Effects of the three combo hits, in order; render/combo.ts. */
  comboFx?: (ComboFx | null)[];
  /** What a jump leaves on the floor, render/jumpFx.ts. */
  jumpFx?: 'blast' | 'spring' | 'puddle' | 'tornado' | 'wind';
  /** Choreographed ult effects, in render/ults/. */
  ultFx?: UltFx;
  /** Shown over whoever suffers the status this character inflicts. */
  statusIcons?: Partial<Record<StatusName, Omit<FxStrip, 'left'>>>;
}

/** Offsets are in sprite pixels from the feet, y upwards. */
export type ComboFx = { x: number; y: number; color: string } & (
  | { kind: 'spark'; flash?: { x: number; y: number } }
  /** Thrown or spat along the hitbox of the hit. */
  | { kind: 'tube' }
  | { kind: 'venom' }
);

export type UltFx = Omit<FxStrip, 'frameMs'> &
  (
    | { kind: 'snake_charm' }
    | { kind: 'leak' }
    /** `hand` is where the kunai leave from, in sprite pixels from the feet. */
    | { kind: 'kunai'; hand: { x: number; y: number } }
    | { kind: 'storm'; glow?: { file: string; x: number; y: number }; hand: { x: number; y: number } }
  );

export interface Strip {
  right: HTMLImageElement;
  left: HTMLImageElement | null;
}

export interface CharacterArt {
  manifest: Manifest;
  /** Every image the manifest names that could be loaded, by file name. */
  images: Map<string, HTMLImageElement>;
}

export type Art = Partial<Record<CharacterId, CharacterArt>>;

const BASE = `${import.meta.env.BASE_URL}assets/`;

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

function fileNames(m: Manifest): string[] {
  const names = [
    m.sheet?.right,
    m.sheet?.left,
    m.hudHead,
    ...Object.values(m.states).flatMap((s) => [s.file, s.fileLeft]),
    m.shield?.right,
    m.shield?.left,
    ...Object.values(m.entities ?? {}).flatMap((e) => [e.right, e.left]),
    m.defeatPopup?.file,
    m.ultFx?.right,
    m.ultFx?.left,
    m.ultFx?.kind === 'storm' ? m.ultFx.glow?.file : undefined,
    ...Object.values(m.statusIcons ?? {}).map((i) => i.right),
  ];
  return [...new Set(names.filter((n): n is string => !!n))];
}

async function loadCharacterArt(id: CharacterId): Promise<CharacterArt | null> {
  const dir = `${BASE}characters/${id}/`;
  let manifest: Manifest;
  try {
    const res = await fetch(`${dir}manifest.json`);
    if (!res.ok) return null;
    manifest = (await res.json()) as Manifest;
    if (!manifest.states) return null;
  } catch {
    return null;
  }
  const images = new Map<string, HTMLImageElement>();
  await Promise.all(
    fileNames(manifest).map(async (name) => {
      const image = await loadImage(dir + name);
      if (image) images.set(name, image);
    }),
  );
  return { manifest, images };
}

export async function loadArt(): Promise<Art> {
  const art: Art = {};
  await Promise.all(
    CHARACTER_IDS.map(async (id) => {
      const loaded = await loadCharacterArt(id);
      if (loaded) art[id] = loaded;
    }),
  );
  return art;
}

export function strip(art: CharacterArt, files: { right: string; left?: string }): Strip | null {
  const right = art.images.get(files.right);
  if (!right) return null;
  return { right, left: (files.left && art.images.get(files.left)) || null };
}

/** Fonts the canvas draws with; it does not redraw by itself when one arrives late. */
export async function loadFonts(): Promise<void> {
  // The reversed copy has the same letters with the gradient upside down (fonts/changes.txt).
  const titles = [
    new FontFace('ArcadeTitle', `url(${BASE}fonts/hyper-street-fighter-2-color.colr.ttf)`),
    new FontFace('ArcadeTitleReversed', `url(${BASE}fonts/hyper-street-fighter-2-color-reversed.colr.ttf)`),
  ];
  await Promise.allSettled([
    ...titles.map((title) => title.load().then((face) => document.fonts.add(face))),
    document.fonts.load('400 32px "JetBrains Mono"'),
    document.fonts.load('800 32px "JetBrains Mono"'),
  ]);
}
