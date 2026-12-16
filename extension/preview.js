// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
document.title = msg("preview") + " · GrassDecom";

// Read only the image elements we created. Never insert the page's SVG into
// the preview DOM or offer a link back to an address supplied by the page.
function pageImages({ svg, assets = [], missed = 0 }) {
  if (!assets.length && !missed) return;
  const button = byId("sources");
  const gallery = byId("gallery");
  const list = byId("sourceList");
  const original = assets.filter((entry) => entry.original).length;
  const totals = [
    original && msg("original") + " " + original,
    assets.length > original && msg("snapshot") + " " + (assets.length - original),
    missed && msg("unavailable") + " " + missed,
  ];
  button.textContent = msg("pageImages") + " (" + assets.length + ")";
  button.hidden = false;
  byId("sourceStatus").textContent = totals.filter(Boolean).join(" · ");
  byId("sourceHint").hidden = !original;
  byId("sourceMissing").hidden = !missed;
  const formats = {
    png: "png",
    jpeg: "jpg",
    gif: "gif",
    webp: "webp",
    avif: "avif",
    bmp: "bmp",
    "svg+xml": "svg",
  };
  function populate() {
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    for (const [index, item] of assets.entries()) {
      const element = doc.getElementById(item.id);
      if (element?.localName !== "image") continue;
      const data = element.getAttribute("href") || "";
      const match = /^data:image\/([a-z+]+);base64,/.exec(data);
      if (!match || !Object.hasOwn(formats, match[1])) continue;
      const ext = formats[match[1]];
      const binary = atob(data.slice(match[0].length));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const row = document.createElement("li");
      const thumbnail = document.createElement("img");
      const info = document.createElement("div");
      const title = document.createElement("strong");
      const dimensions = document.createElement("span");
      const download = document.createElement("a");
      const url = URL.createObjectURL(new Blob([bytes], { type: "image/" + match[1] }));
      thumbnail.alt = "";
      thumbnail.loading = "lazy";
      thumbnail.src = download.href = url;
      title.textContent = msg(item.original ? "original" : "snapshot") + " · " + ext.toUpperCase();
      dimensions.textContent = (item.viewBox ? "viewBox " : "") + item.width + " × " + item.height;
      info.append(title, dimensions);
      download.download =
        "GrassDecom-" + String(index + 1).padStart(2, "0") + "-" + item.width + "x" + item.height + "." + ext;
      download.textContent = msg(item.original ? "saveOriginal" : "saveSnapshot");
      download.setAttribute(
        "aria-label",
        download.textContent + " " + (index + 1) + " · " + dimensions.textContent,
      );
      row.append(thumbnail, info, download);
      list.append(row);
    }
  }
  button.addEventListener("click", () => {
    if (assets.length && !list.childElementCount) populate();
    gallery.showModal();
  });
  gallery.addEventListener("close", () => {
    for (const link of list.querySelectorAll("a")) URL.revokeObjectURL(link.href);
    list.replaceChildren();
  });
}

