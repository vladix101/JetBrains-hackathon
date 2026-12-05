// What the display needs from the server's REST API (3.1).

import { CHARACTER_IDS, type CharacterId } from '@merge-conflict/shared/constants';

export interface Hitbox {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export interface Punch {
  startup: number;
  active: number;
  recovery: number;
  hitbox: Hitbox;
}

export interface CharacterDef {
  id: CharacterId;
  name: string;
  title: string;
  language: string;
  tagline: string;
  ui: { speed: number; power: number; defense: number; range: number };
  punch: Punch;
  /** The second and third hit; `punch` is the first. */
  combo: Punch[];
  victory: { title: string; message: string };
  ult: {
    name: string;
    kind: 'dash' | 'projectile' | 'cone' | 'delayed_strike';
    startup: number;
    active?: number;
    dashFrames?: number;
    hitbox?: Hitbox;
    projectile?: {
      entityKind: string;
      spawnOffsetX: number;
      speed: number;
      width: number;
      height: number;
      bottom: number;
      /** Left on the floor by a miss. */
      puddle?: { entityKind: string; durationFrames: number };
      /** Several projectiles from one cast. */
      volley?: { delayFrames: number; rise: number }[];
    };
  };
}

export interface ServerConfig {
  lanBaseUrl: string;
  dev: boolean;
}

/** The punch behind a snapshot's `combo` number (1-3). */
export function comboHit(def: CharacterDef, combo: number): Punch {
  return def.combo[combo - 2] ?? def.punch;
}

/** Names only, until the real data arrives. */
function placeholder(id: CharacterId): CharacterDef {
  return {
    id,
    name: id,
    title: '',
    language: '',
    tagline: '',
    ui: { speed: 0, power: 0, defense: 0, range: 0 },
    punch: { startup: 0, active: 0, recovery: 0, hitbox: { offsetX: 0, offsetY: 0, width: 0, height: 0 } },
    combo: [],
    ult: { name: '', kind: 'dash', startup: 0 },
    victory: { title: '', message: '' },
  };
}

export type Characters = Record<CharacterId, CharacterDef>;

export const placeholderCharacters = Object.fromEntries(
  CHARACTER_IDS.map((id) => [id, placeholder(id)]),
) as Characters;

/** Retries until the server answers. */
async function fetchJson<T>(url: string): Promise<T> {
  for (;;) {
    try {
      const res = await fetch(url);
      if (res.ok) return (await res.json()) as T;
    } catch {
      // server not reachable yet
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

export async function loadCharacters(): Promise<Characters> {
  const body = await fetchJson<{ characters: CharacterDef[] }>('/api/characters');
  return { ...placeholderCharacters, ...Object.fromEntries(body.characters.map((c) => [c.id, c])) };
}

export function loadConfig(): Promise<ServerConfig> {
  return fetchJson<ServerConfig>('/api/config');
}
