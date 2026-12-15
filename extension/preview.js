// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
document.title = msg("preview") + " · GrassDecom";

async function openPreview() {
  let data;
  try {
    const id = location.hash.slice(1);
    history.replaceState(null, "", location.pathname);
    data = await chrome.runtime.sendMessage({ type: "take", id });
  } catch {
    /* An expired tab can be opened from browser history. */
  }
  const message = byId("message");
  if (!data?.svg) {
    const reason = ["large", "empty", "failed"].includes(data?.error) ? data.error : "expired";
    message.textContent = msg(reason);
    return;
  }
  const image = byId("image");
  const blob = new Blob([data.svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  image.alt = msg("previewAlt");
  image.src = url;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    message.textContent = msg("failed");
    return;
  }
  message.hidden = true;
  image.hidden = false;
  byId("size").textContent = image.naturalWidth + " × " + image.naturalHeight + " · SVG";
  const note = byId("note");
  const details = [data.skipped && msg("skipped"), data.masked && msg("masked")].filter(Boolean).join(" ");
  note.textContent = details;
  document.querySelectorAll("button").forEach((b) => (b.disabled = false));
  const zoom = byId("zoom");
  zoom.onclick = () => {
    const actual = image.classList.toggle("actual");
    zoom.textContent = msg(actual ? "fit" : "actual");
  };
  let timer;
  const copy = byId("copy");
  copy.onclick = async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(data.svg);
      note.textContent = msg("copied");
      copy.textContent = msg("copied");
    } catch {
      note.textContent = msg("copyFailed");
    }
    timer = setTimeout(() => {
      copy.textContent = msg("copy");
      note.textContent = details;
    }, 2500);
  };
  byId("save").onclick = () => {
    const link = document.createElement("a");
    link.href = url;
    link.download = "GrassDecom-" + image.naturalWidth + "x" + image.naturalHeight + ".svg";
    link.click();
  };
}
openPreview();
