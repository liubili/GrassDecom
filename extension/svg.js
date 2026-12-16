// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
// The exporter only reads the live DOM. All output nodes are constructed in
// an inert XML document. No HTML, scripts, external URLs or styles are copied.
(() => {
  const ns = "http://www.w3.org/2000/svg";
  const num = (value) => (Number.isFinite(value) ? Math.round(value * 100) / 100 : 0);
  const px = (value) => parseFloat(value) || 0;
  const clean = (text) =>
    text.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "");
  const color = (value, fallback = "none") => {
    if (!value || value === "transparent" || value === "none" || /^rgba\(.+,\s*0\)$/.test(value))
      return fallback;
    return /^(?:#[\da-f]{3,8}|(?:rgba?|hsla?|hwb|color|lab|lch|oklab|oklch)\([a-z0-9.,% +\/-]+\))$/i.test(
      value,
    )
      ? value
      : fallback;
  };
  const cssLength = (v, base) => (v?.endsWith("%") ? (base * px(v)) / 100 : px(v));
  const invisible = new Set([
    "style",
    "script",
    "noscript",
    "link",
    "meta",
    "template",
    "title",
    "base",
    "head",
    "source",
    "track",
  ]);
  const sensitive = new Set(["input", "select", "textarea", "option", "datalist"]);
  const media = new Set(["iframe", "object", "embed", "video", "audio", "canvas"]);
  const shapes = {
    path: "d",
    rect: "x y width height rx ry",
    circle: "cx cy r",
    ellipse: "cx cy rx ry",
    line: "x1 y1 x2 y2",
    polyline: "points",
    polygon: "points",
    g: "",
    symbol: "",
    svg: "",
    use: "x y width height",
  };
  const { create, expand, split, shadows } = globalThis.grassDecomPaint;

  function exportSvg(selected) {
    const selection = selected?.getBoundingClientRect();
    if (selection && !(selection.width > 0 && selection.height > 0)) throw Error("empty");
    const bounds = selected
      ? expand(selection, getComputedStyle(selected))
      : new DOMRect(0, 0, innerWidth, innerHeight);
    if (Math.max(bounds.width, bounds.height) > 16384 || bounds.width * bounds.height > 32000000)
      throw Error("large");
    const doc = document.implementation.createDocument(ns, "svg");
    const root = doc.documentElement;
    const state = { skipped: false, masked: false };
    let count = 0,
      walked = 0,
      chars = 0,
      imageBytes = 0,
      names = 0,
      geometry = 0;
    const nextId = () => "gd" + ++names;
    const overlaps = (r) =>
      r.right > bounds.left &&
      r.bottom > bounds.top &&
      r.left < bounds.right &&
      r.top < bounds.bottom &&
      r.width > 0 &&
      r.height > 0;
    const box = (r) => ({
      x: num(r.left - bounds.left),
      y: num(r.top - bounds.top),
      width: num(r.width),
      height: num(r.height),
    });
    function attrs(node, props) {
      for (const [k, v] of Object.entries(props)) {
        if (v != null && v !== "") node.setAttribute(k, clean(String(v)));
      }
      return node;
    }
    function add(to, tag, props = {}) {
      if (++count > 10000) throw Error("large");
      const el = attrs(doc.createElementNS(ns, tag), props);
      to.appendChild(el);
      return el;
    }
    attrs(root, {
      width: Math.ceil(bounds.width),
      height: Math.ceil(bounds.height),
      viewBox: "0 0 " + Math.ceil(bounds.width) + " " + Math.ceil(bounds.height),
    });
    const defs = add(root, "defs");
    const page = add(root, "g");
    const ctx = document.createElement("canvas").getContext("2d");
    function radius(r, style) {
      const value = style.borderTopLeftRadius.split(" ");
      const rx = Math.max(0, Math.min(r.width / 2, cssLength(value[0], r.width)));
      const ry = Math.max(0, Math.min(r.height / 2, cssLength(value[1] || value[0], r.height)));
      return rx > 0 && ry > 0 ? { rx: num(rx), ry: num(ry) } : {};
    }
    function clip(group, r, style) {
      const id = nextId();
      add(add(defs, "clipPath", { id }), "rect", { ...r, ...radius(r, style) });
      group.setAttribute("clip-path", "url(#" + id + ")");
    }
    const { gradient, boxShadows, textShadow, dropShadow } = create({ add, defs, nextId, num, color, state });
    // Snap painted box edges to device pixels while retaining fractional text metrics.
    function snap(r) {
      const scale = devicePixelRatio || 1;
      const edge = (n) => Math.round(n * scale) / scale;
      const x = edge(r.x),
        y = edge(r.y);
      return {
        x,
        y,
        width: edge(r.x + r.width) - x || r.width,
        height: edge(r.y + r.height) - y || r.height,
      };
    }
    function insetBox(r, s, padding = false) {
      const offset = (k) => px(s["border" + k + "Width"]) + (padding ? px(s["padding" + k]) : 0);
      const l = offset("Left"),
        t = offset("Top");
      return {
        x: num(r.x + l),
        y: num(r.y + t),
        width: num(Math.max(0, r.width - l - offset("Right"))),
        height: num(Math.max(0, r.height - t - offset("Bottom"))),
      };
    }
    function paint(group, r, s) {
      const corner = radius(r, s);
      const list = shadows(s.boxShadow).reverse();
      if (list.length) boxShadows(group, r, corner, list, false);
      const bg = color(s.backgroundColor);
      if (bg !== "none") add(group, "rect", { ...r, ...corner, fill: bg });
      if (s.backgroundImage !== "none") {
        const layers = split(s.backgroundImage);
        const origins = split(s.backgroundOrigin);
        const clips = split(s.backgroundClip);
        const backgroundBox = (k) => (k === "border-box" ? r : insetBox(r, s, k === "content-box"));
        if (!layers.length || layers.length > 16) state.skipped = true;
        for (let i = Math.min(layers.length, 16) - 1; i >= 0; i--) {
          if (layers[i] === "none") continue;
          const area = backgroundBox(origins[i % origins.length]);
          const shape = backgroundBox(clips[i % clips.length]);
          const fill = gradient(layers[i], area);
          if (fill) add(group, "rect", { ...shape, ...corner, fill });
          else state.skipped = true;
        }
      }
      if (list.some((v) => v?.inset)) {
        const inner = insetBox(r, s);
        const innerCorner = corner.rx
          ? {
              rx: Math.max(0, corner.rx - px(s.borderLeftWidth)),
              ry: Math.max(0, corner.ry - px(s.borderTopWidth)),
            }
          : {};
        boxShadows(group, inner, innerCorner, list, true);
      }
      const sides = ["Top", "Right", "Bottom", "Left"].map((k) => ({
        width: px(s["border" + k + "Width"]),
        style: s["border" + k + "Style"],
        color: color(s["border" + k + "Color"]),
      }));
      const b = sides[0];
      if (sides.every((v) => v.width === b.width && v.color === b.color && v.style === b.style)) {
        if (!b.width || b.color === "none") return;
        const half = b.width / 2;
        add(group, "rect", {
          x: num(r.x + half),
          y: num(r.y + half),
          width: num(Math.max(0, r.width - b.width)),
          height: num(Math.max(0, r.height - b.width)),
          rx: num(Math.max(0, (corner.rx || 0) - half)),
          ry: num(Math.max(0, (corner.ry || 0) - half)),
          fill: "none",
          stroke: b.color,
          "stroke-width": b.width,
          "stroke-dasharray":
            b.style === "dashed"
              ? 3 * b.width + " " + 2 * b.width
              : b.style === "dotted"
                ? b.width
                : undefined,
        });
        return;
      }
      const { x, y, width: w, height: h } = r;
      for (let i = 0; i < 4; i++) {
        const { width: t, color: fill } = sides[i];
        if (!t || fill === "none") continue;
        const [left, top, width, height] = [
          [x, y, w, t],
          [x + w - t, y, t, h],
          [x, y + h - t, w, t],
          [x, y, t, h],
        ][i];
        add(group, "rect", { x: num(left), y: num(top), width, height, fill });
      }
    }

    function text(node, group, s) {
      const raw = node.data;
      if (!raw.trim() || color(s.color) === "none") return;
      chars += raw.length;
      if (chars > 80000) throw Error("large");
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = Array.from(range.getClientRects());
      if (!rects.some(overlaps)) return;
      const pre = /^(pre|pre-wrap|break-spaces)$/.test(s.whiteSpace);
      const fontSize = px(s.fontSize);
      ctx.font = [s.fontStyle, s.fontWeight, s.fontSize, s.fontFamily].join(" ");
      const m = ctx.measureText("Hg");
      const baseline =
        ((m.fontBoundingBoxAscent ?? fontSize * 0.8) - (m.fontBoundingBoxDescent ?? fontSize * 0.2)) / 2;
      function run(value, rect, offset) {
        if (!rect || !overlaps(rect)) return;
        if (!pre) {
          const left = value.match(/^[\t\n\r ]*/)[0].length;
          const end = value.trimEnd().length;
          if (left >= end) return;
          if (left > 0 || end < value.length) {
            range.setStart(node, offset + left);
            range.setEnd(node, offset + end);
            rect = range.getBoundingClientRect();
          }
          value = value.slice(left, end).replace(/[\t\n\r ]+/g, " ");
        }
        if (!value.trim()) return;
        if (s.textTransform === "uppercase") value = value.toUpperCase();
        if (s.textTransform === "lowercase") value = value.toLowerCase();
        const r = box(rect);
        const t = add(group, "text", {
          x: r.x,
          y: num(r.y + r.height / 2 + baseline),
          fill: color(s.color),
          "font-family": s.fontFamily,
          "font-size": fontSize,
          "font-weight": s.fontWeight,
          "font-style": s.fontStyle === "normal" ? undefined : s.fontStyle,
          "text-decoration": s.textDecorationLine === "none" ? undefined : s.textDecorationLine,
          "letter-spacing": s.letterSpacing === "normal" ? undefined : s.letterSpacing,
          "white-space": "pre",
          textLength: r.width,
          lengthAdjust: "spacingAndGlyphs",
        });
        if (pre) t.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
        t.textContent = clean(value);
        textShadow(t, r, s);
      }
      if (rects.length === 1) {
        run(raw, rects[0], 0);
        return;
      }
      // Use the browser's own line breaks. A grapheme may span several UTF-16 code units.
      let line, first, last;
      function flush() {
        if (!line) return;
        range.setStart(node, first);
        range.setEnd(node, last);
        run(raw.slice(first, last), range.getBoundingClientRect(), first);
        line = undefined;
      }
      for (const { segment, index } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(
        raw,
      )) {
        range.setStart(node, index);
        range.setEnd(node, index + segment.length);
        const rect = range.getBoundingClientRect();
        if (!rect.width) continue;
        if (line && Math.abs(line.top - rect.top) > Math.max(1, fontSize * 0.3)) flush();
        if (!line) {
          line = rect;
          first = index;
        }
        last = index + segment.length;
      }
      flush();
    }
    function picture(img, group, r, s) {
      if (!img.complete || !img.naturalWidth || !img.naturalHeight) {
        state.skipped = true;
        return;
      }
      const inset = (k) => px(s["padding" + k]) + px(s["border" + k + "Width"]);
      const l = inset("Left"),
        t = inset("Top"),
        w = r.width - l - inset("Right"),
        h = r.height - t - inset("Bottom");
      if (w <= 0 || h <= 0) return;
      const iw = img.naturalWidth,
        ih = img.naturalHeight;
      const scale =
        s.objectFit === "cover"
          ? Math.max(w / iw, h / ih)
          : s.objectFit === "none"
            ? 1
            : Math.min(w / iw, h / ih, s.objectFit === "scale-down" ? 1 : Infinity);
      const width = s.objectFit === "fill" ? w : iw * scale,
        height = s.objectFit === "fill" ? h : ih * scale;
      // Keep source detail for a downscaled logo. Rasterize just the painted crop,
      // never the rest of a page photo or its metadata.
      const detail = iw * ih <= 1400000 ? Math.min(iw / width, ih / height) : 1;
      const screen = Math.min(Math.max(1, devicePixelRatio), 2, 3000 / w, 3000 / h);
      const ratio = Math.min(Math.max(screen, detail), 3000 / w, 3000 / h);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(w * ratio));
      canvas.height = Math.max(1, Math.round(h * ratio));
      const c = canvas.getContext("2d");
      const [ox, oy] = s.objectPosition.split(" ");
      let href;
      try {
        const raster = () => {
          c.imageSmoothingQuality = "high";
          c.scale(canvas.width / w, canvas.height / h);
          c.drawImage(img, cssLength(ox, w - width), cssLength(oy, h - height), width, height);
          return canvas.toDataURL("image/png");
        };
        href = raster();
        if (ratio > screen && (href.length > 350000 || imageBytes + href.length > 7500000)) {
          canvas.width = Math.max(1, Math.round(w * screen));
          canvas.height = Math.max(1, Math.round(h * screen));
          href = raster();
        }
      } catch {
        // Cross-origin images stay out of the file. Never fetch a replacement.
        state.skipped = true;
        return;
      }
      imageBytes += href.length;
      if (imageBytes > 9000000) throw Error("large");
      const frame = add(group, "g");
      clip(frame, r, s);
      add(frame, "image", {
        x: num(r.x + l),
        y: num(r.y + t),
        width: num(w),
        height: num(h),
        preserveAspectRatio: "none",
        href,
      });
    }

    function icon(source, group, r) {
      const used = new Set();
      function geometric(node, keys) {
        const values = {};
        for (const k of keys.split(" ").filter(Boolean)) {
          const v = node.getAttribute(k);
          if (!v) continue;
          geometry += v.length;
          if (geometry > 2000000) throw Error("large");
          if (k === "d" ? /^[MmLlZzHhVvCcSsQqTtAaEe0-9 .,+\s-]+$/.test(v) : /^[\d\s.,eE%+-]+(?:px)?$/.test(v))
            values[k] = v;
        }
        return values;
      }
      function shape(node, to, depth, inherit) {
        if (depth > 36 || used.has(node)) {
          state.skipped = true;
          return;
        }
        const tag = node.localName;
        if (["title", "desc", "metadata", "defs", "style", "script"].includes(tag)) return;
        if (node.namespaceURI !== ns || !Object.hasOwn(shapes, tag)) {
          state.skipped = true;
          return;
        }
        const s = getComputedStyle(node);
        if (s.display === "none" || s.visibility === "hidden") return;
        const matrix = node.getAttribute("transform");
        const transform =
          matrix && /^(?:\s*(?:matrix|translate|scale|rotate|skewX|skewY)\([-+\d.eE,\s]+\)\s*)+$/.test(matrix)
            ? matrix
            : undefined;
        const common = { transform, opacity: s.opacity === "1" ? undefined : num(px(s.opacity)) };
        if (tag === "use") {
          const ref = node.href?.baseVal;
          const target = ref?.startsWith("#") && node.getRootNode().getElementById(ref.slice(1));
          if (!target || !(target instanceof SVGElement)) {
            state.skipped = true;
            return;
          }
          const part = add(to, "g", common);
          used.add(node);
          const targetView = target.getAttribute("viewBox");
          const child = add(part, "svg", {
            ...geometric(node, shapes.use),
            viewBox: targetView && /^[-+\d.eE,\s]+$/.test(targetView) ? targetView : undefined,
          });
          shape(target, child, depth + 1, s);
          used.delete(node);
          return;
        }
        if (tag === "g" || tag === "symbol" || tag === "svg") {
          const g = add(to, "g", common);
          for (const child of node.children) shape(child, g, depth + 1, inherit);
          if (!g.childElementCount) g.remove();
          return;
        }
        const paint = (name) => {
          const value = node.getAttribute(name);
          if (inherit && (!value || value === "currentColor"))
            return color(value === "currentColor" ? inherit.color : inherit[name]);
          if (s[name]?.includes("url(")) state.skipped = true;
          return color(s[name]);
        };
        add(to, tag, {
          ...geometric(node, shapes[tag]),
          ...common,
          fill: paint("fill"),
          stroke: paint("stroke"),
          "stroke-width": num(px(s.strokeWidth)),
          "stroke-linecap": s.strokeLinecap,
          "stroke-linejoin": s.strokeLinejoin,
          "fill-rule": s.fillRule,
          "stroke-opacity": s.strokeOpacity,
          "fill-opacity": s.fillOpacity,
          "stroke-dasharray": s.strokeDasharray === "none" ? undefined : s.strokeDasharray,
        });
      }
      const vp = source.viewBox.baseVal;
      const v =
        vp.width > 0 && vp.height > 0 ? [vp.x, vp.y, vp.width, vp.height].map(num).join(" ") : undefined;
      const canvas = add(group, "svg", { ...r, viewBox: v });
      for (const n of source.children) shape(n, canvas, 0);
      if (!canvas.childElementCount) canvas.remove();
    }

    // DOM rectangles already include translations. Pseudo-elements have no
    // rectangle, so apply the computed translation to their inferred position.
    const unshifted = { x: 0, y: 0 };
    function translation(style) {
      if (style.rotate !== "none" || style.scale !== "none") return;
      if (style.transform === "none") return unshifted;
      try {
        const m = new DOMMatrixReadOnly(style.transform);
        if (m.is2D && m.a === 1 && m.b === 0 && m.c === 0 && m.d === 1) return { x: m.e, y: m.f };
      } catch {
        // Keep the rest of the export if a computed transform cannot be parsed.
      }
    }

    // An empty, positioned decoration has no DOM box to measure. Its computed
    // insets and content size are enough when the parent is its containing block.
    function decoration(element, type, r, s) {
      const style = getComputedStyle(element, type);
      if (
        !style ||
        ["none", "normal"].includes(style.content) ||
        style.display === "none" ||
        style.visibility !== "visible" ||
        +style.opacity === 0
      )
        return;
      const shift = translation(style);
      if (
        style.content !== '""' ||
        style.position !== "absolute" ||
        s.position === "static" ||
        !shift ||
        style.maskImage !== "none"
      ) {
        state.skipped = true;
        return;
      }
      const container = insetBox(r, s);
      const size = (dim, a, b) => {
        const extra = (side) => px(style["padding" + side]) + px(style["border" + side + "Width"]);
        return px(style[dim]) + (style.boxSizing === "border-box" ? 0 : extra(a) + extra(b));
      };
      const width = size("width", "Left", "Right");
      const height = size("height", "Top", "Bottom");
      if (!width || !height) return;
      const x =
        container.x +
        (style.left === "auto"
          ? container.width - px(style.right) - width - px(style.marginRight)
          : px(style.left) + px(style.marginLeft));
      const y =
        container.y +
        (style.top === "auto"
          ? container.height - px(style.bottom) - height - px(style.marginBottom)
          : px(style.top) + px(style.marginTop));
      const move = style.translate === "none" ? [] : style.translate.split(" ");
      if (move.length > 2 || move.some((part) => !/^-?[\d.]+(?:px|%)$/.test(part))) {
        state.skipped = true;
        return;
      }
      const rect = snap({
        x: x + shift.x + cssLength(move[0], width),
        y: y + shift.y + cssLength(move[1], height),
        width,
        height,
      });
      return { style, rect, level: px(style.zIndex) };
    }

    function childrenOf(element, group, r, s, depth, visible) {
      let children = element.shadowRoot?.childNodes || element.childNodes;
      if (element instanceof HTMLSlotElement) {
        const assigned = element.assignedNodes({ flatten: true });
        if (assigned.length) children = assigned;
      }
      if (children.length > 15000) throw Error("large");
      const before = visible && decoration(element, "::before", r, s);
      const after = visible && decoration(element, "::after", r, s);
      const items = before ? [before] : [];
      for (const node of children) {
        if (node.nodeType === Node.TEXT_NODE) {
          if (node.data.trim()) items.push({ node, level: 0 });
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          const style = getComputedStyle(node);
          const stacked = style.position !== "static" || /flex|grid/.test(s.display);
          items.push({ node, level: stacked ? px(style.zIndex) : 0, style });
        }
      }
      if (after) items.push(after);
      // Stable ordering preserves the DOM order for siblings on the same layer.
      for (const item of items.sort((a, b) => a.level - b.level)) {
        if (!item.node) {
          const part = add(group, "g", {
            opacity: item.style.opacity === "1" ? undefined : item.style.opacity,
          });
          paint(part, item.rect, item.style);
          dropShadow(part, item.rect, item.style);
          if (!part.childElementCount) part.remove();
        } else if (item.node.nodeType === Node.TEXT_NODE) text(item.node, group, s);
        else visit(item.node, group, depth + 1, item.style);
      }
    }

    function selectMarker(element, group, r, style) {
      // Never read an option or its label. Recreate only the browser's disclosure mark.
      if (style.appearance !== "base-select" || !px(style.fontSize)) return;
      const icon = getComputedStyle(element, "::picker-icon");
      if (
        icon.display === "none" ||
        icon.visibility !== "visible" ||
        icon.position !== "absolute" ||
        !icon.content.includes("disclosure-open") ||
        !px(icon.width)
      )
        return;
      const w = px(icon.width),
        h = w * 0.85;
      const x = num(r.x + px(style.borderLeftWidth) + px(icon.left));
      const y = num(r.y + px(style.borderTopWidth) + px(icon.top) + (px(icon.height) - h) / 2);
      add(group, "path", {
        d: "M" + x + " " + y + "h" + num(w) + "l" + num(-w / 2) + " " + num(h) + "Z",
        fill: color(icon.color),
      });
    }

    function visit(element, parent, depth, s = getComputedStyle(element)) {
      if (++walked > 15000 || depth > 140) throw Error("large");
      const tag = element.localName;
      if (invisible.has(tag)) return;
      if (
        s.display === "none" ||
        s.visibility !== "visible" ||
        Number(s.opacity) === 0 ||
        s.contentVisibility === "hidden"
      )
        return;
      const rect = element.getBoundingClientRect(),
        visible = overlaps(rect);
      const clips = s.overflowX !== "visible" || s.overflowY !== "visible";
      if (!visible && clips && s.display !== "contents") return;
      const r = snap(box(rect));
      const group = add(parent, "g", s.opacity === "1" ? {} : { opacity: num(Number(s.opacity)) });
      if (visible) {
        paint(group, r, s);
        if (s.maskImage !== "none" || !translation(s)) state.skipped = true;
      }
      if (
        sensitive.has(tag) ||
        element.isContentEditable ||
        (s.webkitTextSecurity && s.webkitTextSecurity !== "none")
      ) {
        if (visible) {
          state.masked = true;
          if (tag === "select") selectMarker(element, group, r, s);
        }
      } else if (media.has(tag)) {
        if (visible) state.skipped = true;
      } else if (element instanceof SVGSVGElement) {
        if (visible) icon(element, group, r);
      } else if (element instanceof HTMLImageElement) {
        if (visible) picture(element, group, r, s);
      } else {
        const content = visible && clips ? add(group, "g") : group;
        if (content !== group) clip(content, insetBox(r, s), s);
        childrenOf(element, content, r, s, depth, visible);
        if (content !== group && !content.childElementCount) content.remove();
      }
      if (!group.childElementCount) group.remove();
      else if (visible) dropShadow(group, r, s);
    }
    if (selected) {
      for (let el = selected; el; el = el.assignedSlot || el.parentElement || el.getRootNode().host) {
        if (el.isContentEditable || (sensitive.has(el.localName) && el !== selected)) throw Error("empty");
      }
    } else {
      // The transparent HTML canvas is white in the browser's default viewport.
      const htmlBg = color(getComputedStyle(document.documentElement).backgroundColor);
      const bodyBg = document.body ? color(getComputedStyle(document.body).backgroundColor) : "none";
      add(page, "rect", {
        x: 0,
        y: 0,
        width: num(bounds.width),
        height: num(bounds.height),
        fill: htmlBg === "none" && bodyBg !== "none" ? bodyBg : "white",
      });
    }
    visit(selected || document.documentElement, page, 0);
    if (!page.childElementCount) throw Error("empty");
    if (!defs.childElementCount) defs.remove();
    const svg = new XMLSerializer().serializeToString(root);
    if (svg.length > 12000000) throw Error("large");
    return { svg, ...state };
  }

  globalThis.grassDecomSvg = exportSvg;
})();
