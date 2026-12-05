// Which arena is on screen (7.2): menus use the Terminal Arena, a match the one the players chose.

import type { ArenaId } from '@merge-conflict/shared/constants';
import { TerminalArena } from './arena';
import { CityArena } from './cityArena';

export interface Arena {
  /** Advance the animation and paint it over the whole target. */
  draw(target: CanvasRenderingContext2D, now: number): void;
}

export class Arenas implements Arena {
  private readonly byId: Record<ArenaId, Arena> = { city: new CityArena(), terminal: new TerminalArena() };
  private current: Arena = this.byId.terminal;

  get(id: ArenaId): Arena {
    return this.byId[id];
  }

  showMenu(): void {
    this.current = this.byId.terminal;
  }

  showMatch(id: ArenaId): void {
    this.current = this.byId[id];
  }

  draw(target: CanvasRenderingContext2D, now: number): void {
    this.current.draw(target, now);
  }
}
