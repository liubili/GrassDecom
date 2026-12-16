// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

const source = await readFile("extension/bitmap.js", "utf8");
const { place, load } = runInNewContext(source + "\nbitmaps");

test("Placed images keep their ratio and stay within the canvas", () => {
  for (const page of [
    { w: 400, h: 300 },
    { w: 1, h: 2 },
    { w: 1800, h: 1 },
  ]) {
    for (const layer of [
      { w: 1, h: 10 },
      { w: 20, h: 1 },
      { w: 1600, h: 900 },
    ]) {
      for (const width of [-2, 0, 1, 50.5, 5000]) {
        place(layer, page, -8, 1000, width);
        assert(layer.width > 0 && layer.height > 0);
        assert(Math.abs(layer.width / layer.height - layer.w / layer.h) < 1e-6);
        assert.equal(layer.x, 0);
        assert(layer.y >= 0 && layer.width <= page.w && layer.y + layer.height <= page.h + 1e-6);
      }
    }
  }
});

test("Reject non-raster files and oversized batches before opening an image", async () => {
  const bad = new Blob(["<svg />"], { type: "image/png" });
  await assert.rejects(load([bad], [], 0), /invalidImage/);
  await assert.rejects(load([{ size: 6 * 1024 * 1024 + 1 }], [], 0), /fileLarge/);
  await assert.rejects(load(Array(13).fill(bad), [], 0), /batchLarge/);
  await assert.rejects(load([bad], [], 11_999_900), /batchLarge/);
  await assert.rejects(load([{ size: 4000 }], [{ href: "12345", w: 1, h: 1 }], 11_995_000), /batchLarge/);
});
