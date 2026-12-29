// Turns the SVGs drawn by scripts/draw-art.py into the WebP pictures the app ships (assets/art).
// usage: node scripts/render-art.mjs SVG_DIR     Needs Playwright with Chromium (npx playwright install chromium).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const dir = process.argv[2];
const out = path.join(import.meta.dirname, '..', 'assets', 'art');
// Width in pixels: about three times the largest size each is shown at.
const WIDTH = { welcome: 1100, hills: 1200, spark: 96, 'muse-peek': 420 };
const widthOf = (name) => WIDTH[name] ?? (name.startsWith('icon-') ? 192 : name.startsWith('animal-') ? 480 : 540);

const browser = await chromium.launch();
const page = await browser.newPage();
for (const file of readdirSync(dir).filter((f) => f.endsWith('.svg'))) {
  const name = file.slice(0, -4);
  const svg = readFileSync(path.join(dir, file)).toString('base64');
  const data = await page.evaluate(
    async ([src, width]) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = Math.round((width * img.naturalHeight) / img.naturalWidth);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/webp', 0.88).split(',')[1];
    },
    [`data:image/svg+xml;base64,${svg}`, widthOf(name)],
  );
  writeFileSync(path.join(out, `${name}.webp`), Buffer.from(data, 'base64'));
}
await browser.close();
