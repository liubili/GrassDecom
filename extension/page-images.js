// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
// The page supplies image URLs, never instructions to an extension worker.
// Resolve cached bytes in the page's isolated world and keep URLs out of the SVG.
(() => {
  const maxFile = 6 * 1024 * 1024;
  const maxBytes = 9_000_000; // Encoded data, shared with canvas fallbacks.
  const svgNS = "http://www.w3.org/2000/svg";
  const tags = new Set(
    "svg g defs title desc path circle rect ellipse line polygon polyline text tspan linearGradient radialGradient stop clipPath".split(
      " ",
    ),
  );
  const attributes = new Set(
    (
      "id viewBox preserveAspectRatio width height d points x y x1 y1 x2 y2 cx cy r rx ry fx fy " +
      "fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin " +
      "stroke-dasharray stroke-dashoffset stroke-miterlimit transform opacity color clip-rule clip-path " +
      "gradientUnits gradientTransform spreadMethod offset stop-opacity stop-color font-size font-family " +
      "font-weight font-style letter-spacing text-anchor dominant-baseline dx dy version"
    ).split(" "),
  );

  // A file saved from the gallery can be opened as a standalone document.
  // Only preserve original SVG bytes for a conservative static subset.
  async function staticSvg(blob) {
    if (blob.size > 524288) return false;
    const xml = new TextDecoder("utf-8", { fatal: true }).decode(await blob.arrayBuffer());
    if (/<[!?]|[\u0000\\]/.test(xml)) return false;
    const doc = new DOMParser().parseFromString(xml, "image/svg+xml");
    if (doc.documentElement.localName !== "svg" || doc.querySelector("parsererror")) return false;
    let count = 0;
    for (const el of doc.querySelectorAll("*")) {
      if (++count > 2048 || el.namespaceURI !== svgNS || el.prefix || !tags.has(el.localName)) return false;
      for (const attr of el.attributes) {
        if (attr.name === "xmlns" && attr.value === svgNS) continue;
        if (!attributes.has(attr.name) || /[\\<>{};@]|\/\*/.test(attr.value)) return false;
        if (/url\s*\(|:/i.test(attr.value) && !/^url\(#[\w.-]+\)$/.test(attr.value)) return false;
      }
    }
    // A viewBox-only file has no pixel dimensions. The browser's provisional
    // 300 x 150 layout box is not the size of the source artwork.
    const root = doc.documentElement;
    const dimensions = root
      .getAttribute("viewBox")
      ?.trim()
      .split(/[\s,]+/)
      .map(Number);
    const autoSize = !root.hasAttribute("width") && !root.hasAttribute("height");
    const viewBox =
      autoSize &&
      dimensions?.length === 4 &&
      dimensions.slice(2).every((n) => Number.isSafeInteger(n) && n > 0)
        ? dimensions.slice(2)
        : null;
    return { viewBox };
  }

  async function rasterType(blob) {
    const bytes = new Uint8Array(await blob.slice(0, 32).arrayBuffer());
    const sign = String.fromCharCode(...bytes);
    if (sign.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
    if (sign.startsWith("\xff\xd8\xff")) return "image/jpeg";
    if (/^GIF8[79]a/.test(sign)) return "image/gif";
    if (sign.startsWith("RIFF") && sign.slice(8, 12) === "WEBP") return "image/webp";
    if (/^ftypavi[fs]/.test(sign.slice(4))) return "image/avif";
    if (sign.startsWith("BM")) return "image/bmp";
  }

  function encode(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  async function read(url, signal) {
    if (signal.aborted || !url || url.length > maxBytes) return;
    const target = new URL(url);
    if (target.username || target.password) return;
    if (target.protocol !== "data:") {
      if (target.origin !== location.origin || !/^(https?|blob):$/.test(target.protocol)) return;
      // A site worker could turn a cache lookup into a network request.
      if (target.protocol !== "blob:" && navigator.serviceWorker?.controller) return;
    } else if (!/^data:image\//i.test(url)) return;
    if (target.hash) return;
    const res = await fetch(target, {
      mode: "same-origin",
      cache: "only-if-cached",
      credentials: "same-origin",
      referrerPolicy: "no-referrer",
      redirect: "error",
      signal,
    });
    if (!res.ok || !res.body || res.status === 206 || Number(res.headers.get("content-length")) > maxFile)
      return;
    const type = res.headers.get("content-type")?.split(";")[0].trim().toLowerCase() || "";
    const reader = res.body.getReader();
    const parts = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((size += value.length) > maxFile) {
        await reader.cancel();
        return;
      }
      parts.push(value);
    }
    const raw = new Blob(parts, { type });
    const svg = type === "image/svg+xml" && (await staticSvg(raw));
    const mime = svg ? type : await rasterType(raw);
    if (!mime) return;
    const blob = raw.slice(0, size, mime);
    const image = new Image();
    signal.throwIfAborted();
    const src = URL.createObjectURL(blob);
    // Read dimensions before asking the browser to decode a full bitmap.
    let stop;
    try {
      await new Promise((resolve, reject) => {
        stop = () => {
          image.removeAttribute("src");
          reject(signal.reason);
        };
        signal.addEventListener("abort", stop, { once: true });
        image.onload = resolve;
        image.onerror = reject;
        image.src = src;
      });
      const width = image.naturalWidth,
        height = image.naturalHeight;
      if (!width || !height || width > 16384 || height > 16384 || width * height > 32_000_000) return;
      await image.decode();
      signal.throwIfAborted();
      return { href: await encode(blob), width, height, original: true, viewBox: svg?.viewBox };
    } finally {
      signal.removeEventListener("abort", stop);
      URL.revokeObjectURL(src);
    }
  }

  function valueOf(token, space) {
    if (/^-?[\d.]+px$/.test(token)) return parseFloat(token);
    if (/^-?[\d.]+%$/.test(token)) return (space * parseFloat(token)) / 100;
    const m = /^calc\((-?[\d.]+)% ([+-]) ([\d.]+)px\)$/.exec(token);
    if (m) return (space * +m[1]) / 100 + (m[2] === "-" ? -1 : 1) * +m[3];
  }

  function intersects(a, b) {
    return a.x < b.x + b.width && a.y < b.y + b.height && b.x < a.x + a.width && b.y < a.y + a.height;
  }

  function rect(area, w, h, position) {
    const [x, y] = position.match(/calc\([^()]*\)|\S+/g) || [];
    const left = valueOf(x, area.width - w),
      top = valueOf(y, area.height - h);
    if (!(w > 0 && h > 0) || !Number.isFinite(left + top)) return;
    return { x: area.x + left, y: area.y + top, width: w, height: h };
  }

  function fit(area, iw, ih, size, position) {
    let width, height;
    if (["fill", "none", "cover", "contain", "scale-down"].includes(size)) {
      const sx = area.width / iw,
        sy = area.height / ih;
      const ratio =
        size === "cover"
          ? Math.max(sx, sy)
          : size === "none"
            ? 1
            : Math.min(sx, sy, size === "scale-down" ? 1 : Infinity);
      width = size === "fill" ? area.width : iw * ratio;
      height = size === "fill" ? area.height : ih * ratio;
    } else {
      const [w, h = "auto"] = size.match(/calc\([^()]*\)|\S+/g) || [];
      width = w === "auto" ? null : valueOf(w, area.width);
      height = h === "auto" ? null : valueOf(h, area.height);
      if (width === undefined || height === undefined) return;
      width ??= height === null ? iw : (height * iw) / ih;
      height ??= (width * ih) / iw;
    }
    return rect(area, width, height, position);
  }

  // For a readable but uncached image, keep the painted crop as a PNG and
  // label it as a snapshot. An unreadable cross-origin image is never retried.
  function snapshot(img, src, area, placement, remaining) {
    if (img.currentSrc !== src || !img.complete || !img.naturalWidth || !placement || remaining < 64) return;
    if (!img.crossOrigin && !src.startsWith("data:") && new URL(src).origin !== location.origin) return;
    const { width: w, height: h } = area;
    const { width, height, x, y } = placement;
    const canvas = document.createElement("canvas");
    const c = canvas.getContext("2d");
    const iw = img.naturalWidth,
      ih = img.naturalHeight;
    const detail = iw * ih <= 1400000 ? Math.min(iw / width, ih / height) : 1;
    const screen = Math.min(Math.max(1, devicePixelRatio), 2, 3000 / w, 3000 / h);
    const ratio = Math.min(Math.max(screen, detail), 3000 / w, 3000 / h);
    function draw(scale) {
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      c.imageSmoothingQuality = "high";
      c.scale(canvas.width / w, canvas.height / h);
      c.drawImage(img, x - area.x, y - area.y, width, height);
      return canvas.toDataURL("image/png");
    }
    let href = draw(ratio);
    if (ratio > screen && href.length > Math.min(350000, remaining)) href = draw(screen);
    if (href.length > remaining || !href.startsWith("data:image/png;base64,")) return;
    return { href, width: canvas.width, height: canvas.height, original: false };
  }

  function create({ add, clip, defs, nextId, num, state }) {
    const tasks = [],
      known = new Map();
    const assets = (state.assets = []);
    state.missed = 0;
    let bytes = 0;
    function missed() {
      state.missed++;
      state.skipped = true;
    }

    function queue(parent, url, layout, fallback) {
      if (!url || tasks.length >= 160 || url.length > maxBytes) return missed();
      // Reserve the original paint order before asynchronous reads start.
      tasks.push({ group: add(parent, "g"), url, layout, fallback });
    }

    function place(group, image, box) {
      const { x, y, width, height } = box;
      if (!(num(width) > 0 && num(height) > 0)) return;
      const { href, original } = image;
      const existing = known.get(href);
      if (existing) {
        const { id, rect, entry } = existing;
        if (original) entry.original = true;
        const sx = +(width / rect.width).toFixed(8),
          sy = +(height / rect.height).toFixed(8);
        add(group, "use", {
          href: "#" + id,
          transform:
            "translate(" +
            num(x) +
            " " +
            num(y) +
            ") scale(" +
            sx +
            " " +
            sy +
            ") translate(" +
            -rect.x +
            " " +
            -rect.y +
            ")",
        });
        return true;
      }
      if (bytes + href.length > maxBytes) return;
      const id = nextId();
      const rect = { x: num(x), y: num(y), width: num(width), height: num(height) };
      add(group, "image", { id, ...rect, preserveAspectRatio: "none", href });
      bytes += href.length;
      const size = image.viewBox || [image.width, image.height];
      const entry = { id, width: size[0], height: size[1], original, viewBox: !!image.viewBox };
      known.set(href, { id, rect, entry });
      assets.push(entry);
      return true;
    }

    function picture(img, group, area, style) {
      const { currentSrc: src, naturalWidth: w, naturalHeight: h } = img;
      if (!img.complete || !src || !w || !h) return missed();
      if (!(area.width > 0 && area.height > 0)) return;
      const box = fit(area, w, h, style.objectFit, style.objectPosition);
      if (!box) return missed();
      if (!intersects(area, box)) return;
      queue(
        group,
        src,
        (frame, image) => place(frame, image, image.original ? box : area),
        () => snapshot(img, src, area, box, maxBytes - bytes),
      );
    }

    // Reuse the image directly for short rows and small grids. A pattern
    // bounds document size for fine textures and long repeating strips.
    function tile(frame, image, box, bounds, repeat) {
      if (repeat === "no-repeat") return !intersects(bounds, box) || place(frame, image, box);
      const { width, height } = box;
      if (width < 0.5 || height < 0.5) return;
      const first = (start, edge, size) => start + Math.floor((edge - start) / size) * size;
      const x = repeat === "repeat-y" ? box.x : first(box.x, bounds.x, width);
      const y = repeat === "repeat-x" ? box.y : first(box.y, bounds.y, height);
      if (!intersects(bounds, { x, y, width, height })) return true;
      const cols = repeat === "repeat-y" ? 1 : Math.ceil((bounds.x + bounds.width - x) / width);
      const rows = repeat === "repeat-x" ? 1 : Math.ceil((bounds.y + bounds.height - y) / height);
      if (cols * rows <= 12) {
        for (let j = 0; j < rows; j++) {
          for (let i = 0; i < cols; i++) {
            if (!place(frame, image, { x: x + i * width, y: y + j * height, width, height })) return;
          }
        }
        return true;
      }
      const id = nextId();
      const pattern = add(defs, "pattern", {
        id,
        patternUnits: "userSpaceOnUse",
        x: num(x),
        y: num(y),
        width: num(width),
        height: num(height),
      });
      if (!place(pattern, image, { x: 0, y: 0, width, height })) {
        pattern.remove();
        return;
      }
      const rect = { ...bounds };
      if (repeat === "repeat-x") Object.assign(rect, { y: num(y), height: num(height) });
      if (repeat === "repeat-y") Object.assign(rect, { x: num(x), width: num(width) });
      add(frame, "rect", { ...rect, fill: "url(#" + id + ")" });
      return true;
    }

    function background(parent, layer, area, bounds, style, index) {
      const url = /^url\("((?:[^"\\]|\\.)*)"\)$/.exec(layer)?.[1]?.replace(/\\(["\\])/g, "$1");
      if (!url || !area.width || !area.height) return missed();
      const property = (name) => {
        const list = style[name].split(", ");
        return list[index % list.length];
      };
      const size = property("backgroundSize"),
        position = property("backgroundPosition");
      const repeat = property("backgroundRepeat"),
        radius = style.borderTopLeftRadius;
      if (
        !["no-repeat", "repeat", "repeat-x", "repeat-y"].includes(repeat) ||
        property("backgroundAttachment") !== "scroll"
      )
        return missed();
      queue(parent, url, (frame, image) => {
        const scaleToBox = image.viewBox && /^auto(?: auto)?$/.test(size);
        const box = fit(area, image.width, image.height, scaleToBox ? "contain" : size, position);
        if (!box) return;
        clip(frame, bounds, { borderTopLeftRadius: radius });
        return tile(frame, image, box, bounds, repeat);
      });
    }

    function svgImage(node, parent, common) {
      const href = node.href.baseVal;
      if (!href || href.startsWith("#")) return missed();
      let url;
      try {
        url = new URL(href, node.baseURI).href;
      } catch {
        return missed();
      }
      const box = {};
      for (const k of ["x", "y", "width", "height"]) box[k] = node[k].baseVal.value;
      const ratio = (node.getAttribute("preserveAspectRatio") || "xMidYMid meet").trim();
      const match = /^x(Min|Mid|Max)Y(Min|Mid|Max)(?: (meet|slice))?$/.exec(ratio);
      if (!match && ratio !== "none") return missed();
      const at = { Min: "0%", Mid: "50%", Max: "100%" };
      queue(add(parent, "g", common), url, (frame, image) => {
        const area = { ...box, width: box.width || image.width, height: box.height || image.height };
        const placed = match
          ? fit(
              area,
              image.width,
              image.height,
              match[3] === "slice" ? "cover" : "contain",
              at[match[1]] + " " + at[match[2]],
            )
          : area;
        if (!placed) return;
        if (match?.[3] === "slice") clip(frame, area, { borderTopLeftRadius: "0px" });
        return place(frame, image, placed);
      });
    }

    async function finish(cancel) {
      if (!tasks.length) return;
      const cache = new Map();
      const timeout = AbortSignal.timeout(3000);
      const signal = cancel && AbortSignal.any ? AbortSignal.any([cancel, timeout]) : timeout;
      // Small batches bound peak memory. Commit in DOM order even when the
      // same resource finishes decoding sooner in a later layer.
      for (let i = 0; i < tasks.length; i += 4) {
        cancel?.throwIfAborted();
        const batch = tasks.slice(i, i + 4);
        const reads = batch.map(({ url }) => {
          if (!cache.has(url))
            cache.set(
              url,
              read(url, signal).catch(() => null),
            );
          return cache.get(url);
        });
        const results = await Promise.all(reads);
        cancel?.throwIfAborted();
        for (const [j, task] of batch.entries()) {
          const { group, url, layout, fallback } = task;
          let image = results[j];
          if (image && bytes + image.href.length > maxBytes && !known.has(image.href)) {
            cache.set(url, null);
            image = null;
          }
          if (!image && fallback) {
            try {
              image = fallback();
            } catch {
              // Canvas did not have access to the source pixels.
            }
          }
          if (!image || !layout(group, image)) {
            group.remove();
            missed();
          }
          // Do not retain large data URLs for backgrounds outside the clip.
          if (image?.original && !known.has(image.href)) cache.delete(url);
        }
      }
    }
    return { picture, background, svgImage, finish };
  }

  globalThis.grassDecomImages = { create };
})();
