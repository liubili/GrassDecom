// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
// Local files never enter a content script or a service-worker message.
const bitmaps = (() => {
  const maxBytes = 6 * 1024 * 1024;
  const maxLayers = 12;
  const maxOutput = 12_000_000;

  function mime(bytes) {
    const ascii = (start, end) => String.fromCharCode(...bytes.slice(start, end));
    if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
    if (ascii(0, 3) === "\xff\xd8\xff") return "image/jpeg";
    if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
    if (["GIF87a", "GIF89a"].includes(ascii(0, 6))) return "image/gif";
    throw Error("invalidImage");
  }

  function encode(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(Error("addFailed"));
      reader.readAsDataURL(blob);
    });
  }

  async function read(file) {
    const type = mime(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
    const original = file.slice(0, file.size, type);
    const image = new Image();
    const url = URL.createObjectURL(original);
    try {
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(Error("invalidImage"));
        image.src = url;
      });
      const w = image.naturalWidth,
        h = image.naturalHeight;
      if (!w || !h) throw Error("invalidImage");
      if (w > 16384 || h > 16384 || w * h > 32_000_000) throw Error("fileLarge");
      await image.decode().catch(() => {
        throw Error("invalidImage");
      });
      // Keep the exact bytes, including transparency, animation and metadata.
      return { w, h, image, url, href: await encode(original) };
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
  }

  async function load(files, layers, baseLength) {
    if (files.length + layers.length > maxLayers) throw Error("batchLarge");
    let length = baseLength + layers.reduce((sum, layer) => sum + layer.href.length, 0);
    for (const file of files) {
      if (file.size > maxBytes) throw Error("fileLarge");
      length += 4 * Math.ceil(file.size / 3) + 32;
    }
    // Allow for the layer coordinates and XML tags before reading a batch.
    if (length + 256 * (layers.length + files.length + 1) > maxOutput) throw Error("batchLarge");
    let pixels = layers.reduce((total, { w, h }) => total + w * h, 0);
    const loaded = [];
    try {
      for (const file of files) {
        const layer = await read(file);
        loaded.push(layer);
        pixels += layer.w * layer.h;
        if (pixels > 64_000_000) throw Error("batchLarge");
      }
      return loaded;
    } catch (err) {
      for (const layer of loaded) URL.revokeObjectURL(layer.url);
      throw err;
    }
  }

  function limit(layer, page) {
    return Math.min(page.w, (page.h * layer.w) / layer.h);
  }

  function place(layer, page, x, y, width = layer.width) {
    const fit = limit(layer, page);
    layer.width = Math.min(fit, Math.max(1, width));
    layer.height = (layer.width * layer.h) / layer.w;
    layer.x = Math.max(0, Math.min(page.w - layer.width, x));
    layer.y = Math.max(0, Math.min(page.h - layer.height, y));
  }

  function serialize(base, layers) {
    if (!layers.length) return base;
    // Append only our own SVG image nodes. Do not parse page markup into the preview.
    const ns = "http://www.w3.org/2000/svg";
    const doc = document.implementation.createDocument(ns, "g");
    for (const layer of layers) {
      const image = doc.createElementNS(ns, "image");
      for (const k of ["x", "y", "width", "height"]) image.setAttribute(k, +layer[k].toFixed(5));
      image.setAttribute("href", layer.href);
      doc.documentElement.append(image);
    }
    const overlay = new XMLSerializer().serializeToString(doc.documentElement);
    return base.slice(0, -6) + overlay + "</svg>";
  }

  return { load, limit, place, serialize };
})();
