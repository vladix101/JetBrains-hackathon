// `?debug=1`: tick, snapshot rate and round trip time (7.1).

import { text } from './render/ui';

export class DebugStats {
  rtt: number | null = null;
  tick = 0;
  private arrivals: number[] = [];

  snapshot(tick: number): void {
    this.tick = tick;
    this.arrivals.push(performance.now());
  }

  draw(ctx: CanvasRenderingContext2D, now: number): void {
    this.arrivals = this.arrivals.filter((at) => now - at < 1000);
    const line = `tick ${this.tick}  snap ${this.arrivals.length}/s  rtt ${this.rtt ?? '-'} ms`;
    text(ctx, line, 20, 1062, { size: 20, color: '#4ee08f', align: 'left' });
  }
}
