// Actual native read-only SVG path; local files only, no account/provider traffic.
const assert = require("node:assert/strict"),
  http = require("node:http"),
  fs = require("node:fs/promises"),
  path = require("node:path");
const { chromium } = require("playwright");
(async () => {
  const root = path.resolve(__dirname, "..");
  const server = http.createServer(async (req, res) => {
    const file = path.resolve(
      root,
      "." +
        new URL(req.url, "http://local").pathname.replace(/\/$/, "/index.html"),
    );
    if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
    try {
      const bytes = await fs.readFile(file);
      res.setHeader(
        "content-type",
        file.endsWith(".html")
          ? "text/html"
          : file.endsWith(".js")
            ? "text/javascript"
            : "application/octet-stream",
      );
      res.end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({
    executablePath:
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage();
    await page.goto(
      "http://127.0.0.1:" + server.address().port + "/?cinema=0#studio",
    );
    await page.waitForFunction(() => window.AdigunCADWorkspace);
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40"><rect width="80" height="40" fill="navy"/><script>window.svgExecuted=true</script></svg>';
    await page
      .locator("#openFile")
      .setInputFiles({
        name: "actual.svg",
        mimeType: "image/svg+xml",
        buffer: Buffer.from(svg),
      });
    const dialog = page.getByRole("dialog", { name: "SVG preview" });
    await dialog.waitFor({ state: "visible" });
    assert.equal(
      await dialog
        .locator("img")
        .evaluate((image) => image.complete && image.naturalWidth > 0),
      true,
    );
    assert.equal(
      await page.evaluate(() => window.svgExecuted),
      undefined,
      "SVG remains an isolated image, never an active document",
    );
    await dialog.getByRole("button", { name: "Close SVG preview" }).click();
    await page
      .locator("#openFile")
      .setInputFiles({
        name: "broken.svg",
        mimeType: "image/svg+xml",
        buffer: Buffer.from("<svg malformed"),
      });
    await page.waitForTimeout(100);
    assert.equal(await dialog.isVisible(), false);
    await page.evaluate(() => {
      Image.prototype.decode = () =>
        new Promise((resolve) => {
          window.releaseSvgDecode = resolve;
        });
    });
    await page
      .locator("#openFile")
      .setInputFiles({
        name: "delayed.svg",
        mimeType: "image/svg+xml",
        buffer: Buffer.from(svg),
      });
    await page.waitForFunction(() => window.releaseSvgDecode);
    await page.evaluate(() => {
      window.AdigunCADWorkspace.switchOwner(
        "22222222-2222-4222-a222-222222222222",
        "fixture",
        true,
      );
      window.releaseSvgDecode();
    });
    await page.waitForTimeout(100);
    assert.equal(
      await dialog.isVisible(),
      false,
      "Stale decoder cannot reopen previous owner preview",
    );
    console.log(
      "PASS actual isolated SVG image decode, malformed rejection, inert script and stale-owner cancellation",
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
