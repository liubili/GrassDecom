// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { crc32, inflateRawSync } from "node:zlib";
import { files, pack } from "../tools/pack.mjs";

const read = (path) => readFile("extension/" + path, "utf8");
test("The extension needs only a user gesture and scripting", async () => {
  const manifest = JSON.parse(await read("manifest.json"));
  assert.deepEqual(manifest.permissions, ["activeTab", "scripting"]);
  assert.equal(manifest.manifest_version, 3);
  for (const key of [
    "content_scripts",
    "host_permissions",
    "optional_host_permissions",
    "externally_connectable",
    "web_accessible_resources",
    "key",
    "update_url",
  ])
    assert(!Object.hasOwn(manifest, key));
  for (const file of files.filter((f) => f.endsWith(".js"))) {
    const src = await read(file);
    assert.doesNotMatch(
      src,
      /\b(XMLHttpRequest|WebSocket|eval|sendBeacon|localStorage|indexedDB|innerHTML)\b\s*[(.=\[]/,
    );
    assert.equal((src.match(/\bfetch\b\s*[(.=\[]/g) || []).length, file === "page-images.js" ? 1 : 0);
    if (file === "page-images.js") {
      const options = /await fetch\(target, \{([^{}]+)\}\)/.exec(src)?.[1];
      assert.match(options, /mode: "same-origin"/);
      assert.match(options, /cache: "only-if-cached"/);
      assert.match(options, /referrerPolicy: "no-referrer"/);
      assert.match(options, /redirect: "error"/);
      assert(src.includes("navigator.serviceWorker?.controller"));
    }
  }
});
test("Localizations match both UIs and the manifest", async () => {
  const en = JSON.parse(await read("_locales/en/messages.json"));
  const zh = JSON.parse(await read("_locales/zh_CN/messages.json"));
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort());
  for (const obj of [en, zh]) {
    assert(Object.values(obj).every((x) => x.message.trim().length));
    assert(obj.description.message.length <= 132);
    const docs = (await Promise.all(["popup.html", "preview.html", "manifest.json"].map(read))).join(" ");
    for (const match of docs.matchAll(/data-msg="(\w+)"|__MSG_(\w+)__/g)) assert(obj[match[1] || match[2]]);
  }
});
test("All data stays out of external links", async () => {
  const funding = await readFile(".github/FUNDING.yml", "utf8");
  for (const name of ["popup.html", "preview.html"]) {
    const html = await read(name);
    const links = [...html.matchAll(/<a\s[^>]*href="([^"]+)"[^>]*>/g)];
    assert.equal(links.length, name === "popup.html" ? 3 : 4);
    assert.equal(links.filter(([, href]) => href === "https://ifdian.net/a/liu_bili_Grass").length, 1);
    for (const [tag, href] of links) {
      assert(tag.includes('rel="noreferrer"'));
      assert(href.startsWith("https://github.com/liubili/GrassDecom") || funding.includes('"' + href + '"'));
      assert(!new URL(href).search);
    }
  }
});
test("Release archive is deterministic and contains the original source", async () => {
  const zip = await pack();
  assert.deepEqual(zip, await pack());
  assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
  assert.equal(zip.readUInt16LE(zip.length - 12), files.length);
  let index = zip.readUInt32LE(zip.length - 6);
  for (const name of files) {
    assert.equal(zip.readUInt32LE(index), 0x02014b50);
    const n = zip.readUInt16LE(index + 28);
    assert.equal(zip.toString("utf8", index + 46, index + 46 + n), name);
    const start = zip.readUInt32LE(index + 42);
    assert.equal(zip.readUInt32LE(start), 0x04034b50);
    const data = start + 30 + n;
    const raw = inflateRawSync(zip.subarray(data, data + zip.readUInt32LE(index + 20)));
    assert.equal(crc32(raw), zip.readUInt32LE(index + 16));
    assert.deepEqual(raw, await readFile(name === "LICENSE" ? name : "extension/" + name));
    index += 46 + n;
  }
  assert.equal(index, zip.length - 22);
});
