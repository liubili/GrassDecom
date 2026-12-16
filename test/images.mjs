// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

async function download(tab) {
  const pending = tab.waitForEvent("download");
  await tab.locator("#save").click();
  const file = await pending;
  const svg = await readFile(await file.path(), "utf8");
  assert.doesNotMatch(svg, /blob:|file:|PRIVATE-|<script|<foreignObject|onerror=/i);
  const images = await tab.evaluate(async (source) => {
    const doc = new DOMParser().parseFromString(source, "image/svg+xml");
    if (doc.querySelector("parsererror")) throw Error("Invalid SVG");
    const image = new Image();
    image.src = URL.createObjectURL(new Blob([source], { type: "image/svg+xml" }));
    await image.decode();
    URL.revokeObjectURL(image.src);
    return Array.from(doc.querySelectorAll("image"), (item) => ({
      href: item.getAttribute("href"),
      box: ["x", "y", "width", "height"].map((k) => Number(item.getAttribute(k))),
    }));
  }, svg);
  return { svg, images, name: file.suggestedFilename() };
}

async function input(tab, list, count) {
  await tab.locator("#files").setInputFiles(list);
  await tab.waitForFunction((n) => document.querySelectorAll(".layer").length === n, count);
}

function original(image, type, bytes) {
  assert.equal(image.href, "data:image/" + type + ";base64," + bytes.toString("base64"));
}

