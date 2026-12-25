// Render the exact Office WebGL scene with an alpha channel for the first frame.
// Re-run after editing the camera, the palette or the shaders. No remote resources.
import { chromium } from 'playwright';
import { build } from 'esbuild';
import sharp from 'sharp';
import { readFile, mkdir } from 'node:fs/promises';

const browser = await chromium.launch({
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
try {
  const bundle = await build({
    stdin: {
      contents: `export { GlobeEngine } from './src/globe/Engine'; export { DEFAULT_PARAMS } from './src/data/world'; export { prepareCoasts } from './src/globe/continents';`,
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    write: false,
    platform: 'browser',
    globalName: 'OfficeGlobe',
  });
  const page = await browser.newPage({ viewport: { width: 700, height: 700 }, deviceScaleFactor: 2 });
  page.on('pageerror', (error) => console.error(error));
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text());
  });
  await page.setContent(
    '<style>body{margin:0}#scene,canvas{width:700px;height:700px}</style><div id="scene"><canvas></canvas></div>',
  );
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const image = await page.evaluate(
    async (base64) => {
      const { prepareCoasts, GlobeEngine, DEFAULT_PARAMS } = window.OfficeGlobe;
      const mask = new Image();
      mask.src = 'data:image/png;base64,' + base64;
      await mask.decode();
      prepareCoasts(mask);
      let seed = 4;
      Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const canvas = document.querySelector('canvas');
      const engine = new GlobeEngine(canvas, {});
      engine.setLayout('framed');
      engine.setParams(DEFAULT_PARAMS);
      engine.frame(engine.lastT + 16.667);
      const png = canvas.toDataURL('image/png');
      engine.dispose();
      return png.split(',')[1];
    },
    (await readFile('public/brand/coastlines.png')).toString('base64'),
  );
  const source = Buffer.from(image, 'base64');
  await sharp(source).resize(1000).webp({ quality: 83, alphaQuality: 78 }).toFile('public/brand/globe.webp');
  await mkdir('test-results', { recursive: true });
  await sharp(source).resize(700).flatten({ background: '#0d0b20' }).png().toFile('test-results/globe.png');
} finally {
  await browser.close();
}
