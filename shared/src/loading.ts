// Loading screen behaviour shared by the phone and the display, so both look alike.
// From temp-assets/LoadingScene.ts. No DOM or canvas here.

export const LOADING_PHASES = [
  { label: 'INDEXING FIGHTERS', color: '#21d789', files: ['src/fighters/pycharm.py', 'src/fighters/intellij.kt', 'src/fighters/webstorm.ts', 'src/fighters/clion.cpp', 'src/fighters/goland.go'] },
  { label: 'WARMING UP THE JVM', color: '#fe315d', files: ['jvm/heap.bin', 'jvm/jit-cache', 'build/gradle.lock', 'jvm/coffee.class'] },
  { label: 'RESOLVING MERGE CONFLICTS', color: '#ffd23f', files: ['<<<<<<< HEAD', '=======', '>>>>>>> main', 'arena.ts (both modified)'] },
  { label: 'INSTALLING NODE_MODULES', color: '#07c3f2', files: ['node_modules/left-pad', 'node_modules/is-even', 'node_modules/is-odd', 'node_modules/.cache'] },
  { label: 'COMPILING TEMPLATES', color: '#8fb8de', files: ['arena.cpp', 'combo.hpp', 'templates.hpp (still going)', 'a.out'] },
] as const;

export const SEGMENTS = 36;
export const READY_COLOR = '#4ee08f';

const TICK_MS = 90;
const FILE_MS = 140;
/** The bar starts filling up this long before the end, so READY! is seen. */
export const FINISH_LEAD_MS = 1600;

/** The mock progress bar: stepped, with stalls, completed just before the screen ends. */
export class LoadingProgress {
  phase = 0;
  progress = 0;
  file: string = LOADING_PHASES[0].files[0];

  private time = 0;
  private nextFileAt = 0;
  private stallUntil = 0;

  constructor(private durationMs: number, private random: () => number = Math.random) {}

  get ready(): boolean {
    return this.progress >= 100 && this.finishing;
  }

  get label(): string {
    return this.ready ? 'READY!' : LOADING_PHASES[this.phase]!.label;
  }

  get color(): string {
    return this.ready ? READY_COLOR : LOADING_PHASES[this.phase]!.color;
  }

  get filledSegments(): number {
    return Math.floor((this.progress / 100) * SEGMENTS);
  }

  private get finishing(): boolean {
    return this.time >= this.durationMs - FINISH_LEAD_MS;
  }

  /** Run all ticks up to `elapsedMs` since the screen appeared. */
  advance(elapsedMs: number): void {
    while (this.time + TICK_MS <= elapsedMs) {
      this.time += TICK_MS;
      this.tick();
    }
    if (this.ready) this.file = '';
    else if (elapsedMs >= this.nextFileAt) {
      this.nextFileAt = elapsedMs + FILE_MS;
      const files: readonly string[] = LOADING_PHASES[this.phase]!.files;
      this.file = files[Math.floor(this.random() * files.length)]!;
    }
  }

  private tick(): void {
    if (this.finishing) {
      this.progress = Math.min(100, this.progress + 6);
    } else if (this.time < this.stallUntil) {
      return;
    } else if (this.progress >= 100) {
      this.phase = (this.phase + 1) % LOADING_PHASES.length;
      this.progress = 0;
      this.stallUntil = this.time + 250;
    } else if (this.progress >= 97 && this.random() < 0.5) {
      this.stallUntil = this.time + 900; // the classic "stuck at 99%"
      this.progress = Math.min(99, this.progress + 1);
    } else {
      this.progress = Math.min(100, this.progress + this.random() * 2.4);
      if (this.random() < 0.03) this.stallUntil = this.time + 500 + this.random() * 900;
    }
  }
}

export const titleDots = (elapsedMs: number): string => '.'.repeat(Math.floor(elapsedMs / 400) % 4);

const TYPE_DELAY_MS = 150;
const TYPE_STEP_MS = 30;
const CHARS_PER_STEP = 3;
const SETTLE_STEP_MS = 160;
const HIGHLIGHT_FADE = [1, 0.7, 0.45, 0.25, 0.1, 0];

/**
 * The tip is typed in on a green "added line", which then fades in hard steps.
 * `highlight` is the opacity of that green background.
 */
export function tipAnimation(elapsedMs: number, length: number): { chars: number; highlight: number; caret: boolean } {
  const typing = elapsedMs - TYPE_DELAY_MS;
  const chars = Math.max(0, Math.min(length, Math.floor(typing / TYPE_STEP_MS) * CHARS_PER_STEP));
  const settled = typing - Math.ceil(length / CHARS_PER_STEP) * TYPE_STEP_MS;
  if (settled < SETTLE_STEP_MS) return { chars, highlight: 1, caret: typing >= 0 };
  const step = Math.floor(settled / SETTLE_STEP_MS);
  return {
    chars,
    highlight: HIGHLIGHT_FADE[Math.min(step, HIGHLIGHT_FADE.length) - 1] ?? 0,
    caret: step < 6 && step % 2 === 0,
  };
}
