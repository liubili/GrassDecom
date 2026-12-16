// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

const source = await readFile("extension/popup.js", "utf8");
const current = { id: 42, url: "https://example.org/" };
const documentFrame = { frameId: 0, documentId: "first-document" };

async function click({
  tabs = [current],
  frames = [documentFrame],
  injectError,
  reply = true,
  mode = "view",
} = {}) {
  const calls = { injected: [], sent: [], closed: false, queried: false, opened: [] };
  const buttons = ["view", "pick", "import"].map((id) => ({
    id,
    addEventListener(type, action) {
      if (type === "click") this.click = action;
    },
  }));
  const status = {};
  const chrome = {
    runtime: { getURL: (path) => "chrome-extension://test/" + path },
    tabs: {
      async create(options) {
        calls.opened.push(structuredClone(options));
      },
      async query(filter) {
        calls.queried = true;
        assert.deepEqual(structuredClone(filter), { currentWindow: true, active: true });
        return tabs;
      },
      async sendMessage(...args) {
        calls.sent.push(structuredClone(args));
        if (reply instanceof Error) throw reply;
        return reply;
      },
    },
    scripting: {
      async executeScript({ target }) {
        calls.injected.push(structuredClone(target));
        if (injectError) throw injectError;
        return frames;
      },
    },
  };
  runInNewContext(source, {
    URL,
    chrome,
    window: { close: () => (calls.closed = true) },
    document: { querySelectorAll: () => buttons },
    byId: (id) => (id === "status" ? status : buttons.find((b) => b.id === id)),
    msg: (key) => key,
  });
  await buttons.find((button) => button.id === mode).click();
  assert(buttons.every((b) => !b.disabled));
  return { ...calls, message: status.textContent };
}

test("A missing or empty URL does not veto the current tab (#1)", async () => {
  for (const url of [
    undefined,
    "",
    current.url,
    "http://localhost:3000/",
    "https://chromewebstore.google.com.example.org/",
  ]) {
    const result = await click({ tabs: [{ id: 42, url }] });
    assert.deepEqual(result.injected, [{ tabId: 42 }]);
    assert.deepEqual(result.sent, [[42, { mode: "view" }, { documentId: "first-document" }]]);
    assert(result.closed);
  }
});

test("Missing, invalid or ambiguous targets never select another tab", async () => {
  for (const tabs of [[], [{}], [{ id: -1 }], [current, { id: 43 }]]) {
    const result = await click({ tabs });
    assert.equal(result.message, "noTab");
    assert.deepEqual(result.injected, []);
    assert(!result.closed);
  }
});

test("Known internal pages, local files and stores are rejected before injection", async () => {
  for (const url of [
    "chrome://settings/",
    "edge://extensions/",
    "about:blank",
    "file:///example.html",
    "chrome-extension://example/preview.html",
    "https://chrome.google.com/webstore/detail/test",
    "https://chromewebstore.google.com/detail/test",
  ]) {
    const result = await click({ tabs: [{ id: 42, url }] });
    assert.equal(result.message, "blocked");
    assert.deepEqual(result.injected, []);
  }
});

test("Injection errors are actionable and never echo the page URL", async () => {
  for (const [reason, message] of [
    ["Cannot access contents of url https://example.org/?token=PRIVATE", "accessDenied"],
    ["Cannot access a chrome:// URL", "blocked"],
    ["The extensions gallery cannot be scripted.", "blocked"],
    ["No tab with id: 42", "noTab"],
  ]) {
    const result = await click({ tabs: [{ id: 42 }], injectError: Error(reason) });
    assert.equal(result.message, message);
    assert.deepEqual(result.sent, []);
    assert(!result.closed);
  }
});

test("Document changes never cause an untargeted retry", async () => {
  for (const frames of [[], [{ frameId: 0 }], [{ frameId: 1, documentId: "child" }]]) {
    const result = await click({ frames });
    assert.equal(result.message, "pageChanged");
    assert.deepEqual(result.sent, []);
  }
  for (const reply of [false, "blocked", Error("Receiving end does not exist")]) {
    const result = await click({ reply });
    assert.equal(result.message, reply === "blocked" ? "blocked" : "pageChanged");
    assert.equal(result.sent.length, 1);
    assert(!result.closed);
  }
});

test("Local import can start without querying, injecting into or messaging a website", async () => {
  const result = await click({ mode: "import", tabs: [] });
  assert.equal(result.queried, false);
  assert.deepEqual(result.injected, []);
  assert.deepEqual(result.sent, []);
  assert.deepEqual(result.opened, [{ url: "chrome-extension://test/preview.html#import" }]);
  assert(result.closed);
});
