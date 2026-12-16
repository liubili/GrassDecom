// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
import assert from "node:assert/strict";

export async function checkRendering({ page, action, preview, url }) {
  await page.goto(url);
  const screenshot = await page.screenshot({ clip: { x: 0, y: 0, width: 920, height: 390 } });
  await action("view");
  const { tab, svg } = await preview();
  assert.match(svg, /<radialGradient/);
  assert.match(svg, /spreadMethod="repeat"/);
  assert.match(svg, /stop-opacity="0"/);
  assert.match(svg, /<feGaussianBlur stdDeviation="15"/);
  assert.match(svg, /<feMergeNode in="SourceGraphic"/);
  assert.match(svg, /xml:space="preserve"[^>]*> =  7</);
  assert.doesNotMatch(svg, /NaN|Infinity|PRIVATE-|background-image:|style="/);
  // Sample the decoded download, not the original DOM or a matching string in <defs>.
  const { colors, original } = await tab.locator("#image").evaluate(async (image, png) => {
    const reference = new Image();
    const bytes = Uint8Array.from(atob(png), (ch) => ch.charCodeAt(0));
    reference.src = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
    await reference.decode();
    URL.revokeObjectURL(reference.src);
    const c = document.createElement("canvas");
    c.width = image.naturalWidth;
    c.height = image.naturalHeight;
    const context = c.getContext("2d", { willReadFrequently: true });
    const sample = (source) => {
      context.drawImage(source, 0, 0);
      const rgb = (x, y) => Array.from(context.getImageData(x, y, 1, 1).data).slice(0, 3);
      return {
        inset: rgb(100, 54),
        outer: rgb(140, 183),
        spread: rgb(49, 90),
        center: rgb(518, 88),
        edge: rgb(374, 88),
        fade: rgb(468, 88),
        dot: rgb(576, 158),
        red: rgb(678, 90),
        ellipse: rgb(770, 112),
        black: rgb(866, 112),
        first: rgb(62, 310),
        second: rgb(83, 310),
        third: rgb(102, 310),
        icon: rgb(378, 275),
        translated: rgb(602, 308),
        decoration: rgb(617, 326),
        shifted: rgb(614, 307),
        silhouette: rgb(744, 336),
        clear: rgb(763, 321),
        chain: rgb(812, 331),
      };
    };
    return { colors: sample(image), original: sample(reference) };
  }, screenshot.toString("base64"));
  for (const [name, channels] of Object.entries(colors)) {
    assert(
      channels.every((n, i) => Math.abs(n - original[name][i]) <= 5),
      name + " differs from the page: " + channels + " vs " + original[name],
    );
  }
  assert.deepEqual(colors.inset, [255, 207, 32]);
  assert(colors.spread[1] < 120, "first shadow darkens the green underneath");
  assert(
    colors.outer.every((v) => v > 155 && v < 230),
    "shadow extends beyond overflow:hidden",
  );
  assert(colors.center[0] > 130 && colors.center[1] > 164);
  assert(colors.fade[0] > 75 && colors.fade[1] > 120, "white fades without a black fringe");
  assert.deepEqual(colors.edge, [22, 85, 60]);
  assert.deepEqual(colors.dot, [255, 255, 255]);
  assert.deepEqual(colors.red, [255, 0, 0]);
  assert(colors.ellipse.every((n) => n > 240));
  assert.deepEqual(colors.black, [0, 0, 0]);
  assert.deepEqual(colors.first, [255, 0, 0]);
  assert.deepEqual(colors.second, [0, 0, 255]);
  assert.deepEqual(colors.third, colors.first);
  assert.deepEqual(colors.icon, [18, 180, 103]);
  assert.deepEqual(colors.translated, [22, 85, 60]);
  assert.deepEqual(colors.decoration, [247, 174, 51]);
  assert.deepEqual(colors.shifted, [212, 24, 60]);
  assert.deepEqual(colors.silhouette, [212, 24, 60]);
  assert.deepEqual(colors.clear, [255, 255, 255]);
  assert(colors.chain[0] === 255 && colors.chain[1] > 210 && colors.chain[2] > 140);
  assert.doesNotMatch(await tab.locator("#note").innerText(), /skipped|跳过/i);
  await tab.close();

  await action("pick");
  await page.mouse.click(140, 95);
  const card = await preview();
  assert.match(card.svg, /width="330" height="210"/);
  assert.match(card.svg, /<feGaussianBlur/);
  assert.doesNotMatch(card.svg, /radialGradient|<text/);
  await card.tab.close();
  await action("pick");
  await page.mouse.click(698, 306);
  const icon = await preview();
  assert.match(icon.svg, /width="86" height="72"/);
  assert.match(icon.svg, /<feDropShadow[^>]*stdDeviation="2"/);
  assert.doesNotMatch(icon.svg, /<text|<rect/);
  await icon.tab.close();

  await page.locator("#translated").evaluate((el) => (el.style.transform = "rotate(15deg)"));
  await action("view");
  const rotated = await preview();
  assert.match(await rotated.tab.locator("#note").innerText(), /skipped|跳过/i);
  await rotated.tab.close();
  console.log("PASS / decoded shadows, gradients, translated decorations, paint order and selection bounds");
}
