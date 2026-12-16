// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export async function checkSources({ page, action, preview, requests, site, other, icon, sourcePng, out }) {
  await page.goto(site.address + "/example");
  const privateSrc = "/asset.png?PRIVATE-SOURCE";
  await page.setContent(
    "<style>body{margin:0;background:white}img{display:block}</style>" +
      '<picture><source srcset="' +
      privateSrc +
      ' 2x"><img id="logo" width="88" height="44" src="/missing.png" style="object-fit:contain"></picture>' +
      '<img width="36" height="36" src="' +
      privateSrc +
      '">' +
      '<div id="bg" style="width:160px;height:80px;background:linear-gradient(#0000,#0000),url(&quot;' +
      privateSrc +
      '&quot;) center/40px 40px no-repeat #fff"></div>' +
      '<div id="repeat" style="width:120px;height:40px;background:url(&quot;' +
      privateSrc +
      '&quot;) 0 0/40px 40px repeat-x"></div>' +
      '<img id="drop" width="44" height="44" src="/uncached.png">' +
      '<img width="32" height="32" src="' +
      other.address +
      '/blocked.svg">' +
      '<img src="/mark.svg" width="44" height="44">' +
      '<div contenteditable="true"><img src="/asset.png?PRIVATE-EDIT"></div>',
  );
  const files = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 20;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#a33158";
    ctx.fillRect(0, 0, 32, 20);
    const jpg = canvas.toDataURL("image/jpeg");
    const webp = canvas.toDataURL("image/webp");
    const bytes = Uint8Array.from(atob(webp.split(",")[1]), (ch) => ch.charCodeAt(0));
    const blob = URL.createObjectURL(new Blob([bytes], { type: "image/webp" }));
    const badge =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><circle cx="6" cy="6" r="5" fill="red"/></svg>';
    const unsafe =
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>void 0</script><rect width="10" height="10"/></svg>';
    const data = (s) => "data:image/svg+xml," + encodeURIComponent(s);
    for (const src of [jpg, blob, data(badge), data(unsafe)]) {
      const img = new Image(36, 24);
      img.src = src;
      document.body.append(img);
    }
    const hidden = new Image(32, 20);
    hidden.style.cssText = "position:absolute;top:1800px";
    hidden.src = canvas.toDataURL("image/png");
    const edit = new Image();
    edit.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";
    document.querySelector("[contenteditable]").append(edit);
    document.body.append(hidden);
    await Promise.all([...document.images].map((i) => i.decode()));
    return { jpg, webp, badge, unsafe, offscreen: hidden.src };
  });
  await page.waitForTimeout(130);
  const count = requests.length;
  const reference = await page.screenshot({ clip: { x: 0, y: 0, width: 170, height: 205 } });
  await action("view");
  const { tab, svg } = await preview();
  const original = "data:image/png;base64," + sourcePng.toString("base64");
  const dataSvg = (s) => "data:image/svg+xml;base64," + Buffer.from(s).toString("base64");
  for (const href of [original, files.jpg, files.webp, dataSvg(files.badge), dataSvg(icon)])
    assert(svg.includes(href), "Lost original " + href.slice(0, 28));
  assert.equal(svg.split(original).length, 2, "one stored original for four placements");
  assert(!svg.includes(files.offscreen) && !svg.includes(dataSvg(files.unsafe)));
  assert.doesNotMatch(svg, /PRIVATE-|data:image\/gif|https?:\/\/127\.|blob:|file:/i);
  const diff = await tab.locator("#image").evaluate(async (image, png) => {
    const ref = new Image();
    const bytes = Uint8Array.from(atob(png), (ch) => ch.charCodeAt(0));
    ref.src = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
    await ref.decode();
    URL.revokeObjectURL(ref.src);
    const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    c.canvas.width = 170;
    c.canvas.height = 205;
    function pixels(img) {
      c.clearRect(0, 0, c.canvas.width, c.canvas.height);
      c.drawImage(img, 0, 0);
      return c.getImageData(0, 0, 170, 200).data;
    }
    const a = pixels(ref),
      b = pixels(image);
    // Compare each entire placement, including transparent margins. Browser
    // sampling can vary at antialiased edges when scaling a bitmap in SVG.
    const regions = [
      [0, 0, 88, 44],
      [0, 44, 36, 36],
      [0, 80, 160, 80],
      [0, 160, 120, 40],
    ];
    return regions.map(([x, y, w, h]) => {
      let delta = 0;
      for (let row = y; row < y + h; row++) {
        for (let i = (row * 170 + x) * 4; i < (row * 170 + x + w) * 4; i++) delta += Math.abs(a[i] - b[i]);
      }
      return delta / (w * h * 3);
    });
  }, reference.toString("base64"));
  console.log("Image MAE", diff.map((value) => value.toFixed(2)).join(", "));
  assert(
    diff.every((d) => d <= 5),
    "page and SVG placements differ by " + diff,
  );
  await tab.locator("#sources").click();
  const gallery = tab.locator("#gallery");
  assert(await gallery.isVisible());
  assert.match(await gallery.innerText(), /原图|Original/);
  assert.match(await gallery.innerText(), /viewBox 12 × 12/);
  assert.match(await gallery.innerText(), /快照|Snapshot/);
  assert.match(await gallery.innerText(), /未读取|unavailable/i);
  await tab.waitForFunction(() =>
    [...document.querySelectorAll("#sourceList img")].every((img) => img.complete && img.naturalWidth),
  );
  assert.equal(await gallery.locator("a[download]").count(), 7);
  await tab.screenshot({ path: resolve(out, "source-images.png") });
  const pending = tab.waitForEvent("download");
  await gallery.locator("a[download]").first().click();
  const file = await pending;
  assert.deepEqual(await readFile(await file.path()), sourcePng);
  assert.match(file.suggestedFilename(), /^GrassDecom-.*\.png$/);
  await tab.setViewportSize({ width: 320, height: 750 });
  assert(await gallery.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await tab.screenshot({ path: resolve(out, "sources-mobile.png") });
  await tab.keyboard.press("Escape");
  assert(!(await gallery.isVisible()));
  assert(await tab.locator("#sources").evaluate((el) => document.activeElement === el));
  await tab.locator("#sources").click();
  assert.equal(await gallery.locator("a[download]").count(), 7);
  await gallery.locator("button").click();
  assert(!(await gallery.isVisible()));
  await tab.close();
  await action("pick");
  await page.mouse.click(44, 20);
  const single = await preview();
  assert(single.svg.includes(original));
  assert.equal((single.svg.match(/<image\b/g) || []).length, 1);
  assert(!single.svg.includes(files.jpg));
  await single.tab.close();
  assert.equal(requests.length, count, "no extra origin requests or cross-origin retries");
  await checkPlacements({ page, action, preview, requests, files, original, privateSrc });
  console.log(
    "PASS / page originals, cache, responsive image, CSS backgrounds, SVG safety, snapshots and image downloads",
  );
}

