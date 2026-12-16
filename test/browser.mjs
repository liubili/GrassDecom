// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
import { checkSources, checkControlledPage } from "./sources.mjs";
import { checkImages } from "./images.mjs";
import { checkRendering } from "./rendering.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const folder = resolve(process.argv[2] || "extension");
const out = resolve(process.env.GD_OUT || ".test/results");
await mkdir(out, { recursive: true });
const fixture = await readFile("test/fixture.html");
const paint = await readFile("test/paint.html");
const icon = await readFile("extension/icons/mark.svg");
const sourcePng = await readFile("extension/icons/128.png");
const requests = [];
const listen = async (serve) => {
  const server = createServer(serve);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { address: "http://127.0.0.1:" + server.address().port, close: () => server.close() };
};
const site = await listen((req, res) => {
  requests.push(req.url);
  if (req.url === "/controlled/worker.js") {
    res.setHeader("Content-Type", "text/javascript");
    return res.end(
      'self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));' +
        'self.addEventListener("fetch", (e) => e.waitUntil(self.clients.matchAll().then((list) => {' +
        ' for (const tab of list) tab.postMessage("intercepted"); })));',
    );
  }
  if (req.url.startsWith("/asset.png") || req.url === "/uncached.png") {
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", req.url === "/uncached.png" ? "no-store" : "public, max-age=3600");
    return res.end(sourcePng);
  }
  const svg = req.url === "/mark.svg";
  res.setHeader("Content-Type", svg ? "image/svg+xml" : "text/html;charset=utf-8");
  if (req.url === "/restricted")
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'none'; style-src 'unsafe-inline'; img-src 'self'",
    );
  res.end(svg ? icon : req.url === "/paint" ? paint : fixture);
});
const other = await listen((req, res) => {
  requests.push("external");
  res.setHeader("Content-Type", "image/svg+xml");
  res.end(icon);
});
const locale = process.env.GD_LANG || "zh-CN";
const errors = [];
let browser;
try {
  browser = await chromium.launchPersistentContext("", {
    executablePath: process.env.GD_CHROME,
    channel: /msedge(?:\.exe)?$/i.test(process.env.GD_CHROME || "") ? "msedge" : "chromium",
    headless: true,
    locale,
    viewport: { width: 1280, height: 800 },
    acceptDownloads: true,
    args: [
      "--load-extension=" + folder,
      "--disable-extensions-except=" + folder,
      "--enable-unsafe-extension-debugging",
      "--lang=" + locale,
    ],
  });
  browser.setDefaultTimeout(8000);
  const page = browser.pages()[0] || (await browser.newPage());
  browser.on("page", (tab) => tab.on("pageerror", (e) => errors.push(e.message)));
  page.on("pageerror", (e) => errors.push(e.message));
  const worker =
    browser.serviceWorkers()[0] || (await browser.waitForEvent("serviceworker", { timeout: 12000 }));
  const base = new URL(worker.url());
  const id = base.host;
  const cdp = await browser.browser().newBrowserCDPSession();
  const browserLang = await worker.evaluate(() => chrome.i18n.getUILanguage());
  console.log("Browser", browser.browser().version(), browserLang);
  const until = async (fn) => {
    for (let i = 0; i < 100; i++) {
      const value = await fn();
      if (value) return value;
      await page.waitForTimeout(45);
    }
    throw Error("Timed out waiting for " + fn.toString());
  };

  async function action(mode, { screenshot, hideUrl, withoutGrant } = {}) {
    await page.bringToFront();
    await page.waitForFunction(() => document.visibilityState === "visible" && document.hasFocus());
    const list = await cdp.send("Target.getTargets", { filter: [{ type: "tab" }] });
    const tab = list.targetInfos.find((t) => t.url === page.url());
    if (withoutGrant) await worker.evaluate(() => chrome.action.openPopup());
    else await cdp.send("Extensions.triggerAction", { id, targetId: tab.targetId });
    const popup = await until(async () =>
      (await cdp.send("Target.getTargets")).targetInfos.find(
        (t) => t.url === "chrome-extension://" + id + "/popup.html",
      ),
    );
    const { sessionId } = await cdp.send("Target.attachToTarget", {
      targetId: popup.targetId,
      flatten: false,
    });
    let serial = 0;
    const send = async (method, params = {}) => {
      const number = ++serial;
      const result = new Promise((resolve, reject) => {
        const listen = (e) => {
          if (e.sessionId !== sessionId) return;
          const message = JSON.parse(e.message);
          if (message.id !== number) return;
          stop();
          if (message.error) reject(Error(message.error.message));
          else resolve(message.result);
        };
        const stop = () => {
          cdp.off("Target.receivedMessageFromTarget", listen);
          clearTimeout(timer);
        };
        const timer = setTimeout(() => {
          stop();
          reject(Error("Popup timeout " + method));
        }, 5500);
        cdp.on("Target.receivedMessageFromTarget", listen);
      });
      await cdp.send("Target.sendMessageToTarget", {
        sessionId,
        message: JSON.stringify({ id: number, method, params }),
      });
      return result;
    };
    const run = async (expression) =>
      (await send("Runtime.evaluate", { expression, returnByValue: true })).result.value;
    await until(() =>
      run('document.readyState==="complete" && document.getElementById("pick")?.innerText.length>0'),
    );
    if (screenshot) {
      await page.waitForTimeout(250);
      await writeFile(
        resolve(out, "popup.png"),
        Buffer.from((await send("Page.captureScreenshot")).data, "base64"),
      );
    }
    // Only redact the query metadata. The actual host permission, script
    // injection, messaging and download must still go through the browser.
    if (hideUrl) {
      const hidden = await run(`(() => {
        const query = chrome.tabs.query.bind(chrome.tabs);
        chrome.tabs.query = async (filter) => (await query(filter)).map(({ url, ...tab }) => tab);
        return true;
      })()`);
      assert.equal(hidden, true);
    }
    await run("document.getElementById('" + mode + "').click()");
    if (withoutGrant) {
      const message = await until(() =>
        run('document.getElementById("view").disabled ? "" : document.getElementById("status").textContent'),
      );
      assert.equal(message, await run('chrome.i18n.getMessage("accessDenied")'));
      await run("setTimeout(() => window.close(), 0)");
    }
    await until(async () => {
      const open = (await cdp.send("Target.getTargets")).targetInfos.some(
        (t) => t.targetId === popup.targetId,
      );
      if (open && !withoutGrant) {
        const error = await run("document.getElementById('status')?.textContent").catch(() => "");
        if (error && !/Preparing|准备/.test(error)) throw Error("Popup: " + error);
      }
      return !open;
    });
  }
  async function preview() {
    const tab = await until(() =>
      browser.pages().find((p) => p.url().startsWith("chrome-extension://" + id + "/preview.html")),
    );
    await until(
      async () =>
        (await tab.locator("#save").isEnabled()) ||
        (await tab
          .locator("#message")
          .innerText()
          .then((s) => {
            if (s && !/Preparing|准备/.test(s)) throw Error("Preview: " + s);
            return false;
          })),
    );
    const download = tab.waitForEvent("download");
    await tab.locator("#save").click();
    const file = await download;
    assert(file.suggestedFilename().endsWith(".svg"));
    const svg = await readFile(await file.path(), "utf8");
    assert(svg.startsWith("<svg"));
    assert(
      !/PRIVATE-|<script|<foreignObject|onclick|data-source|https?:\/\/127\.|chrome-extension:\/\/|blob:/i.test(
        svg,
      ),
    );
    assert(
      await tab.evaluate(
        (s) => !new DOMParser().parseFromString(s, "image/svg+xml").querySelector("parsererror"),
        svg,
      ),
    );
    return { tab, svg };
  }
  const center = async (selector) => {
    const r = await page.locator(selector).boundingBox();
    return [Math.floor(r.x + r.width / 2), Math.floor(r.y + r.height / 2)];
  };
  const ready = async () => {
    await page.goto(site.address + "/?PRIVATE-PAGE");
    await page.locator("#other").evaluate(async (el, url) => {
      el.src = url;
      await el.decode();
    }, other.address + "/unreadable.svg");
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(180);
  };

  await ready();
  const count = requests.length;
  // Opening a popup programmatically does not give the extension activeTab.
  // Run before the first toolbar invocation so this origin has no previous grant.
  await action("view", { withoutGrant: true });
  await action("pick", { screenshot: true });
  const trigger = await center("#details");
  await page.mouse.move(...trigger);
  await page.keyboard.press("Escape");
  await page.mouse.click(...trigger);
  assert.equal(await page.title(), "button fired", "Escape restored page input");
  await page.evaluate(() => (document.title = "Local website"));
  await action("pick");
  await page.mouse.move(trigger[0] - 3, trigger[1]);
  await page.mouse.move(...trigger);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowDown");
  await page.mouse.click(...trigger);
  const single = await preview();
  assert.equal(await page.title(), "Local website");
  assert(single.svg.includes("查看明细") && !single.svg.includes("Riverside"));
  assert(single.svg.includes("linearGradient"));
  await single.tab.close();
  await action("pick");
  await page.mouse.move(...trigger);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(100);
  await page.screenshot({ path: resolve(out, "pick.png") });
  await page.keyboard.press("Enter");
  const { tab, svg } = await preview();
  await writeFile(resolve(out, "card.svg"), svg);
  assert(
    svg.includes("Riverside") && svg.includes("26,480") && svg.includes("polyline") && !svg.includes("Slot"),
  );
  assert(!svg.includes("<image"));
  await tab.screenshot({ path: resolve(out, "preview.png") });
  await tab.emulateMedia({ colorScheme: "dark" });
  await tab.screenshot({ path: resolve(out, "dark.png") });
  await tab.locator("#zoom").click();
  assert(await tab.locator("#image").evaluate((img) => img.classList.contains("actual")));
  await tab.locator("#zoom").click();
  // Check the copy payload without changing the user's clipboard.
  await tab.evaluate(() => {
    navigator.clipboard.writeText = async (text) => {
      window.lastCopied = text;
    };
  });
  await tab.locator("#copy").click();
  assert.equal(await tab.evaluate(() => window.lastCopied), svg);
  for (const width of [900, 390, 320]) {
    await tab.setViewportSize({ width, height: 750 });
    assert(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await tab.reload();
  await tab
    .locator("#message")
    .filter({ hasText: /expired|失效/ })
    .waitFor();
  await tab.close();
  await action("view");
  const full = await preview();
  assert.equal((full.svg.match(/Slot 01/g) || []).length, 1);
  assert(full.svg.includes("Shadow"));
  assert(!full.svg.includes("OFFSCREEN"));
  assert(full.svg.includes("data:image/svg+xml;base64," + icon.toString("base64")));
  assert(full.svg.includes("26,480"));
  assert(full.svg.includes("&amp;") && full.svg.includes("&lt;"));
  assert.match(await full.tab.locator("#note").innerText(), /skipped|跳过/i);
  assert.match(await full.tab.locator("#note").innerText(), /hidden|隐藏/i);
  await writeFile(resolve(out, "view.svg"), full.svg);
  assert.equal(requests.length, count, "The exporter must not fetch remote images");
  await full.tab.close();
  await page.goto(site.address + "/example");
  await page.evaluate(() => document.fonts.ready);
  await page.locator("#card").screenshot({ path: resolve(out, "original.png") });
  const card = await page.locator("#card").boundingBox();
  const spot = [Math.round(card.x + 22), Math.round(card.y + 32)];
  await action("pick");
  await page.mouse.move(...spot);
  await page.waitForTimeout(140);
  await page.screenshot({ path: resolve(out, "select.png") });
  await page.mouse.click(...spot);
  const example = await preview();
  assert.equal(example.svg, svg);
  await example.tab.locator("#image").screenshot({ path: resolve(out, "exported.png") });
  await example.tab.close();
  // #1: a missing URL must not veto an otherwise accessible tab.
  for (const mode of ["pick", "view"]) {
    await action(mode, { hideUrl: true });
    if (mode === "pick") {
      await page.mouse.move(...spot);
      await page.mouse.click(...spot);
    }
    const redacted = await preview();
    assert(redacted.svg.includes("Riverside"));
    await redacted.tab.close();
  }
  await page.goto(site.address + "/restricted");
  await action("pick");
  await page.mouse.move(...trigger);
  await page.mouse.click(...trigger);
  const strict = await preview();
  assert(strict.svg.includes("查看明细"));
  await strict.tab.close();
  await checkRendering({ page, action, preview, url: site.address + "/paint" });
  await checkSources({ page, action, preview, requests, site, other, icon, sourcePng, out });
  await checkImages({ page, action, preview, until, browser, id, out, requests });
  await checkControlledPage({ page, action, preview, site, requests });
  assert.deepEqual(errors, []);
  console.log(
    "PASS / denied access, missing URL, pick, keyboard, cancel, viewport, copy payload, save, privacy, CSP, SVG, reload, single-use data",
  );
} finally {
  if (errors.length) console.log(errors);
  await browser?.close();
  site.close();
  other.close();
}
