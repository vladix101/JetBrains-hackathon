// Entry point (7.1): canvas, socket, and one scene per server phase.

import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/700.css';
import '@fontsource/jetbrains-mono/800.css';
import './style.css';

import type { PhaseMessage, S2CDisplay } from '@merge-conflict/shared/protocol';
import { loadArt, loadFonts } from './assets';
import { Audio, type Music } from './audio';
import { Connection } from './connection';
import { loadCharacters, loadConfig, placeholderCharacters } from './data';
import { DebugStats } from './debug';
import { startDevInput } from './devInput';
import { joinBase } from './joinUrl';
import { Arenas } from './render/arenas';
import { Sprites } from './render/fighters';
import { COLOR, dim, HEIGHT, text, WIDTH } from './render/ui';
import { ArenaSelectScene } from './scenes/arenaSelect';
import { CharacterSelectScene } from './scenes/characterSelect';
import { FightScene } from './scenes/fight';
import { LoadingScene } from './scenes/loading';
import { LobbyScene } from './scenes/lobby';
import { ResultScene } from './scenes/result';
import type { Scene, SceneContext } from './scenes/scene';

const params = new URLSearchParams(location.search);
const debug = params.get('debug') === '1' ? new DebugStats() : null;

const canvas = document.getElementById('stage') as HTMLCanvasElement;
canvas.width = WIDTH;
canvas.height = HEIGHT;
const ctx = canvas.getContext('2d')!;

let characters = placeholderCharacters;
let base = '';
const sprites = new Sprites(() => characters);
const audio = new Audio();
const arenas = new Arenas();
const context: SceneContext = {
  arena: arenas,
  sprites,
  audio,
  characters: () => characters,
  joinBase: () => base,
  debug: !!debug,
};

let scene: Scene | null = null;
let phase: PhaseMessage['phase'] | null = null;
let connected = false;
/** The queue length is only sent in the lobby; fights show the last one known. */
let queueLength = 0;

function onPhase(msg: PhaseMessage): void {
  let music: Music | null = null;
  // A new phase cuts the announcer off, e.g. when someone leaves during the versus screen.
  // Before the scene is built, so that it can start an announcement of its own.
  if (msg.phase !== phase) audio.stopAnnouncement();
  phase = msg.phase;
  switch (msg.phase) {
    case 'LOBBY':
      queueLength = msg.queueLength;
      if (scene instanceof LobbyScene) scene.update(msg);
      else scene = new LobbyScene(context, msg);
      arenas.showMenu();
      music = 'lobby';
      break;
    case 'CHARACTER_SELECT':
      if (scene instanceof CharacterSelectScene) scene.update(msg);
      else scene = new CharacterSelectScene(context, msg);
      arenas.showMenu();
      music = 'lobby';
      break;
    case 'ARENA_SELECT':
      if (scene instanceof ArenaSelectScene) scene.update(msg);
      else scene = new ArenaSelectScene(context, arenas, msg);
      arenas.showMenu();
      music = 'lobby';
      break;
    case 'LOADING':
      scene = new LoadingScene(context, msg);
      break;
    case 'FIGHT':
      scene = new FightScene(context, queueLength);
      arenas.showMatch(msg.arenaId);
      music = 'fight';
      break;
    case 'RESULT':
      scene = new ResultScene(context, msg);
      arenas.showMatch(msg.arenaId);
      music = 'result';
      break;
  }
  audio.setMusic(music);
}

function onMessage(msg: S2CDisplay): void {
  if (msg.t === 'phase') onPhase(msg);
  else if (msg.t === 'pong') {
    if (debug) debug.rtt = Date.now() - msg.ts;
  } else {
    debug?.snapshot(msg.tick);
    if (scene instanceof FightScene) scene.onSnap(msg);
  }
}

const connection = new Connection(
  `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/display`,
  { onMessage, onStatus: (open) => (connected = open) },
);

function frame(): void {
  // Scheduled first, so a frame that throws costs that one frame and never freezes the screen.
  requestAnimationFrame(frame);
  // Not the rAF timestamp: it can be earlier than the performance.now() that snapshots
  // were handled at, which would make effects see negative ages.
  const now = performance.now();
  ctx.imageSmoothingEnabled = false;
  if (scene) scene.draw(ctx, now);
  else context.arena.draw(ctx, now);

  if (!connected) {
    dim(ctx, 0.7);
    text(ctx, 'Reconnecting…', WIDTH / 2, HEIGHT / 2, { size: 70, color: COLOR.warn });
  }
  debug?.draw(ctx, now);
}

// No start screen (7.1). Browsers that block autoplay let the sound in on the first click or key.
addEventListener('pointerdown', () => audio.resume());
addEventListener('keydown', (e) => {
  audio.resume();
  if (e.repeat) return;
  if (e.code === 'KeyM') audio.toggleMute();
  if (e.code === 'KeyF') {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  }
});

void audio.start();
void loadFonts();
void loadArt().then((art) => (sprites.art = art));
void loadCharacters().then((loaded) => (characters = loaded));
void loadConfig().then((config) => {
  base = joinBase(location, config.lanBaseUrl);
  if (config.dev && params.get('dev') === '1') startDevInput(connection);
});
connection.connect();
requestAnimationFrame(frame);