async function checkPlacements({ page, action, preview, requests, files, original, privateSrc }) {
  const doc =
    "<style>body{margin:0}svg,img{display:block}</style>" +
    '<svg width="80" height="40" viewBox="0 0 80 40">' +
    '<image width="80" height="40" href="' +
    privateSrc +
    '" preserveAspectRatio="xMaxYMid slice"/>' +
    '<image x="130" width="30" height="30" href="' +
    files.offscreen +
    '"/>' +
    "</svg>" +
    '<div style="width:120px;height:68px;background:url(&quot;' +
    privateSrc +
    '&quot;) right 7px bottom 3px/18px 18px repeat"></div>' +
    '<img src="' +
    files.jpg +
    '" width="32" height="10" style="object-fit:cover;object-position:100% 100%">' +
    '<div style="height:20px;overflow:hidden"><div style="height:30px"></div>' +
    '<img width="32" height="20" src="' +
    files.offscreen +
    '"></div>' +
    '<div style="width:80px;height:40px;background:url(&quot;' +
    files.offscreen +
    '&quot;) 400px 400px/16px no-repeat"></div>' +
    '<div style="width:80px;height:40px;background:url(&quot;' +
    files.offscreen +
    '&quot;)" contenteditable></div>';
  await page.setContent(doc);
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  const count = requests.length;
  await action("view");
  const { tab, svg } = await preview();
  assert.equal(svg.split(original).length, 2);
  assert.equal((svg.match(/<image\b/g) || []).length, 2);
  assert(!svg.includes(files.offscreen), "clipped and editable content must stay out of the file");
  assert.match(svg, /<pattern [^>]*patternUnits="userSpaceOnUse"/);
  assert.match(svg, /<image [^>]*x="0" y="-20" width="80" height="80"/);
  assert.match(svg, /<image [^>]*x="0" y="98" width="32" height="20"/);
  assert(svg.includes(files.jpg), "cover must retain the original, clipped to its slot");
  assert.equal(requests.length, count);
  await tab.close();
}

export async function checkControlledPage({ page, action, preview, site, requests }) {
  // Sites can intercept even cache-only lookups. Load the image first so the
  // worker only observes requests caused by exporting.
  await page.goto(site.address + "/controlled/page");
  await page.setContent('<img width="24" height="24" src="/asset.png?worker">');
  await page.locator("img").evaluate((img) => img.decode());
  await page.evaluate(() => navigator.serviceWorker.register("/controlled/worker.js"));
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.evaluate(() => {
    window.intercepted = false;
    navigator.serviceWorker.addEventListener("message", () => {
      window.intercepted = true;
    });
  });
  const count = requests.length;
  await action("view");
  const { tab, svg } = await preview();
  assert(svg.includes("data:image/png;base64,"));
  await tab.locator("#sources").click();
  assert.match(await tab.locator("#sourceStatus").innerText(), /快照|Snapshot/);
  assert(!(await page.evaluate(() => window.intercepted)), "website worker intercepted a lookup");
  assert.equal(requests.length, count);
  await tab.close();
  console.log("PASS / no cache requests through a site service worker");
}
