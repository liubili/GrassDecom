// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { crc32, deflateRawSync } from "node:zlib";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

export const files = [
  "manifest.json",
  "popup.html",
  "popup.js",
  "common.js",
  "style.css",
  "worker.js",
  "picker.js",
  "paint.js",
  "page-images.js",
  "svg.js",
  "preview.html",
  "bitmap.js",
  "preview.js",
  "icons/16.png",
  "icons/32.png",
  "icons/48.png",
  "icons/128.png",
  "_locales/en/messages.json",
  "_locales/zh_CN/messages.json",
  "LICENSE",
];

// A small, reproducible ZIP. Store a fixed DOS date and no machine paths.
// Only the files above can enter the published extension.
const u16 = (value) => {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(value);
  return b;
};
const u32 = (value) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(value);
  return b;
};
export async function pack() {
  const local = [],
    directory = [];
  let offset = 0;
  for (const path of files) {
    const name = Buffer.from(path);
    const raw = await readFile(path === "LICENSE" ? path : "extension/" + path);
    const data = deflateRawSync(raw, { level: 9 });
    const fields = Buffer.concat([
      u16(20),
      u16(0x800),
      u16(8),
      u16(0),
      u16(33),
      u32(crc32(raw)),
      u32(data.length),
      u32(raw.length),
      u16(name.length),
      u16(0),
    ]);
    const header = Buffer.concat([u32(0x04034b50), fields, name]);
    local.push(header, data);
    directory.push(u32(0x02014b50), u16(20), fields, u16(0), u16(0), u16(0), u32(0), u32(offset), name);
    offset += header.length + data.length;
  }
  const index = Buffer.concat(directory);
  return Buffer.concat([
    ...local,
    index,
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(index.length),
    u32(offset),
    u16(0),
  ]);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { version } = JSON.parse(await readFile("extension/manifest.json", "utf8"));
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(version, JSON.parse(await readFile("package.json", "utf8")).version);
  const zip = await pack();
  const file = "GrassDecom-" + version + ".zip";
  const sum = createHash("sha256").update(zip).digest("hex") + "  " + file;
  await mkdir("dist", { recursive: true });
  await writeFile("dist/" + file, zip);
  await writeFile("dist/SHA256SUMS.txt", sum + "\n");
  console.log(sum);
}
