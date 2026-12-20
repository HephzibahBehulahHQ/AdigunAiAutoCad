// Actual composed native CAD/account code; synthetic account transport and file handles, no email.
const assert = require("node:assert/strict"),
  http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
const { chromium } = require("playwright");
(async () => {
  const root = path.resolve(__dirname, ".."),
    errors = [];
  const mime = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".jpg": "image/jpeg",
    ".png": "image/png",
  };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://local"),
      file = path.resolve(
        root,
        u.pathname === "/" ? "index.html" : "." + u.pathname,
      );
    if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
    fs.readFile(file, (error, raw) => {
      if (error) return res.writeHead(404).end();
      let body = raw;
      if (u.pathname === "/") {
        let html = raw.toString(),
          end = html.indexOf(
            "</header>",
            html.indexOf('<header class="topbar">'),
          );
        const button =
          '<button type="button" class="search-command cad-account-launch" aria-label="Account" title="Account"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5"/></svg><span>Account</span></button>';
        html = html.slice(0, end) + button + html.slice(end);
        body = html
          .replace(
            "</head>",
            '<link rel="stylesheet" href="/cloudflare/product-account-ui.css"></head>',
          )
          .replace(
            "</body>",
            '<script type="module" src="/cloudflare/product-account-ui.mjs"></script></body>',
          );
      }
      res.writeHead(200, {
        "content-type": mime[path.extname(file)] || "application/octet-stream",
      });
      res.end(body);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({
    executablePath:
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const context = await browser.newContext();
    let page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("dialog", (dialog) => dialog.accept());
    let owner = null,
      email = "",
      nonce = "",
      seq = 0,
      holdLogout = false,
      releaseLogout = null;
    const counts = {};
    let privateEnabled = true,
      guestRemaining = 240000;
    const profiles = new Map(),
      projects = new Map();
    const reply = (route, json, status = 200) =>
      route.fulfill({ status, json });
    await context.route("**/api/account", async (route) => {
      const b = route.request().postDataJSON();
      const category =
        b.step === "workspace"
          ? b.payload.operation.startsWith("profile")
            ? "profile"
            : "project"
          : b.step;
      counts[category] = (counts[category] || 0) + 1;
      if (b.step === "capabilities")
        return route.fulfill({
          json: { privateWorkspaceEnabled: privateEnabled },
        });
      if (b.step === "guest" || b.step === "session")
        return reply(
          route,
          owner
            ? {
                step: "signed-in",
                remainingMs: 3600000,
                loginNonce: nonce,
                user: { id: owner, is_anonymous: false },
              }
            : { step: "guest", remainingMs: guestRemaining },
        );
      if (b.step === "begin") {
        email = b.email;
        nonce = "synthetic-" + ++seq;
        return reply(route, { step: "verify", challengeId: nonce });
      }
      if (b.step === "verify") {
        assert.equal(b.challengeId, nonce);
        owner = email.startsWith("a@")
          ? "11111111-1111-4111-a111-111111111111"
          : "22222222-2222-4222-a222-222222222222";
        return reply(route, {
          step: "signed-in",
          remainingMs: 3600000,
          loginNonce: nonce,
          challengeId: nonce,
          user: { id: owner, email, is_anonymous: false },
        });
      }
      if (b.step === "sign-out") {
        const retiring = owner;
        if (holdLogout)
          await new Promise((resolve) => {
            releaseLogout = resolve;
          });
        if (owner === retiring) owner = null;
        return reply(route, { step: "signed-out" }).catch(() => {});
      }
      assert.equal(b.step, "workspace");
      assert.equal(b.expectedUserId, owner);
      assert.equal(b.expectedLoginNonce, nonce);
      const p = b.payload,
        key = owner + "/" + p.id;
      let data;
      if (p.operation === "profile-read")
        data = { profile: profiles.get(owner) || null };
      else if (p.operation === "profile-save") {
        const old = profiles.get(owner);
        assert.equal(p.expectedRevision, old?.revision ?? null);
        const profile = {
          displayName: p.displayName,
          avatar: p.avatar,
          revision: (old?.revision || 0) + 1,
        };
        profiles.set(owner, profile);
        data = { profile };
      } else if (p.operation === "project-list")
        data = {
          projects: [...projects.values()]
            .filter((x) => x.owner === owner)
            .map(({ document, owner, ...row }) => row),
        };
      else if (p.operation === "project-read")
        data = { project: projects.get(key) };
      else if (p.operation === "project-save") {
        const old = projects.get(key);
        assert.equal(p.expectedRevision, old?.revision ?? null);
        const project = {
          id: p.id,
          name: p.document.project,
          document: p.document,
          revision: (old?.revision || 0) + 1,
          owner,
        };
        projects.set(key, project);
        data = { project };
      } else if (p.operation === "project-delete") {
        projects.delete(key);
        data = {};
      } else throw Error("Unexpected operation " + p.operation);
      return reply(route, { step: "workspace", data: { ok: true, ...data } });
    });
    const address =
      "http://127.0.0.1:" +
      server.address().port +
      "/?layout=full&cinema=0#studio";
    await page.goto(address);
    await page.locator("#app").waitFor({ state: "visible" });
    await page.waitForFunction(
      () => window.AdigunCADWorkspace && window.AdigunCADAccountSaving,
    );
    let account = page.locator("dialog.product-account");
    async function login(email, consent = false) {
      if (!(await account.isVisible()))
        await page.locator(".cad-account-launch").click();
      await account.getByLabel("Email", { exact: true }).fill(email);
      await account
        .getByLabel("Password", { exact: true })
        .fill("Synthetic fixture password123");
      if (consent)
        await account
          .getByLabel(
            "Keep this guest project for explicit import after sign-in",
          )
          .check();
      await account
        .getByRole("button", { name: "Send email code", exact: true })
        .click();
      await account.getByLabel("Email code", { exact: true }).fill("123456");
      await account
        .getByRole("button", { name: "Verify email code", exact: true })
        .click();
      await account.waitFor({ state: "hidden" });
      await page.waitForFunction(() => !document.querySelector("#app").inert);
    }
    await login("a@synthetic.invalid");
    await page
      .getByRole("button", { name: "New project", exact: true })
      .click();
    await page.locator("#newProjectName").fill("A private electrical design");
    await page.locator("#createProject").click();
    await page
      .getByRole("button", { name: "Add sheet to A2", exact: true })
      .click();
    const sheet = page.locator("#projectTree [data-sheet]").first();
    await sheet.click();
    await page
      .getByRole("button", { name: "Save project locally", exact: true })
      .click();
    const save = page.locator("dialog.product-save");
    await save
      .getByLabel("Project name", { exact: true })
      .fill("A named native design");
    await save
      .getByLabel("Choose a destination", { exact: true })
      .selectOption("browser");
    await save.getByRole("button", { name: "Save", exact: true }).click();
    await save.waitFor({ state: "hidden" });
    assert.equal(
      JSON.parse(await page.evaluate(() => window.AdigunCADWorkspace.draft()))
        .project,
      "A named native design",
    );
    await page.locator(".cad-account-launch").click();
    await account
      .getByLabel("Display name", { exact: true })
      .fill("Engineer A");
    const photo = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 2;
      canvas.height = 2;
      canvas.getContext("2d").fillRect(0, 0, 2, 2);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await account
      .getByLabel("Profile photo (PNG/JPEG/WebP)", { exact: true })
      .setInputFiles({
        name: "fixture.png",
        mimeType: "image/png",
        buffer: Buffer.from(photo, "base64"),
      });
    await account
      .locator("[data-private-profile] img")
      .waitFor({ state: "visible" });
    await account
      .getByRole("button", { name: "Save profile", exact: true })
      .click();
    await account
      .getByText("Saved in your private account.", { exact: true })
      .waitFor();
    await account
      .getByRole("button", { name: "Back to tools", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Save project locally", exact: true })
      .click();
    await save
      .getByLabel("Choose a destination", { exact: true })
      .selectOption("cloud");
    await save.getByRole("button", { name: "Save", exact: true }).click();
    await save.waitFor({ state: "hidden" });
    assert.equal([...projects.values()][0].document.sheets.length, 1);
    await page
      .getByRole("button", { name: "Save project locally", exact: true })
      .click();
    await save
      .getByLabel("Choose a destination", { exact: true })
      .selectOption("cloud");
    await save.getByRole("button", { name: "Save", exact: true }).click();
    await save.waitFor({ state: "hidden" });
    assert.equal([...projects.values()][0].revision, 2);
    await page
      .getByRole("button", { name: "Save project locally", exact: true })
      .click();
    await save
      .getByLabel("Choose a destination", { exact: true })
      .selectOption("file");
    await page.screenshot({
      path: process.env.CAD_ACCOUNT_SCREENSHOT_DIR
        ? path.join(
            process.env.CAD_ACCOUNT_SCREENSHOT_DIR,
            "aiautocad-save-desktop.png",
          )
        : "/tmp/aiautocad-save-desktop.png",
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: process.env.CAD_ACCOUNT_SCREENSHOT_DIR
        ? path.join(
            process.env.CAD_ACCOUNT_SCREENSHOT_DIR,
            "aiautocad-save-phone.png",
          )
        : "/tmp/aiautocad-save-phone.png",
    });
    const box = await save.boundingBox();
    assert(
      box &&
        box.x >= 0 &&
        box.x + box.width <= 390 &&
        box.y >= 0 &&
        box.y + box.height <= 844,
    );
    await save.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {});
    await page.evaluate(() => {
      window.showSaveFilePicker = () =>
        Promise.reject(new DOMException("Cancel", "AbortError"));
    });
    await page
      .getByRole("button", { name: "Save project locally", exact: true })
      .click();
    await save
      .getByLabel("Project name", { exact: true })
      .fill("Cancelled name");
    await save
      .getByLabel("Choose a destination", { exact: true })
      .selectOption("file");
    await save.getByRole("button", { name: "Save", exact: true }).click();
    await save
      .getByRole("button", { name: "Cancel", exact: true })
      .waitFor({ state: "visible" });
    assert.equal(
      JSON.parse(await page.evaluate(() => window.AdigunCADWorkspace.capture()))
        .project,
      "A named native design",
    );
    await save.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.evaluate(() => {
      window.showSaveFilePicker = () => {
        window.dispatchEvent(new Event("focus"));
        return Promise.resolve({
          createWritable: async () => ({
            write: async (data) => {
              window.cadFileWritten = data;
            },
            close: async () => {
              window.cadFileClosed = true;
            },
          }),
        });
      };
    });
    await page
      .getByRole("button", { name: "Save project locally", exact: true })
      .click();
    await save
      .getByLabel("Choose a destination", { exact: true })
      .selectOption("file");
    await save.getByRole("button", { name: "Save", exact: true }).click();
    await save.waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => window.cadFileClosed), true);
    assert.equal(
      JSON.parse(await page.evaluate(() => window.cadFileWritten)).project,
      "A named native design",
    );
    await page.locator(".cad-account-launch").click();
    await account
      .getByRole("button", { name: "Sign out", exact: true })
      .click();
    assert.equal(
      await page.evaluate(() => window.AdigunCADWorkspace.capture()),
      null,
    );
    await login("b@synthetic.invalid");
    assert.equal(await page.locator(".cad-account-launch img").count(), 0);
    assert.equal(
      await page.evaluate(() => window.AdigunCADWorkspace.draft()),
      null,
    );
    assert.equal(
      await page.evaluate(() => window.AdigunCADWorkspace.capture()),
      null,
    );
    await page.locator(".cad-account-launch").click();
    assert.doesNotMatch(
      await account.textContent(),
      /Engineer A|A named native design/,
    );
    await account
      .getByRole("button", { name: "Sign out", exact: true })
      .click();
    await login("a@synthetic.invalid");
    assert.equal(
      await page.evaluate(() => window.AdigunCADWorkspace.capture()),
      null,
      "Native spec requires empty canvas after account restoration",
    );
    assert.equal(
      JSON.parse(await page.evaluate(() => window.AdigunCADWorkspace.draft()))
        .project,
      "A named native design",
    );
    await page.locator("#recoverBrowserDraft").click();
    assert.equal(
      JSON.parse(await page.evaluate(() => window.AdigunCADWorkspace.capture()))
        .project,
      "A named native design",
    );
    console.log(
      "PASS native browser/profile/cloud/picker cancel/A→logout→B→A explicit recovery (synthetic transport only)",
    );
    console.log("Observed normal request categories:", counts);
    await page.locator(".cad-account-launch").click();
    await account
      .getByRole("button", { name: "Sign out", exact: true })
      .click();
    await page.close({ runBeforeUnload: false });
    page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto(address);
    await page.waitForFunction(
      () =>
        window.AdigunCADAccountSaving && !document.querySelector("#app").inert,
    );
    account = page.locator("dialog.product-account");
    await page
      .getByRole("button", { name: "New project", exact: true })
      .click();
    await page.locator("#newProjectName").fill("Current document guest design");
    await page.locator("#createProject").click();
    await login("a@synthetic.invalid", true);
    assert.equal(
      await page.evaluate(() => window.AdigunCADWorkspace.capture()),
      null,
    );
    await page.locator(".cad-account-launch").click();
    await account
      .getByRole("button", {
        name: "Import guest project as a browser copy",
        exact: true,
      })
      .waitFor();
    await account
      .getByRole("button", { name: "Sign out", exact: true })
      .click();
    await login("b@synthetic.invalid");
    await page.locator(".cad-account-launch").click();
    assert.doesNotMatch(
      await account.textContent(),
      /Current document guest design/,
    );
    assert.equal(
      await account
        .getByRole("button", {
          name: "Import guest project as a browser copy",
          exact: true,
        })
        .count(),
      0,
    );
    await account
      .getByRole("button", { name: "Sign out", exact: true })
      .click();
    await login("a@synthetic.invalid");
    await page.locator(".cad-account-launch").click();
    await account
      .getByRole("button", {
        name: "Import guest project as a browser copy",
        exact: true,
      })
      .click();
    await account.waitFor({ state: "hidden" });
    assert.match(
      JSON.parse(await page.evaluate(() => window.AdigunCADWorkspace.capture()))
        .project,
      /Current document guest design/,
    );
    console.log(
      "PASS explicit first-owner guest consent is invisible to B and imports only as an A browser copy",
    );
    for (const [language, label] of [
      ["en", "Display name"],
      ["de", "Anzeigename"],
      ["yo", "Orúkọ ìfihàn"],
      ["pcm", "Display name"],
    ]) {
      await page.locator("#cadLanguage").selectOption(language);
      await page.locator(".cad-account-launch").click();
      await account.getByLabel(label, { exact: true }).waitFor();
      await page.keyboard.press("Escape");
    }
    await page.locator("#cadLanguage").selectOption("en");
    console.log("PASS actual private account controls in all4 native locales");
    const legacy = await page.evaluate(() => {
      const api = window.AdigunCADWorkspace,
        owner = api.identity();
      const doc = {
        format: "adigun-ai-autocad-workspace",
        version: 1,
        project: "Legacy native electrical drawing",
        objects: [],
        sheets: [],
        activeSheet: "control",
      };
      api.open(JSON.stringify(doc), owner.instance);
      const captured = JSON.parse(api.capture());
      const saved = api.prepareNamedSave("Renamed legacy drawing");
      api.saveBrowser(saved.serialized, owner.instance);
      api.acknowledgeSave(saved, owner.instance);
      return {
        id: captured.projectModel?.id || null,
        name: JSON.parse(api.capture()).project,
      };
    });
    assert.deepEqual(legacy, { id: null, name: "Renamed legacy drawing" });
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException("Full", "QuotaExceededError");
      };
    });
    holdLogout = true;
    await page.locator(".cad-account-launch").click();
    await account
      .getByRole("button", { name: "Sign out", exact: true })
      .click();
    const peer = await context.newPage();
    await peer.goto(address);
    await peer.waitForFunction(
      () => window.AdigunCADWorkspace && document.querySelector("#app").inert,
    );
    assert.equal(
      await peer.evaluate(() => window.AdigunCADWorkspace.identity().userId),
      null,
    );
    assert.equal(
      await peer.evaluate(() => window.AdigunCADWorkspace.capture()),
      null,
    );
    await peer.close();
    await page.bringToFront();
    await login("b@synthetic.invalid");
    for (let n = 0; n < 3; n++) {
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await page.waitForTimeout(100);
      assert.equal(
        await page.evaluate(() => window.AdigunCADWorkspace.identity().userId),
        "22222222-2222-4222-a222-222222222222",
      );
    }
    holdLogout = false;
    releaseLogout?.();
    await page.waitForTimeout(100);
    assert.equal(
      await page.evaluate(() => window.AdigunCADWorkspace.identity().userId),
      "22222222-2222-4222-a222-222222222222",
    );
    console.log(
      "PASS quota-full logout/new-tab denial, fresh OTP with3 focus cycles and delayed logout response",
    );
    privateEnabled = false;
    const disabledPage = await context.newPage();
    await disabledPage.goto(address);
    await disabledPage.waitForFunction(
      () =>
        window.AdigunCADWorkspace &&
        document.querySelector("dialog.product-account"),
    );
    await disabledPage.waitForTimeout(100);
    assert.equal(
      await disabledPage.evaluate(() => Boolean(window.AdigunCADAccountSaving)),
      false,
    );
    assert.equal(
      await disabledPage.locator("[data-private-profile]").textContent(),
      "",
    );
    if (!(await disabledPage.locator("dialog.product-account").isVisible()))
      await disabledPage.locator(".cad-account-launch").click();
    assert.equal(
      await disabledPage.getByLabel("Email", { exact: true }).isVisible(),
      true,
    );
    assert.equal(
      await disabledPage.locator("[data-guest-choice]").isVisible(),
      false,
    );
    owner = null;
    guestRemaining = 20;
    await disabledPage.evaluate(() => {
      const api = window.AdigunCADWorkspace;
      api.open(
        JSON.stringify({
          format: "adigun-ai-autocad-workspace",
          version: 1,
          project: "Disabled capability guest evidence",
          objects: [],
          sheets: [],
          activeSheet: "control",
        }),
        api.identity().instance,
      );
      document.querySelector("dialog.product-account").close();
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true }),
      );
    });
    await disabledPage
      .locator("dialog.product-account")
      .waitFor({ state: "visible" });
    assert.equal(
      await disabledPage.locator("[data-guest-download]").isVisible(),
      true,
    );
    assert.equal(
      await disabledPage.locator("[data-guest-choice]").isVisible(),
      false,
    );
    const downloadReady = disabledPage.waitForEvent("download");
    await disabledPage.locator("[data-guest-download]").click();
    const actualDownload = await downloadReady;
    const downloaded = JSON.parse(
      fs.readFileSync(await actualDownload.path(), "utf8"),
    );
    assert.equal(downloaded.project, "Disabled capability guest evidence");
    assert.equal(
      await disabledPage.evaluate(() => Boolean(window.AdigunCADAccountSaving)),
      false,
    );
    for (const [language, warning] of [
      [
        "en",
        "Download your guest project before signing in or closing this tab. Changing accounts clears the current canvas.",
      ],
      [
        "de",
        "Lade dein Gastprojekt vor der Anmeldung oder vor dem Schließen dieses Tabs herunter. Ein Kontowechsel leert die aktuelle Zeichenfläche.",
      ],
      [
        "yo",
        "Gba iṣẹ́ àlejò rẹ sí ẹ̀rọ kí o tó wọlé tàbí pa táàbù yìí. Yíyí àkọọlẹ̀ padà yóò mú àwòrán lọwọlọwọ kúrò.",
      ],
      [
        "pcm",
        "Download your guest project before you sign in or close this tab. Account change go clear this canvas.",
      ],
    ]) {
      // Expired guest canvas is deliberately inert; exercise the real locale observer.
      await disabledPage.evaluate((language) => {
        document.documentElement.lang = language;
      }, language);
      await disabledPage.waitForFunction(
        (warning) =>
          document.querySelector("[data-guest-limit]").textContent === warning,
        warning,
      );
    }
    await disabledPage.close();
    console.log(
      "PASS production-default capability hides new private UI while existing account controls remain functional",
    );
    assert.deepEqual(errors, []);
    console.log(
      "Observed real client request categories in this synthetic-transport journey:",
      counts,
    );
    console.log(
      "PASS actual native browser/profile/cloud/picker cancel/A→logout→B→A explicit recovery (synthetic transport only)",
    );
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