export async function checkImages({ page, action, preview, until, browser, id, out, requests }) {
  const png = {
    name: "PRIVATE-logo.png",
    mimeType: "image/png",
    buffer: await readFile("extension/icons/128.png"),
  };
  const formats = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 240;
    canvas.height = 120;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#b62e28";
    ctx.fillRect(0, 0, 240, 120);
    return ["jpeg", "webp"].map((k) => canvas.toDataURL("image/" + k).split(",")[1]);
  });
  const jpg = {
    name: "PRIVATE-photo.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(formats[0], "base64"),
  };
  const webp = {
    name: "PRIVATE-image.webp",
    mimeType: "image/webp",
    buffer: Buffer.from(formats[1], "base64"),
  };
  const gif = {
    name: "PRIVATE-icon.gif",
    mimeType: "image/gif",
    buffer: Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64"),
  };

  const count = requests.length;
  await action("import");
  const tab = await until(() =>
    browser.pages().find((p) => p.url() === "chrome-extension://" + id + "/preview.html#import"),
  );
  await tab.locator("#choose").waitFor();
  assert(await tab.locator("#save").isDisabled());
  await tab.screenshot({ path: resolve(out, "import.png") });
  const pendingChooser = tab.waitForEvent("filechooser");
  await tab.locator("#choose").click();
  const chooser = await pendingChooser;
  assert(chooser.isMultiple());
  await chooser.setFiles([png]);
  await tab.locator(".layer").waitFor();
  const box = await tab.locator(".layer").boundingBox();
  assert.equal(box.width, 128);
  assert.equal(box.height, 128);
  const first = await download(tab);
  assert.equal(first.name, "GrassDecom-128x128.svg");
  assert.deepEqual(first.images[0].box, [0, 0, 128, 128]);
  original(first.images[0], "png", png.buffer);
  assert.doesNotMatch(first.svg, /<path|<text|<rect/);
  // Resolve an image from the downloaded SVG in an independent, offline document.
  const pixel = await tab.evaluate(async (svg) => {
    const img = new Image();
    img.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    await img.decode();
    const c = document.createElement("canvas").getContext("2d");
    c.drawImage(img, 0, 0);
    URL.revokeObjectURL(img.src);
    return c.getImageData(64, 64, 1, 1).data[3];
  }, first.svg);
  assert(pixel > 200);
  const invalid = {
    ...png,
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>0</script></svg>'),
  };
  for (const [files, error] of [
    [[jpg, invalid], "invalidImage"],
    [[{ ...png, buffer: png.buffer.subarray(0, 16) }], "invalidImage"],
    [[{ ...png, buffer: Buffer.alloc(6 * 1024 * 1024 + 1) }], "fileLarge"],
    [Array(12).fill(png), "batchLarge"],
  ]) {
    await tab.locator("#files").setInputFiles(files);
    await tab.waitForFunction(
      (key) => document.getElementById("note").textContent === chrome.i18n.getMessage(key),
      error,
    );
    assert.equal((await download(tab)).svg, first.svg, "failed import must preserve previous artwork");
  }
  const pendingAdd = tab.waitForEvent("filechooser");
  await tab.locator("#add").click();
  await (await pendingAdd).setFiles([jpg, webp, gif, png]);
  await tab.locator(".layer").nth(4).waitFor();
  const multi = await download(tab);
  for (const [i, type, file] of [
    [0, "png", png],
    [1, "jpeg", jpg],
    [2, "webp", webp],
    [3, "gif", gif],
    [4, "png", png],
  ]) {
    original(multi.images[i], type, file.buffer);
  }
  for (let i = 0; i < 5; i++) await tab.locator("#remove").click();
  assert(await tab.locator("#save").isDisabled());
  assert(await tab.locator("#choose").isVisible());
  await input(tab, [jpg], 1);
  const replacement = await download(tab);
  assert.equal(replacement.name, "GrassDecom-240x120.svg");
  original(replacement.images[0], "jpeg", jpg.buffer);
  await tab.close();

  await action("view");
  const { tab: view, svg } = await preview();
  await view.evaluate(
    ({ name, mimeType, bytes }) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(bytes)], name, { type: mimeType }));
      const canvas = document.getElementById("canvas");
      for (const type of ["dragover", "drop"])
        canvas.dispatchEvent(new DragEvent(type, { dataTransfer: transfer }));
    },
    { name: png.name, mimeType: png.mimeType, bytes: Array.from(png.buffer) },
  );
  const handle = view.locator(".layer");
  await handle.waitFor();
  await view.screenshot({ path: resolve(out, "embedded.png") });
  await view.locator("#width").fill("96");
  await view.locator("#left").fill("640");
  await view.locator("#top").fill("400");
  await handle.focus();
  await view.keyboard.press("ArrowRight");
  await view.keyboard.press("Shift+ArrowUp");
  let result = await download(view);
  assert(result.svg.startsWith(svg.slice(0, -6)));
  assert.deepEqual(result.images.at(-1).box, [641, 390, 96, 96]);
  original(result.images.at(-1), "png", png.buffer);
  const before = await handle.boundingBox();
  const board = await view.locator("#board").boundingBox();
  await view.mouse.move(before.x + 9, before.y + 8);
  await view.mouse.down();
  await view.mouse.move(before.x + 49, before.y + 28, { steps: 5 });
  await view.mouse.up();
  result = await download(view);
  const [x, y] = result.images.at(-1).box;
  assert(Math.abs(x - 641 - (40 * 1280) / board.width) < 1);
  assert(Math.abs(y - 390 - (20 * 800) / board.height) < 1);
  await view.evaluate(() => {
    navigator.clipboard.writeText = async (text) => {
      window.testCopy = text;
    };
  });
  await view.locator("#copy").click();
  assert.equal(await view.evaluate(() => window.testCopy), result.svg);
  await view.locator("#done").click();
  assert(await view.locator("#controls").isHidden());
  await view.locator("#layers").click();
  await view.locator("#center").click();
  assert.deepEqual((await download(view)).images.at(-1).box, [592, 352, 96, 96]);
  await view.emulateMedia({ colorScheme: "dark" });
  for (const w of [900, 390, 320]) {
    await view.setViewportSize({ width: w, height: 760 });
    assert(await view.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const art = await view.locator("#board").boundingBox();
    const layer = await handle.boundingBox();
    assert(Math.abs(layer.width / art.width - 96 / 1280) < 0.001);
    assert(Math.abs(art.width / art.height - 1.6) < 0.02);
  }
  await view.screenshot({ path: resolve(out, "layers-narrow.png") });
  await view.locator("#remove").click();
  assert.equal((await download(view)).svg, svg);
  await view.close();
  assert.equal(requests.length, count, "local imports must not load additional page resources");
  console.log(
    "PASS / original PNG, JPEG, WebP, GIF bytes, batch rollback, standalone, drag, keyboard, resize, clipboard and download",
  );
}
