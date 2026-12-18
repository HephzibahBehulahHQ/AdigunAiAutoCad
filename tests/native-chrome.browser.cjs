const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
(async () => {
  const root = path.resolve(__dirname, '..');
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mjs': 'text/javascript', '.webm':'video/webm', '.mp4':'video/mp4', '.png':'image/png', '.jpg':'image/jpeg', '.vtt':'text/vtt', '.txt':'text/plain' };
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = path.resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    if (!file.startsWith(root + path.sep)) return response.writeHead(403).end();
    fs.readFile(file, (error, data) => {
      if (error) return response.writeHead(404).end();
      response.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
      response.end(data);
    });
  });
  let browser;
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    browser = await chromium.launch({ ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : {}), args: ['--no-sandbox'] });
    const page = await browser.newPage();
    page.on('dialog', dialog => dialog.accept());
    const address = 'http://127.0.0.1:' + server.address().port + '/';
    for (const [width, height] of [[1440,900],[390,844],[320,568],[568,320],[844,390]]) {
      await page.setViewportSize({ width, height });
      await page.goto(address);
      await page.locator('.cinema-dock button').nth(5).click();
      await page.locator('#cinemaLanguage').selectOption('de');
      const previousTheme = await page.locator('html').getAttribute('data-hb-theme');
      await page.locator('#cinemaTheme').click();
      const theme = await page.locator('html').getAttribute('data-hb-theme');
      assert.notEqual(theme, previousTheme);
      await page.locator('#cinemaSettings .cinema-dialog-head button').click();
      await page.locator('.cinema-dock button').first().click();
      await page.locator('#overviewSchematic').waitFor();
      assert(await page.getByRole('heading', {name:'Elektro-CAD-Lerneinheit',exact:true}).isVisible());
      await page.locator('#hbTrace').click();
      assert.equal(await page.locator('#hbTrace').getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('#overviewSchematic .preview-wire').count(), 2);
      await page.waitForTimeout(500);
      const geometry = await page.evaluate(() => {
        const footer = document.querySelector('#hb-company-footer').getBoundingClientRect();
        const schematic = document.querySelector('#overviewSchematic').getBoundingClientRect();
        return { bottom: footer.bottom, svgHeight: schematic.height, height: document.documentElement.scrollHeight, width: document.documentElement.scrollWidth };
      });
      assert(geometry.bottom <= height + 1 && geometry.svgHeight > 50 && geometry.height <= height && geometry.width <= width, JSON.stringify(geometry));
      await page.reload();
      await page.locator('.cinema-dock button').nth(5).click();
      assert.equal(await page.locator('#cinemaLanguage').inputValue(), 'de');
      assert.equal(await page.locator('html').getAttribute('data-hb-theme'), theme);
      await page.locator('#cinemaLanguage').selectOption('en');
      await page.locator('#cinemaSettings .cinema-dialog-head button').click();
      await page.addStyleTag({ url: address + 'cloudflare/product-bot-ui.css' });
      await page.addScriptTag({ type: 'module', url: address + 'cloudflare/product-bot-ui.mjs' });
      await page.locator('.adigun-bot-launch').click();
      await page.waitForTimeout(300);
      const popup = await page.locator('#adigun-bot-panel').boundingBox();
      assert(popup && popup.x >= 0 && popup.y >= 0 && popup.x + popup.width <= width + 1 && popup.y + popup.height <= height + 1, 'remembered native popup must fit the current viewport');
      await page.locator('#adigun-bot-panel [data-close]').click();
      assert.equal(await page.locator('#adigun-bot-panel').isVisible(), false);
      if (width === 1440) {
        await page.setViewportSize({ width: 844, height: 390 });
        await page.locator('.adigun-bot-launch').click();
        const rotated = await page.locator('#adigun-bot-panel').boundingBox();
        assert(rotated && rotated.x >= 0 && rotated.y >= 0 && rotated.x + rotated.width <= 845 && rotated.y + rotated.height <= 391, 'a closed desktop popup must reopen fully visible after rotation');
        await page.locator('#adigun-bot-panel [data-close]').click();
        await page.setViewportSize({ width, height });
      }
      await page.locator('#hb-company-header .hb-studio-link').click();
      await page.locator('#openCommands').click();
      await page.locator('#commandSearch').fill('fit drawing');
      assert.equal(await page.locator('#commandList .command-item:not([hidden])').count(), 1, 'typing must filter real native command results');
      await page.locator('#commandList [data-search="fit drawing to view"]').click();
      assert.equal(await page.locator('#commands').evaluate(node => node.open), false);
      if (width <= 430) {
        const clear = await page.evaluate(() => {
          const menu = document.querySelector('.studio-chrome-menu').getBoundingClientRect();
          const dock = document.querySelector('#studioComponentDock').getBoundingClientRect();
          return menu.bottom <= dock.top || menu.top >= dock.bottom || menu.right <= dock.left || menu.left >= dock.right;
        });
        assert(clear, 'Canvas panels must not cover quick component controls');
      }
      const search = await page.locator('#openCommands').boundingBox();
      assert(search && search.x >= 0 && search.x + search.width <= width && search.y + search.height <= height);
      if (width === 1440) {
        await page.getByRole('button', { name: 'Open full workspace' }).click();
        const drawing = await page.locator('#drawing').boundingBox();
        assert(drawing && drawing.height > height * .55, 'expanded workspace must retain a real drawing area');
      }
      await page.locator('#hb-company-header .hb-studio-link').click();
      await page.locator('.cinema-dock button').nth(1).click();
      assert(await page.locator('#hbReference').evaluate(node => node.open));
      await page.locator('#hbReference>button').click();
      console.log('Native chrome passed ' + width + '×' + height);
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
