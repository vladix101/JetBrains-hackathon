// Entry point (8.1): wires the socket, the state and the screens together.

import { PROTOCOL_VERSION, type Slot } from '@merge-conflict/shared/constants';
import { loadCharacters, placeholderCards } from './characters';
import { getClientId } from './clientId';
import { Connection } from './connection';
import { DebugOverlay } from './debug';
import { el } from './dom';
import { fullscreenOnTap } from './fullscreen';
import { vibrate } from './haptics';
import { InputSender } from './input/inputSender';
import { arenaSelectScreen } from './screens/arenaSelect';
import { characterSelectScreen } from './screens/characterSelect';
import { connectingScreen } from './screens/connecting';
import { fightScreen } from './screens/fight';
import { idleScreen } from './screens/idle';
import { loadingScreen } from './screens/loading';
import { lobbyScreen } from './screens/lobby';
import { queueScreen } from './screens/queue';
import { replacedScreen } from './screens/replaced';
import { resultScreen } from './screens/result';
import type { Screen, ScreenContext } from './screens/screen';
import { applyMessage, initialState, isKicked, reclaim, selectScreen, setConnected, type ScreenName } from './state';
import { keepAwake } from './wakeLock';
import './style.css';
import './theme.css';

const params = new URLSearchParams(location.search);
const slotParam = params.get('slot');
const requestedSlot: Slot | null = slotParam === '1' ? 1 : slotParam === '2' ? 2 : null;
const clientId = getClientId();

const app = document.getElementById('app')!;
const stage = el('div', 'stage');
app.append(stage);
const debug = params.get('debug') === '1' ? new DebugOverlay(app) : null;

let state = initialState;
let characters = placeholderCards;
let current: { name: ScreenName; screen: Screen } | null = null;

const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/controller`;

const connection = new Connection(url, {
  onOpen() {
    state = setConnected(state, true);
    connection.send({ t: 'hello', v: PROTOCOL_VERSION, clientId, slot: requestedSlot });
    render();
  },
  onMessage(msg) {
    if (msg.t === 'haptic') vibrate(msg.pattern);
    else if (msg.t === 'pong') debug?.setRtt(Date.now() - msg.ts);
    else {
      state = applyMessage(state, msg);
      render();
    }
  },
  onClose() {
    state = setConnected(state, false);
    render();
  },
  // Reconnecting after `replaced` would kick the other tab, which would kick this one, forever.
  shouldReconnect: () => !isKicked(state) && !state.replaced,
});

const input = new InputSender({
  send: (msg) => connection.send(msg),
  onSent: (bits, seq) => debug?.setInput(bits, seq),
});

const context: ScreenContext = {
  send: (msg) => connection.send(msg),
  characters: () => characters,
};

const factories: Record<ScreenName, () => Screen> = {
  connecting: connectingScreen,
  replaced: () => replacedScreen(() => {
    state = reclaim(state);
    render();
    connection.connect();
  }),
  queue: queueScreen,
  idle: idleScreen,
  lobby: () => lobbyScreen(context),
  characterSelect: () => characterSelectScreen(context),
  arenaSelect: () => arenaSelectScreen(context),
  loading: loadingScreen,
  fight: () => fightScreen(input),
  result: () => resultScreen(context),
};

function render(): void {
  const name = selectScreen(state);
  if (current?.name !== name) {
    current?.screen.destroy?.();
    current = { name, screen: factories[name]() };
    stage.replaceChildren(current.screen.node);
  }
  current.screen.update(state);
}

// No long-press menu and no iOS pinch zoom (8.1).
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

// Back from another app or a locked screen: check the socket now, not at the next heartbeat.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') connection.beat();
});

keepAwake();
fullscreenOnTap();
render();
connection.connect();
void loadCharacters().then((loaded) => {
  characters = loaded;
  render();
});
