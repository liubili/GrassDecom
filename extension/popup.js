// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
async function start(mode) {
  const buttons = document.querySelectorAll("button");
  buttons.forEach((b) => (b.disabled = true));
  const status = byId("status");
  status.textContent = msg("starting");
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (
      !tab?.id ||
      !/^https?:/i.test(tab.url || "") ||
      /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)\b/i.test(tab.url)
    ) {
      status.textContent = msg("blocked");
      return;
    }
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["svg.js", "picker.js"],
    });
    // Never export a new page that happened to load after the toolbar click.
    const ready = await chrome.tabs.sendMessage(tab.id, { mode }, { documentId: frame.documentId });
    if (!ready) throw Error();
    window.close();
  } catch {
    status.textContent = msg("noTab");
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}
byId("pick").addEventListener("click", () => start("pick"));
byId("view").addEventListener("click", () => start("view"));
