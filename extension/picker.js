// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
// Only installed after a toolbar click, in Chrome's isolated world.
(() => {
  const msg = (key) => chrome.i18n.getMessage(key);
  const previous = globalThis.grassDecomPicker;
  if (previous) {
    previous.stop();
    chrome.runtime.onMessage.removeListener(previous.start);
  }
  let session;
  function stop() {
    if (!session) return;
    session.abort();
    session = null;
  }

  async function select(node) {
    stop();
    const task = (session = new AbortController());
    window.addEventListener("pagehide", stop, { signal: task.signal });
    let result;
    try {
      result = await globalThis.grassDecomSvg(node, task.signal);
    } catch (e) {
      result = { error: ["large", "empty"].includes(e.message) ? e.message : "failed" };
    }
    if (task.signal.aborted) return;
    stop();
    chrome.runtime
      .sendMessage({ type: "preview", result })
      .then((ok) => {
        if (!ok) throw Error();
      })
      .catch(() => window.alert(msg("failed")));
  }
  const parent = (node) => node.assignedSlot || node.parentElement || node.getRootNode().host;
  function pick() {
    const abort = (session = new AbortController());
    const options = { capture: true, signal: abort.signal, passive: false };
    const host = document.createElement("div");
    host.style.cssText =
      "all:initial!important;display:block!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important";
    const root = host.attachShadow({ mode: "closed" });
    const frame = document.createElement("div");
    frame.style.cssText =
      "position:fixed;box-sizing:border-box;outline:2px solid #00976b;background:#21d78a18;box-shadow:0 0 0 1px #fff7 inset;pointer-events:none";
    const tip = document.createElement("div");
    tip.setAttribute("role", "status");
    tip.style.cssText =
      "position:fixed;left:50%;bottom:18px;transform:translateX(-50%);width:max-content;max-width:calc(100vw - 32px);box-sizing:border-box;border:1px solid #ffffff33;border-radius:10px;color:white;background:#102e2c;padding:10px 16px;box-shadow:0 6px 22px #0003;font:500 14px/1.6 system-ui,sans-serif;text-align:center;pointer-events:none";
    tip.textContent = msg("pickTips");
    root.append(frame, tip);
    document.documentElement.append(host);
    abort.signal.addEventListener("abort", () => host.remove(), { once: true });
    let current,
      path = [],
      lastPosition;
    function highlight(node) {
      if (!node?.isConnected || node === host) return;
      current = node;
      const r = node.getBoundingClientRect();
      Object.assign(frame.style, {
        left: r.left + "px",
        top: r.top + "px",
        width: r.width + "px",
        height: r.height + "px",
      });
      const caption =
        node.localName + "  " + Math.round(r.width) + " × " + Math.round(r.height) + "　" + msg("pickTips");
      if (tip.textContent !== caption) tip.textContent = caption;
    }
    function point(event) {
      let node = event.composedPath().find((n) => n instanceof Element && n !== host);
      if (node instanceof SVGElement) node = node.ownerSVGElement || node;
      return node;
    }
    function move(event) {
      if (!event.isTrusted) return;
      if (lastPosition && event.clientX === lastPosition.x && event.clientY === lastPosition.y) return;
      lastPosition = { x: event.clientX, y: event.clientY };
      path = [];
      highlight(point(event));
    }
    function block(event) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    function click(event) {
      if (!event.isTrusted || event.button !== 0) return;
      block(event);
      const samePoint = lastPosition && lastPosition.x === event.clientX && lastPosition.y === event.clientY;
      const node = samePoint && current?.isConnected ? current : point(event);
      if (node) select(node);
    }
    function key(event) {
      if (!event.isTrusted || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.key === "Escape") {
        block(event);
        stop();
        return;
      }
      if (!current?.isConnected || !["ArrowUp", "ArrowDown", "Enter"].includes(event.key)) return;
      block(event);
      if (event.key === "Enter") select(current);
      else if (event.key === "ArrowUp") {
        const next = parent(current);
        if (next) {
          path.push(current);
          highlight(next);
        }
      } else highlight(path.pop() || current.firstElementChild);
    }
    function refresh() {
      if (current?.isConnected) highlight(current);
      else frame.style.width = frame.style.height = "0";
    }
    window.addEventListener("pointermove", move, options);
    for (const ev of ["pointerdown", "pointerup", "mousedown", "mouseup"])
      window.addEventListener(
        ev,
        (e) => {
          if (e.isTrusted && e.button === 0) block(e);
        },
        options,
      );
    window.addEventListener("click", click, options);
    window.addEventListener("keydown", key, options);
    window.addEventListener("scroll", refresh, options);
    window.addEventListener("resize", refresh, options);
    window.addEventListener("pagehide", stop, options);
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) stop();
      },
      options,
    );
    if (document.activeElement && document.activeElement !== document.body) highlight(document.activeElement);
    else highlight(document.elementFromPoint(innerWidth / 2, innerHeight / 2));
  }
  function start(request, sender, reply) {
    if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL("popup.html")) return;
    if (!["pick", "view"].includes(request.mode)) return;
    // Validate the actual document even when the popup could not see its URL.
    if (!/^https?:$/.test(location.protocol)) return reply("blocked");
    if (document.hidden) return reply(false);
    stop();
    reply(true);
    if (request.mode === "pick") pick();
    else select(null);
  }
  chrome.runtime.onMessage.addListener(start);
  globalThis.grassDecomPicker = { start, stop };
})();
