// Which arena is on screen (7.2): menus use the Terminal Arena, matches take turns.

import { TerminalArena } from './arena';
import { CityArena } from './cityArena';

export interface Arena {
  /** Advance the animation and paint it over the whole target. */
  draw(target: CanvasRenderingContext2D, now: number): void;
}

export class Arenas implements Arena {
  private readonly menu = new TerminalArena();
  /** In the order matches use them. */
  private readonly fights: Arena[] = [new CityArena(), this.menu];
  private match = -1;
  private current: Arena = this.menu;

  nextMatch(): void {
    this.match++;
  }

  showMenu(): void {
    this.current = this.menu;
  }

  /** The arena of the running match; a page opened mid-match starts with the first one. */
  showMatch(): void {
    this.current = this.fights[Math.max(0, this.match) % this.fights.length]!;
  }

  draw(target: CanvasRenderingContext2D, now: number): void {
    this.current.draw(target, now);
  }
}
