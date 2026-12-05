// Web Audio (7.5). Which files exist is listed in assets/audio/manifest.json:
// { "sfx": { "hit": "hit.ogg" }, "music": { "lobby": "lobby.ogg" } }
// Anything not listed, or failing to load, is silently skipped.

const BASE = `${import.meta.env.BASE_URL}assets/audio/`;
const MUSIC_VOLUME = 0.4;
/** Effects from `play`: hits and ult shouts. The files are far louder than the music. */
const SFX_VOLUME = 0.45;
/** The music under an announcement. */
const DUCKED_VOLUME = 0.12;
const ANNOUNCE_LEAD_S = 0.4;
const ANNOUNCE_GAP_S = 0.08;

export type Music = 'lobby' | 'fight' | 'result';

export class Audio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private music: AudioBufferSourceNode | null = null;
  private musicGain: GainNode | null = null;
  private voices: AudioBufferSourceNode[] = [];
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
    const gain = this.context.createGain();
    gain.gain.value = SFX_VOLUME;
    source.connect(gain).connect(this.master);
    source.start();
  }

  /** Plays the sounds one after another, with the music turned down meanwhile. */
  announce(names: string[], leadS = ANNOUNCE_LEAD_S): void {
    this.stopAnnouncement();
    if (this.context?.state !== 'running' || !this.master) return;
    let at = this.context.currentTime + leadS;
    for (const name of names) {
      const buffer = this.buffers.get(name);
      if (!buffer) continue;
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.master);
      source.start(at);
      this.voices.push(source);
      at += buffer.duration + ANNOUNCE_GAP_S;
    }
    if (!this.voices.length) return;
    this.musicGain?.gain.setTargetAtTime(DUCKED_VOLUME, this.context.currentTime, 0.08);
    this.musicGain?.gain.setTargetAtTime(MUSIC_VOLUME, at, 0.2);
  }

  stopAnnouncement(): void {
    if (!this.voices.length) return;
    for (const voice of this.voices) voice.stop();
    this.voices = [];
    this.musicGain?.gain.cancelScheduledValues(0);
    if (this.musicGain) this.musicGain.gain.value = MUSIC_VOLUME;
  }

  setMusic(name: Music | null): void {
    if (name === this.wantedMusic) return;
    this.wantedMusic = name;
    this.startMusic();
  }

  private startMusic(): void {
    this.music?.stop();
    this.music = null;
    this.musicGain = null;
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
    this.musicGain = gain;
  }

  toggleMute(): void {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 1;
  }
}