async function openPreview() {
  const standalone = location.hash === "#import";
  const message = byId("message");
  const image = byId("image");
  const board = byId("board");
  const canvas = byId("canvas");
  const files = byId("files");
  const add = byId("add");
  const choose = byId("choose");
  const zoom = byId("zoom");
  const copy = byId("copy");
  const save = byId("save");
  const controls = byId("controls");
  const select = byId("layer");
  const layers = [];
  const page = { w: 0, h: 0 };
  let base = "",
    details = "",
    selected,
    timer,
    busy = false;
  const blob = (svg) => new Blob([svg], { type: "image/svg+xml;charset=utf-8" });

  if (standalone) {
    document.title = msg("importImage") + " · GrassDecom";
    image.alt = msg("emptyAlt");
  } else {
    let data;
    try {
      const id = location.hash.slice(1);
      history.replaceState(null, "", location.pathname);
      data = await chrome.runtime.sendMessage({ type: "take", id });
    } catch {
      // An expired tab can be opened from browser history.
    }
    if (!data?.svg?.endsWith("</svg>")) {
      const reason = ["large", "empty", "failed"].includes(data?.error) ? data.error : "expired";
      message.textContent = msg(reason);
      return;
    }
    base = data.svg;
    details = [
      data.skipped && msg("skipped"),
      data.masked && msg("masked"),
      data.assets?.some((item) => item.original) && msg("sourceHint"),
    ]
      .filter(Boolean)
      .join(" ");
    image.alt = msg("previewAlt");
    image.src = URL.createObjectURL(blob(base));
    try {
      await image.decode();
    } catch {
      URL.revokeObjectURL(image.src);
      message.textContent = msg("failed");
      return;
    }
    pageImages(data);
    page.w = image.naturalWidth;
    page.h = image.naturalHeight;
  }
  message.hidden = true;

  function notice(value = "") {
    clearTimeout(timer);
    copy.textContent = msg("copy");
    byId("note").textContent =
      value || [details, (standalone || layers.length) && msg("embedHint")].filter(Boolean).join(" ");
  }

  function update() {
    const empty = standalone && !layers.length;
    board.hidden = empty;
    byId("empty").hidden = !empty;
    byId("size").textContent = empty ? "" : page.w + " × " + page.h + " · SVG";
    byId("layers").hidden = !layers.length || !!selected;
    controls.hidden = !selected;
    add.hidden = empty;
    for (const button of [save, copy, zoom]) button.disabled = empty || busy;
    add.disabled = choose.disabled = busy;
    controls.inert = board.inert = busy;
    byId("layers").disabled = busy;
  }
  const display = (n) => +n.toFixed(n < 1 ? 5 : 2);

  function position(layer, editing) {
    const style = layer.handle.style;
    style.setProperty("--x", (layer.x / page.w) * 100 + "%");
    style.setProperty("--y", (layer.y / page.h) * 100 + "%");
    style.setProperty("--w", (layer.width / page.w) * 100 + "%");
    style.setProperty("--h", (layer.height / page.h) * 100 + "%");
    if (selected !== layer) return;
    for (const [key, value, max] of [
      ["left", layer.x, page.w - layer.width],
      ["top", layer.y, page.h - layer.height],
      ["width", layer.width, bitmaps.limit(layer, page)],
    ]) {
      const input = byId(key);
      input.max = Math.max(0, display(max));
      if (key === "width") input.min = Math.min(1, +input.max);
      if (input !== editing) input.value = display(value);
    }
    byId("height").textContent = "× " + display(layer.height) + " px";
  }

  function activate(layer) {
    if (selected === layer) return;
    selected?.handle.setAttribute("aria-pressed", "false");
    selected = layer;
    if (layer) {
      layer.handle.setAttribute("aria-pressed", "true");
      select.selectedIndex = layers.indexOf(layer);
      position(layer);
    }
    update();
  }

  function center(layer, width = layer.width) {
    bitmaps.place(layer, page, (page.w - width) / 2, (page.h - (width * layer.h) / layer.w) / 2, width);
    position(layer);
  }

  function remove() {
    const i = layers.indexOf(selected);
    if (i < 0 || busy) return;
    const [layer] = layers.splice(i, 1);
    layer.handle.remove();
    URL.revokeObjectURL(layer.url);
    select.remove(i);
    activate(layers[Math.min(i, layers.length - 1)]);
    if (!layers.length && standalone) {
      URL.revokeObjectURL(image.src);
      image.removeAttribute("src");
      image.classList.remove("actual");
      zoom.textContent = msg("actual");
    }
    (selected?.handle || (standalone ? choose : add)).focus();
    feedback("removed");
  }

  function feedback(key) {
    notice(msg(key));
    timer = setTimeout(() => notice(), 2000);
  }

  function bindMovement(layer) {
    const handle = layer.handle;
    let drag;
    handle.addEventListener("click", () => activate(layer));
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !event.isPrimary || drag) return;
      activate(layer);
      const rect = board.getBoundingClientRect();
      drag = {
        x: event.clientX,
        y: event.clientY,
        left: layer.x,
        top: layer.y,
        scaleX: page.w / rect.width,
        scaleY: page.h / rect.height,
      };
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener("pointermove", (event) => {
      if (!drag || !handle.hasPointerCapture(event.pointerId)) return;
      const x = drag.left + (event.clientX - drag.x) * drag.scaleX;
      const y = drag.top + (event.clientY - drag.y) * drag.scaleY;
      bitmaps.place(layer, page, x, y);
      position(layer);
    });
    handle.addEventListener("lostpointercapture", () => {
      if (drag && (drag.left !== layer.x || drag.top !== layer.y)) feedback("moved");
      drag = null;
    });
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    handle.addEventListener("keydown", (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (!Object.hasOwn(arrows, event.key)) return;
      event.preventDefault();
      activate(layer);
      const [dx, dy] = arrows[event.key];
      const step = event.shiftKey ? 10 : 1;
      bitmaps.place(layer, page, layer.x + dx * step, layer.y + dy * step);
      position(layer);
      feedback("moved");
    });
  }

  let serial = 0;
  function append(layer) {
    const first = standalone && !layers.length;
    if (first) {
      page.w = layer.w;
      page.h = layer.h;
      base =
        '<svg xmlns="http://www.w3.org/2000/svg" width="' +
        page.w +
        '" height="' +
        page.h +
        '" viewBox="0 0 ' +
        page.w +
        " " +
        page.h +
        '"></svg>';
      image.width = page.w;
      image.height = page.h;
      image.src = URL.createObjectURL(blob(base));
    }
    const handle = document.createElement("button");
    layer.handle = handle;
    handle.type = "button";
    handle.className = "layer";
    handle.setAttribute("aria-label", msg("layer") + " " + ++serial);
    handle.setAttribute("aria-describedby", "moveHint");
    handle.setAttribute("aria-pressed", "false");
    select.add(new Option(String(serial)));
    layer.image.alt = "";
    layer.image.draggable = false;
    handle.append(layer.image);
    board.append(handle);
    layers.push(layer);
    center(layer, first ? page.w : Math.min(layer.w, bitmaps.limit(layer, page) * 0.6));
    bindMovement(layer);
  }

  async function importFiles(list) {
    if (busy || !list.length) return;
    busy = true;
    update();
    let error;
    try {
      const batch = await bitmaps.load(list, layers, base.length);
      for (const layer of batch) append(layer);
      activate(layers.at(-1));
    } catch (e) {
      error = ["fileLarge", "invalidImage", "batchLarge"].includes(e.message) ? e.message : "addFailed";
    } finally {
      busy = false;
      update();
    }
    notice(error ? msg(error) : "");
    if (error) (add.hidden ? choose : add).focus();
    else selected.handle.focus();
  }

  for (const trigger of [choose, add]) trigger.addEventListener("click", () => files.click());
  files.addEventListener("change", () => {
    const list = [...files.files];
    files.value = "";
    importFiles(list);
  });
  // A drop on the toolbar must not navigate away from unsaved work.
  document.addEventListener("dragover", (event) => event.preventDefault());
  document.addEventListener("drop", (event) => event.preventDefault());
  canvas.addEventListener("dragover", (event) => {
    event.preventDefault();
    if (event.dataTransfer.types.includes("Files")) canvas.classList.add("dropping");
  });
  canvas.addEventListener("dragleave", (event) => {
    if (!canvas.contains(event.relatedTarget)) canvas.classList.remove("dropping");
  });
  canvas.addEventListener("drop", (event) => {
    event.preventDefault();
    canvas.classList.remove("dropping");
    importFiles([...event.dataTransfer.files]);
  });
  byId("layers").addEventListener("click", () => {
    activate(layers.at(-1));
    select.focus();
  });
  select.addEventListener("change", () => activate(layers[select.selectedIndex]));
  byId("center").addEventListener("click", () => {
    center(selected);
    feedback("moved");
  });
  byId("remove").addEventListener("click", remove);
  function done() {
    activate(undefined);
    byId("layers").focus();
  }
  byId("done").addEventListener("click", done);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !byId("gallery").open && event.target !== select && selected && !busy)
      done();
  });
  for (const key of ["left", "top", "width"]) {
    const input = byId(key);
    input.addEventListener("input", () => {
      const value = input.valueAsNumber;
      if (!selected || !Number.isFinite(value)) return;
      bitmaps.place(
        selected,
        page,
        key === "left" ? value : selected.x,
        key === "top" ? value : selected.y,
        key === "width" ? value : selected.width,
      );
      position(selected, input);
    });
    input.addEventListener("blur", () => {
      if (selected) position(selected);
    });
  }

  zoom.addEventListener("click", () => {
    const actual = image.classList.toggle("actual");
    zoom.textContent = msg(actual ? "fit" : "actual");
  });
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(bitmaps.serialize(base, layers));
      feedback("copied");
      copy.textContent = msg("copied");
    } catch {
      feedback("copyFailed");
    }
  });
  save.addEventListener("click", () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob(bitmaps.serialize(base, layers)));
    link.download = "GrassDecom-" + page.w + "x" + page.h + ".svg";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  });
  notice();
  update();
}
openPreview();
