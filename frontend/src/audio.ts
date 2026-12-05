// Web Audio (7.5). Which files exist is listed in assets/audio/manifest.json:
// { "sfx": { "hit": "hit.ogg" }, "music": { "lobby": "lobby.ogg" } }
// Anything not listed, or failing to load, is silently skipped.

const BASE = `${import.meta.env.BASE_URL}assets/audio/`;
const MUSIC_VOLUME = 0.4;

export type Music = 'lobby' | 'fight' | 'result';

export class Audio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private music: AudioBufferSourceNode | null = null;
  private wantedMusic: Music | null = null;
  private muted = false;

  /** Loads the sounds. Without autoplay permission they stay silent until `resume`. */
  async start(): Promise<void> {
    if (this.context) return;
    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(this.context.destination);
    await this.load();
    this.startMusic();
  }

  /** Call from a user gesture (autoplay unlock). */
  resume(): void {
    if (this.context?.state === 'suspended') void this.context.resume();
  }

  private async load(): Promise<void> {
    let manifest: { sfx?: Record<string, string>; music?: Record<string, string> };
    try {
      manifest = await (await fetch(`${BASE}manifest.json`)).json();
    } catch {
      return;
    }
    const files = [
      ...Object.entries(manifest.sfx ?? {}),
      ...Object.entries(manifest.music ?? {}).map(([name, file]) => [`music:${name}`, file]),
    ];
    await Promise.all(
      files.map(async ([name, file]) => {
        try {
          const data = await (await fetch(BASE + file)).arrayBuffer();
          this.buffers.set(name!, await this.context!.decodeAudioData(data));
        } catch {
          // missing or broken file
        }
      }),
    );
  }

  play(name: string): void {
    const buffer = this.buffers.get(name);
    // While suspended, effects would pile up and all play at once on resume.
    if (!buffer || this.context?.state !== 'running' || !this.master) return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.master);
    source.start();
  }

  setMusic(name: Music | null): void {
    if (name === this.wantedMusic) return;
    this.wantedMusic = name;
    this.startMusic();
  }

  private startMusic(): void {
    this.music?.stop();
    this.music = null;
    const buffer = this.wantedMusic && this.buffers.get(`music:${this.wantedMusic}`);
    if (!buffer || !this.context || !this.master) return;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    gain.gain.value = MUSIC_VOLUME;
    source.buffer = buffer;
    source.loop = this.wantedMusic !== 'result';
    source.connect(gain).connect(this.master);
    source.start();
    this.music = source;
  }

  toggleMute(): void {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 1;
  }
}
