// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
function restricted(url) {
  if (!url) return false; // The browser can omit tab.url. Let it check activeTab on injection.
  if (!/^https?:\/\//i.test(url)) return true;
  const { hostname, pathname } = new URL(url);
  return (
    hostname === "chromewebstore.google.com" ||
    (hostname === "chrome.google.com" && /^\/webstore(?:\/|$)/i.test(pathname))
  );
}

async function start(mode) {
  const buttons = document.querySelectorAll("button");
  buttons.forEach((b) => (b.disabled = true));
  const status = byId("status");
  status.textContent = msg("starting");
  let failure = "noTab";
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const [tab] = tabs;
    if (tabs.length !== 1 || !Number.isInteger(tab?.id) || tab.id < 0) {
      status.textContent = msg("noTab");
      return;
    }
    if (restricted(tab.url)) {
      status.textContent = msg("blocked");
      return;
    }

    failure = "accessDenied";
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["paint.js", "page-images.js", "svg.js", "picker.js"],
    });
    // Never fall back to another tab or an unscoped message after a navigation.
    failure = "pageChanged";
    if (frame?.frameId !== 0 || !frame.documentId) {
      status.textContent = msg(failure);
      return;
    }
    const ready = await chrome.tabs.sendMessage(tab.id, { mode }, { documentId: frame.documentId });
    if (ready === true) window.close();
    else status.textContent = msg(ready === "blocked" ? "blocked" : failure);
  } catch (error) {
    // Do not display the browser's raw error: it can contain a private URL.
    const reason = error?.message || "";
    if (/^No tab with id/i.test(reason)) failure = "noTab";
    else if (/^(The extensions gallery|Cannot access (?:a |an )?(?:chrome|edge):)/i.test(reason))
      failure = "blocked";
    status.textContent = msg(failure);
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}
byId("pick").addEventListener("click", () => start("pick"));
byId("view").addEventListener("click", () => start("view"));
byId("import").addEventListener("click", async () => {
  try {
    await chrome.tabs.create({ url: chrome.runtime.getURL("preview.html#import") });
    window.close();
  } catch {
    byId("status").textContent = msg("failed");
  }
});
