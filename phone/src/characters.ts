// Character data for the select and result screens (GET /api/characters).

import { CHARACTER_IDS, type CharacterId } from '@merge-conflict/shared/constants';

export interface CharacterCard {
  id: CharacterId;
  name: string;
  title: string;
  language: string;
  tagline: string;
  ui: { speed: number; power: number; defense: number; range: number };
  ult: { name: string };
  /** Shown to the winner on the result screen; absent until the server has answered. */
  victory?: { title: string; message: string };
}

/** Used until the real data arrives, so all four fighters can always be picked. */
export const placeholderCards: CharacterCard[] = CHARACTER_IDS.map((id) => ({
  id,
  name: id,
  title: '',
  language: '',
  tagline: '',
  ui: { speed: 0, power: 0, defense: 0, range: 0 },
  ult: { name: '' },
}));

export function portraitUrl(id: CharacterId): string {
  return `/display/assets/characters/${id}/portrait.png`;
}

export async function loadCharacters(retryMs = 2000): Promise<CharacterCard[]> {
  for (;;) {
    try {
      const res = await fetch('/api/characters');
      if (res.ok) {
        const body = (await res.json()) as { characters: CharacterCard[] };
        if (body.characters.length > 0) return body.characters;
      }
    } catch {
      // server not reachable yet
    }
    await new Promise((resolve) => setTimeout(resolve, retryMs));
  }
}
