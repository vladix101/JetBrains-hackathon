// Fonts for the whole game, in ONE place. To switch to another font later, change the `url`
// (and keep the `family` names, the scenes only use FONT_TITLE / FONT_BODY).
//
// title: the font from the design doc ("Hyper Street Fighter 2 (Color)" by Patrick H. Lauke, CC BY 3.0).
//        It is a COLOR font: glyph colors are baked in (yellow-orange + blue shadow), fill color is ignored.
// body:  monochrome version of the same font (blue shadow layer removed, COLR/CPAL dropped),
//        so it can be tinted per fighter. Made with fontTools, see README.
export const FONTS = {
  title: { family: 'ArcadeTitle', url: 'assets/fonts/hyper-street-fighter-2-color.colr.ttf' },
  body: { family: 'ArcadeBody', url: 'assets/fonts/hyper-street-fighter-2-mono.ttf' },
} as const;

export const FONT_TITLE = `${FONTS.title.family}, monospace`;
export const FONT_BODY = `${FONTS.body.family}, monospace`;

/** Blue drop-shadow color used by the title font, reused for body text so both match. */
export const TEXT_SHADOW = '#000088';

/** Load all fonts before starting Phaser (canvas text does not re-render when a font arrives later). */
export async function loadFonts(): Promise<void> {
  await Promise.all(
    Object.values(FONTS).map(async ({ family, url }) => {
      try {
        const face = new FontFace(family, `url(${url})`);
        document.fonts.add(await face.load());
      } catch (e) {
        console.warn(`[fonts] could not load ${family} from ${url}, falling back to monospace`, e);
      }
    }),
  );
}
