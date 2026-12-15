// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
// A short handoff to one extension tab. No history or disk storage.
const pending = new Map();
const preview = chrome.runtime.getURL("preview.html");

chrome.runtime.onMessage.addListener((request, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0) return;
  if (request?.type === "take" && sender.url?.split("#")[0] === preview) {
    const item = pending.get(request.id);
    if (!item || item.expires < Date.now()) return;
    pending.delete(request.id);
    reply(item.result);
    return;
  }
  if (request?.type !== "preview" || !/^https?:/.test(sender.url || "")) return;
  const result = request.result;
  if (!result || (typeof result.svg !== "string" && !result.error) || result.svg?.length > 12_000_000) return;
  const id = crypto.randomUUID();
  const now = Date.now();
  for (const [key, entry] of pending) if (entry.expires <= now) pending.delete(key);
  if (pending.size >= 4) pending.delete(pending.keys().next().value);
  pending.set(id, { result, expires: now + 25000 });
  setTimeout(() => pending.delete(id), 25000);
  chrome.tabs.create({ url: preview + "#" + id, windowId: sender.tab.windowId }).then(
    () => reply(true),
    () => {
      pending.delete(id);
      reply(false);
    },
  );
  return true;
});
