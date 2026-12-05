// Standalone demo entry for the loading screen.
// Dev URL params: ?interval=10000  ?finish=12000 (auto finish after ms)  ?renderer=canvas
// Keys: F = finish loading, N = next tips
import Phaser from 'phaser';
import { LoadingScene } from './LoadingScene';
import { loadFonts } from './fonts';

async function boot(): Promise<void> {
  // Phaser draws text to canvas, so the local fonts must be loaded before the scene starts.
  await loadFonts();

  const params = new URLSearchParams(location.search);
  const game = new Phaser.Game({
    type: params.get('renderer') === 'canvas' ? Phaser.CANVAS : Phaser.AUTO,
    parent: 'game',
    width: 1920,
    height: 1080,
    backgroundColor: '#000000',
    pixelArt: true,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [],
  });
  (window as unknown as { game: Phaser.Game }).game = game; // handy in DevTools
  game.events.once(Phaser.Core.Events.READY, () => {
    const scene = game.scene.add('Loading', LoadingScene, true, {
      tipInterval: params.has('interval') ? Number(params.get('interval')) : undefined,
    }) as LoadingScene;
    scene.events.on('loaded', () => console.log('[loading] loaded'));
    const fin = params.get('finish');
    if (fin) setTimeout(() => scene.finish(), Number(fin));
  });
}

void boot();
