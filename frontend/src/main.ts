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
import { TerminalArena } from './render/arena';
import { Sprites } from './render/fighters';
import { COLOR, dim, HEIGHT, text, WIDTH } from './render/ui';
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
const context: SceneContext = {
  arena: new TerminalArena(),
  sprites,
  audio,
  characters: () => characters,
  joinBase: () => base,
  debug: !!debug,
};

let scene: Scene | null = null;
let connected = false;
let started = false;
/** The queue length is only sent in the lobby; fights show the last one known. */
let queueLength = 0;

function onPhase(msg: PhaseMessage): void {
  let music: Music | null = null;
  switch (msg.phase) {
    case 'LOBBY':
      queueLength = msg.queueLength;
      if (scene instanceof LobbyScene) scene.update(msg);
      else scene = new LobbyScene(context, msg);
      music = 'lobby';
      break;
    case 'CHARACTER_SELECT':
      if (scene instanceof CharacterSelectScene) scene.update(msg);
      else scene = new CharacterSelectScene(context, msg);
      music = 'lobby';
      break;
    case 'LOADING':
      scene = new LoadingScene(context, msg);
      break;
    case 'FIGHT':
      scene = new FightScene(context, queueLength);
      music = 'fight';
      break;
    case 'RESULT':
      scene = new ResultScene(context, msg);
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

function frame(now: number): void {
  ctx.imageSmoothingEnabled = false;
  if (scene) scene.draw(ctx, now);
  else context.arena.draw(ctx, now);

  if (!connected) {
    dim(ctx, 0.7);
    text(ctx, 'Reconnecting…', WIDTH / 2, HEIGHT / 2, { size: 70, color: COLOR.warn });
  }
  if (!started) {
    dim(ctx, 0.85);
    text(ctx, 'MERGE CONFLICT', WIDTH / 2, 420, { size: 140, title: true });
    if (Math.floor(now / 600) % 2 === 0) text(ctx, 'Click to start', WIDTH / 2, 660, { size: 60 });
  }
  debug?.draw(ctx, now);
  requestAnimationFrame(frame);
}

addEventListener('pointerdown', () => {
  started = true;
  void audio.unlock();
});
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'KeyM') audio.toggleMute();
  if (e.code === 'KeyF') {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  }
});

void loadFonts();
void loadArt().then((art) => (sprites.art = art));
void loadCharacters().then((loaded) => (characters = loaded));
void loadConfig().then((config) => {
  base = joinBase(location, config.lanBaseUrl);
  if (config.dev && params.get('dev') === '1') startDevInput(connection);
});
connection.connect();
requestAnimationFrame(frame);
