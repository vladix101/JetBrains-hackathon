import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMessage } from '../src/connection';
import { joinBase, joinUrl } from '../src/joinUrl';

const fixture = (name: string) => readFileSync(new URL(`../../protocol-fixtures/${name}`, import.meta.url), 'utf8');

describe('display protocol', () => {
  it.each([
    'phase.lobby.json', 'phase.character_select.json', 'phase.arena_select.json',
    'phase.arena_select.shuffle.json', 'phase.loading.json', 'phase.fight.json',
    'phase.result.json', 'snap.json', 'pong.json',
  ])('accepts %s', (name) => {
    expect(parseMessage(fixture(name))).toEqual(JSON.parse(fixture(name)));
  });

  it('ignores what it does not know', () => {
    expect(parseMessage('{"t":"hud"}')).toBeNull();
    expect(parseMessage('nonsense')).toBeNull();
  });
});

describe('join URLs', () => {
  const lan = 'http://192.168.1.23:8080';

  it('uses the origin for a tunnel or LAN host', () => {
    expect(joinBase({ hostname: 'x.trycloudflare.com', origin: 'https://x.trycloudflare.com' }, lan))
      .toBe('https://x.trycloudflare.com');
  });

  it('asks the server when the display is on localhost', () => {
    expect(joinBase({ hostname: 'localhost', origin: 'http://localhost:8080' }, lan)).toBe(lan);
  });

  it('builds slot and queue links', () => {
    expect(joinUrl(lan, 2)).toBe(`${lan}/play/?slot=2`);
    expect(joinUrl(lan)).toBe(`${lan}/play/`);
  });
});
