// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
// Read computed CSS only. Emit numbers, validated colors and local paint-server references.
(() => {
  const px = (value) => parseFloat(value) || 0;
  const length = (value, size) => px(value) * (value?.endsWith("%") ? size / 100 : 1);
  const measure = /^[-+]?(?:\d*\.)?\d+(?:px|%)?$/;
  const clamp = (n, limit = 1) => Math.min(limit, Math.max(0, n));

  // Commas and spaces inside color functions are not layer or stop separators.
  function split(value, sep = ",", limit = 32768) {
    if (value.length > limit) return [];
    let quoted = false;
    let depth = 0,
      start = 0;
    const result = [];
    for (let i = 0; i <= value.length; i++) {
      if (value[i] === "\\") {
        i++;
        continue;
      }
      if (value[i] === '"') quoted = !quoted;
      if (quoted) continue;
      if (value[i] === "(") depth++;
      if (value[i] === ")") depth--;
      if (i === value.length || (!depth && value[i] === sep)) {
        if (i > start) result.push(value.slice(start, i).trim());
        start = i + 1;
      }
    }
    return result;
  }

  function shadows(value) {
    if (!value || value === "none") return [];
    return split(value)
      .slice(0, 12)
      .map((layer) => {
        const parts = split(layer, " ");
        const inset = parts.includes("inset");
        const lengths = parts.filter((v) => v.endsWith("px"));
        const [x, y, blur = 0, spread = 0] = lengths.map(px);
        const fill = parts.find((v) => v !== "inset" && !lengths.includes(v));
        if (!fill || lengths.length < 2 || Math.max(Math.abs(x), Math.abs(y), Math.abs(spread), blur) > 4096)
          return null;
        return { x, y, blur, spread, fill, inset };
      });
  }

  function dropShadows(value) {
    if (!value || value === "none") return [];
    const parts = split(value, " ");
    if (!parts.length || parts.length > 4) return null;
    const result = [];
    for (const part of parts) {
      const match = /^drop-shadow\((.+)\)$/.exec(part);
      if (!match) return null;
      const [shadow] = shadows(match[1]);
      if (!shadow || shadow.blur > 128) return null;
      if (!/^rgba\(.+, 0\)$/.test(shadow.fill)) result.push(shadow);
    }
    return result;
  }

  function expand(rect, style, filters = dropShadows(style.filter)) {
    let l = 0,
      t = 0,
      r = 0,
      b = 0;
    for (const shadow of [...shadows(style.boxShadow), ...shadows(style.textShadow)]) {
      if (!shadow || shadow.inset || /^rgba\(.+, 0\)$/.test(shadow.fill)) continue;
      const reach = shadow.spread + 1.5 * shadow.blur;
      l = Math.max(l, Math.ceil(reach - shadow.x));
      t = Math.max(t, Math.ceil(reach - shadow.y));
      r = Math.max(r, Math.ceil(reach + shadow.x));
      b = Math.max(b, Math.ceil(reach + shadow.y));
    }
    // Each drop-shadow consumes the previous result, including its shadows.
    // Its blur value is already a standard deviation, unlike box-shadow.
    for (const { x, y, blur } of filters || []) {
      l += Math.max(0, Math.ceil(3 * blur - x));
      t += Math.max(0, Math.ceil(3 * blur - y));
      r += Math.max(0, Math.ceil(3 * blur + x));
      b += Math.max(0, Math.ceil(3 * blur + y));
    }
    return new DOMRect(rect.x - l, rect.y - t, rect.width + l + r, rect.height + t + b);
  }

  function linear(parts, r) {
    const first = parts[0];
    let dx = 0,
      dy = 1;
    if (/^to (?:left|right|top|bottom)\b/.test(first)) {
      const words = parts.shift().split(" ");
      dx = words.includes("right") ? 1 : words.includes("left") ? -1 : 0;
      dy = words.includes("bottom") ? 1 : words.includes("top") ? -1 : 0;
      if (dx && dy) {
        const diagonal = Math.hypot(r.width, r.height);
        dx *= r.height / diagonal;
        dy *= r.width / diagonal;
      }
    } else if (/^-?[\d.]+deg$/.test(first)) {
      const angle = (px(parts.shift()) * Math.PI) / 180;
      dx = Math.sin(angle);
      dy = -Math.cos(angle);
    }
    const span = Math.abs(r.width * dx) + Math.abs(r.height * dy);
    return { span, dx, dy, x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }

  function radial(parts, r) {
    let spec = "";
    if (/^(circle|ellipse|(?:closest|farthest)-(?:side|corner)|at\b|[\d.])/.test(parts[0]))
      spec = parts.shift();
    const [size, position = "50% 50%"] = spec.split(/(?:^| )at /);
    const [sx, sy] = position.split(" ");
    if (!measure.test(sx) || !measure.test(sy)) return;
    const x = length(sx, r.width),
      y = length(sy, r.height);
    const sizes = size.split(" ").filter((s) => measure.test(s));
    let rx, ry;
    if (sizes.length) {
      rx = length(sizes[0], r.width);
      ry = sizes[1] ? length(sizes[1], r.height) : rx;
    } else {
      const choose = size.includes("closest") ? Math.min : Math.max;
      const corner = !size.includes("-side");
      const w = choose(Math.abs(x), Math.abs(r.width - x));
      const h = choose(Math.abs(y), Math.abs(r.height - y));
      if (size.includes("circle")) rx = ry = corner ? Math.hypot(w, h) : choose(w, h);
      else {
        rx = w * (corner ? Math.SQRT2 : 1);
        ry = h * (corner ? Math.SQRT2 : 1);
      }
    }
    if (!(rx > 0 && ry > 0)) return;
    return { x: r.x + x, y: r.y + y, span: rx, ry };
  }

  function stops(parts, span, color) {
    const list = [];
    if (parts.length < 2 || parts.length > 64 || !(span > 0)) return;
    for (const part of parts) {
      const [value, ...positions] = split(part, " ");
      const rgb = value.match(/^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/);
      const fill = rgb ? "rgb(" + rgb.slice(1, 4).join(", ") + ")" : color(value, "");
      if (!fill || positions.length > 2 || positions.some((v) => !measure.test(v))) return;
      if (!positions.length) positions.push(null);
      for (const pos of positions)
        list.push({
          fill,
          alpha: Number(rgb?.[4] ?? 1),
          offset: pos === null ? null : length(pos, span) / span,
        });
    }
    list[0].offset ??= 0;
    list.at(-1).offset ??= 1;
    let last = 0;
    for (let i = 1; i < list.length; i++) {
      if (list[i].offset === null) continue;
      const start = list[last].offset;
      const end = (list[i].offset = Math.max(start, list[i].offset));
      for (let j = last + 1; j < i; j++) list[j].offset = start + ((end - start) * (j - last)) / (i - last);
      last = i;
    }
    // CSS interpolates premultiplied colors. A transparent black endpoint
    // must fade its neighbor out, without a gray fringe in SVG.
    return list.flatMap((s, i) => {
      if (s.alpha !== 0) return [s];
      const a = list[i - 1],
        b = list[i + 1];
      const result = [{ ...s, fill: a?.alpha ? a.fill : b?.fill || s.fill }];
      if (a?.alpha && b?.alpha && a.fill !== b.fill) result.push({ ...s, fill: b.fill });
      return result;
    });
  }

  function create({ add, defs, nextId, num, color, state }) {
    function gradient(value, r) {
      const match = /^(repeating-)?(linear|radial)-gradient\((.+)\)$/.exec(value);
      if (!match) return;
      const parts = split(match[3]);
      const circle = match[2] === "radial";
      const shape = circle ? radial(parts, r) : linear(parts, r);
      if (!shape) return;
      const list = stops(parts, shape.span, color);
      if (!list) return;
      const lo = match[1] ? list[0].offset : Math.min(0, list[0].offset);
      const hi = match[1] ? list.at(-1).offset : Math.max(1, list.at(-1).offset);
      if (hi <= lo || (circle && match[1] && lo !== 0)) return;
      const id = nextId();
      const { x, y, dx, dy, span, ry } = shape;
      const gradient = add(defs, match[2] + "Gradient", {
        id,
        gradientUnits: "userSpaceOnUse",
        spreadMethod: match[1] ? "repeat" : undefined,
        ...(circle
          ? {
              cx: 0,
              cy: 0,
              r: 1,
              gradientTransform:
                "translate(" + num(x) + " " + num(y) + ") scale(" + num(span * hi) + " " + num(ry * hi) + ")",
            }
          : {
              x1: num(x + dx * span * (lo - 0.5)),
              y1: num(y + dy * span * (lo - 0.5)),
              x2: num(x + dx * span * (hi - 0.5)),
              y2: num(y + dy * span * (hi - 0.5)),
            }),
      });
      for (const stop of list)
        add(gradient, "stop", {
          offset: +clamp(circle ? stop.offset / hi : (stop.offset - lo) / (hi - lo)).toFixed(6),
          "stop-color": stop.fill,
          "stop-opacity": stop.alpha < 1 ? stop.alpha : undefined,
        });
      return "url(#" + id + ")";
    }

    // The shadow belongs to the border box. Overflow only clips its descendants.
    function rounded({ x, y, width: w, height: h }, { rx = 0, ry = 0 }) {
      const a = clamp(rx, w / 2),
        b = clamp(ry, h / 2);
      const arc = "A" + a + " " + b + " 0 0 1 ";
      return (
        "M" +
        (x + a) +
        " " +
        y +
        "H" +
        (x + w - a) +
        arc +
        (x + w) +
        " " +
        (y + b) +
        "V" +
        (y + h - b) +
        arc +
        (x + w - a) +
        " " +
        (y + h) +
        "H" +
        (x + a) +
        arc +
        x +
        " " +
        (y + h - b) +
        "V" +
        (y + b) +
        arc +
        (x + a) +
        " " +
        y +
        "Z"
      );
    }
    function boxShadows(group, r, corner, list, inset) {
      for (const s of list) {
        if (!s) {
          state.skipped = true;
          continue;
        }
        if (s.inset !== inset) continue;
        const fill = color(s.fill);
        if (fill === "none") continue;
        const spread = inset ? -s.spread : s.spread;
        const shape = {
          x: num(r.x + s.x - spread),
          y: num(r.y + s.y - spread),
          width: num(r.width + 2 * spread),
          height: num(r.height + 2 * spread),
        };
        const empty = shape.width <= 0 || shape.height <= 0;
        if (!inset && empty) continue;
        const edge = Math.ceil(s.blur * 1.5) + 1;
        // For a cutout the far edge must remain outside the blurred region.
        const base = inset ? r : shape;
        const area = {
          x: num(base.x - edge),
          y: num(base.y - edge),
          width: num(base.width + 2 * edge),
          height: num(base.height + 2 * edge),
        };
        if (area.width * area.height > 40000000 || s.blur > 256) {
          state.skipped = true;
          continue;
        }
        const id = nextId();
        const mask = add(defs, "clipPath", { id });
        if (inset) add(mask, "rect", { ...r, ...corner });
        else add(mask, "path", { d: rounded(area, {}) + rounded(r, corner), "clip-rule": "evenodd" });
        const part = add(group, "g", { "clip-path": "url(#" + id + ")" });
        let filter;
        if (s.blur) {
          const fid = nextId();
          const blur = add(defs, "filter", { id: fid, filterUnits: "userSpaceOnUse", ...area });
          add(blur, "feGaussianBlur", { stdDeviation: num(s.blur / 2) });
          filter = "url(#" + fid + ")";
        }
        const outer = corner.rx
          ? {
              rx: num(Math.max(0, corner.rx + spread)),
              ry: num(Math.max(0, corner.ry + spread)),
            }
          : {};
        if (inset)
          add(part, "path", {
            d: rounded(area, {}) + (empty ? "" : rounded(shape, outer)),
            "fill-rule": "evenodd",
            fill,
            filter,
          });
        else add(part, "rect", { ...shape, ...outer, fill, filter });
      }
    }

    function dropShadow(group, r, style) {
      if (!group.childElementCount || style.filter === "none") return;
      const list = dropShadows(style.filter);
      if (!list) {
        state.skipped = true;
        return;
      }
      if (!list.length) return;
      const area = expand(r, style, list);
      if (area.width * area.height > 40000000 || Math.max(area.width, area.height) > 16384) {
        state.skipped = true;
        return;
      }
      const id = nextId();
      const filter = add(defs, "filter", {
        id,
        filterUnits: "userSpaceOnUse",
        "color-interpolation-filters": "sRGB",
        x: num(area.x),
        y: num(area.y),
        width: num(area.width),
        height: num(area.height),
      });
      for (const s of list) {
        add(filter, "feDropShadow", {
          dx: s.x,
          dy: s.y,
          stdDeviation: s.blur,
          "flood-color": color(s.fill),
        });
      }
      group.setAttribute("filter", "url(#" + id + ")");
    }

    function textShadow(node, r, style) {
      if (style.textShadow === "none") return;
      const list = shadows(style.textShadow)
        .reverse()
        .filter((s) => s && color(s.fill) !== "none");
      if (!list.length) return;
      const edge = Math.ceil(
        Math.max(
          ...list.map((s) => Math.max(Math.abs(s.x), Math.abs(s.y)) + s.blur * 1.5),
          px(style.fontSize),
        ),
      );
      if (edge > 512 || (r.width + 2 * edge) * (r.height + 2 * edge) > 16000000) {
        state.skipped = true;
        return;
      }
      const id = nextId();
      const filter = add(defs, "filter", {
        id,
        filterUnits: "userSpaceOnUse",
        "color-interpolation-filters": "sRGB",
        x: num(r.x - edge),
        y: num(r.y - edge),
        width: num(r.width + 2 * edge),
        height: num(r.height + 2 * edge),
      });
      for (const [i, s] of list.entries()) {
        add(filter, "feGaussianBlur", { in: "SourceAlpha", stdDeviation: num(s.blur / 2) });
        add(filter, "feOffset", { dx: s.x, dy: s.y, result: "offset" });
        add(filter, "feFlood", { "flood-color": color(s.fill) });
        add(filter, "feComposite", { in2: "offset", operator: "in", result: "shadow" + i });
      }
      const merge = add(filter, "feMerge");
      for (let i = 0; i < list.length; i++) add(merge, "feMergeNode", { in: "shadow" + i });
      add(merge, "feMergeNode", { in: "SourceGraphic" });
      node.setAttribute("filter", "url(#" + id + ")");
    }
    return { gradient, boxShadows, textShadow, dropShadow };
  }

  globalThis.grassDecomPaint = { create, expand, split, shadows };
})();
