// Renders nationals/og.png, the 1200x630 picture Facebook, Messenger, iMessage
// and X show when someone shares https://home.esemay.com/nationals/.
// It loads the real page (index.html?card) from this checkout, so it always
// matches the live map. Run: node scripts/nationals-share-image.js
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const DIR = path.join(__dirname, '..', 'nationals');
const OUT = path.join(DIR, 'og.png');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.txt': 'text/plain', '.png': 'image/png' };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // Serve the folder under a fake https origin so fetch('donors.txt') works.
  await page.route('https://share.local/**', (route) => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname.slice(1)) || 'index.html';
    const file = path.join(DIR, name);
    if (!file.startsWith(DIR + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    route.fulfill({ body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
  });

  await page.goto('https://share.local/index.html?card', { waitUntil: 'load' });
  await page.waitForSelector('body[data-ready="1"]', { timeout: 30000 });
  if (errors.length) throw new Error('Page errors: ' + errors.join('; '));
  await page.screenshot({ path: OUT, clip: { x: 0, y: 0, width: 1200, height: 630 } });
  await browser.close();
  console.log('Wrote', path.relative(process.cwd(), OUT));
})().catch((e) => { console.error(e); process.exit(1); });
