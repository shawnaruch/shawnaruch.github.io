// Renders the share pictures from the real page in this checkout, so they always
// match the live map:
//   nationals/og.png         1200x630, the link preview on Facebook, Messenger, iMessage, X
//   nationals/instagram.png  1080x1350, for posting on Instagram
// Run: node scripts/nationals-share-image.js
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const DIR = path.join(__dirname, '..', 'nationals');
const IMAGES = [
  { file: 'og.png', mode: 'card', width: 1200, height: 630 },
  { file: 'instagram.png', mode: 'ig', width: 1080, height: 1350 },
];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.txt': 'text/plain', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };

(async () => {
  const browser = await chromium.launch();
  for (const img of IMAGES) {
    const page = await browser.newPage({ viewport: { width: img.width, height: img.height }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    // Serve the folder under a fake https origin so fetch('donors.txt') works.
    await page.route('https://share.local/**', (route) => {
      const name = decodeURIComponent(new URL(route.request().url()).pathname.slice(1)) || 'index.html';
      const file = path.join(DIR, name);
      if (!file.startsWith(DIR + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
      route.fulfill({ body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
    });

    await page.goto(`https://share.local/index.html?${img.mode}`, { waitUntil: 'load' });
    await page.waitForSelector('body[data-ready="1"]', { timeout: 30000 });
    if (errors.length) throw new Error(`Page errors (${img.file}): ` + errors.join('; '));
    const out = path.join(DIR, img.file);
    await page.screenshot({ path: out, clip: { x: 0, y: 0, width: img.width, height: img.height } });
    await page.close();
    console.log('Wrote', path.relative(process.cwd(), out));
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
