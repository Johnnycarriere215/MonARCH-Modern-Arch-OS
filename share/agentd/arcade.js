// Runs inside a game's page in the dashboard's arcade (see monarch_extras.py).
// The page is sandboxed: all it can do is send these messages to the player.
//   window.monarchScore(points)   the game sends a score at the end of a run
//   window.monarchServer          address of this build's match, for multiplayer games
//   touch controls on phones: a stick, buttons and dragging to look, sent as ordinary keys and mouse
"use strict";
(() => {
  const tell = (m) => { try { parent.postMessage({ monarch: true, ...m }, "*"); } catch {} };
  window.monarchScore = (n) => { n = Number(n); if (Number.isFinite(n)) tell({ type: "score", score: n }); };
  // a multiplayer game's match server (it runs only for games with arcade_host.gd)
  window.monarchServer = new URL("net", location.href).href.replace(/^http/, "ws");
  addEventListener("error", (e) => tell({ type: "error", text: String(e.message || "error").slice(0, 300) }));
  addEventListener("message", (e) => {
    if (e.source !== parent || !e.data) return;
    if (e.data.type === "focus") document.getElementById("canvas")?.focus();
    if (e.data.type === "pad") pad(e.data.on, e.data.look);
  });
  // tell the player when the game really runs (Godot hides its loading overlay)
  addEventListener("DOMContentLoaded", () => {
    const st = document.getElementById("status"); if (!st) return tell({ type: "ready" });
    new MutationObserver((_, o) => { if (!st.isConnected || st.style.visibility === "hidden") { o.disconnect(); tell({ type: "ready" }); } })
      .observe(document.body, { attributes: true, childList: true, subtree: true });
  });

  // ── touch controls: whatever the game listens to, sent as real keys and mouse ──
  // window.monarchKeys (written by the arcade build) lists what the game uses:
  //   {keys: [["R", "reload"], …], mouse: ["left", "right", "look"]}; without it, everything is offered.
  const USES = window.monarchKeys || {}, uses = (m) => !USES.mouse || USES.mouse.includes(m);
  const NAMED = { SPACE: ["Space", " ", 32], ESCAPE: ["Escape", "Escape", 27], ENTER: ["Enter", "Enter", 13], TAB: ["Tab", "Tab", 9], SHIFT: ["ShiftLeft", "Shift", 16],
    CTRL: ["ControlLeft", "Control", 17], ALT: ["AltLeft", "Alt", 18], BACKSPACE: ["Backspace", "Backspace", 8], DELETE: ["Delete", "Delete", 46], INSERT: ["Insert", "Insert", 45],
    HOME: ["Home", "Home", 36], END: ["End", "End", 35], PAGEUP: ["PageUp", "PageUp", 33], PAGEDOWN: ["PageDown", "PageDown", 34],
    UP: ["ArrowUp", "ArrowUp", 38], DOWN: ["ArrowDown", "ArrowDown", 40], LEFT: ["ArrowLeft", "ArrowLeft", 37], RIGHT: ["ArrowRight", "ArrowRight", 39],
    QUOTELEFT: ["Backquote", "`", 192], MINUS: ["Minus", "-", 189], EQUAL: ["Equal", "=", 187], BRACKETLEFT: ["BracketLeft", "[", 219], BRACKETRIGHT: ["BracketRight", "]", 221],
    COMMA: ["Comma", ",", 188], PERIOD: ["Period", ".", 190], SLASH: ["Slash", "/", 191], SEMICOLON: ["Semicolon", ";", 186], APOSTROPHE: ["Quote", "'", 222], BACKSLASH: ["Backslash", "\\", 220] };
  const code = (n) => NAMED[n] || (/^[A-Z]$/.test(n) ? ["Key" + n, n.toLowerCase(), n.charCodeAt(0)] : /^\d$/.test(n) ? ["Digit" + n, n, n.charCodeAt(0)] : /^F([1-9]|1[0-2])$/.test(n) ? [n, n, 111 + +n.slice(1)] : null);
  const STICK = { up: ["UP", "W"], down: ["DOWN", "S"], left: ["LEFT", "A"], right: ["RIGHT", "D"] };
  const cv = () => document.getElementById("canvas");
  const held = new Set(), pressed = new Set();
  let box = null, speed = 1, at = [0, 0];
  function key(name, down) {
    if (down === held.has(name)) return;
    down ? held.add(name) : held.delete(name);
    for (const n of STICK[name] || [name]) {
      const k = code(n); if (!k) continue;
      cv()?.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code: k[0], key: k[1], keyCode: k[2], which: k[2], bubbles: true, cancelable: true }));
    }
  }
  function mouse(button, down) {
    if (down === pressed.has(button)) return;
    down ? pressed.add(button) : pressed.delete(button);
    cv()?.dispatchEvent(new MouseEvent(down ? "mousedown" : "mouseup", { button, clientX: at[0], clientY: at[1], bubbles: true, cancelable: true }));
  }
  const wheel = (y) => cv()?.dispatchEvent(new WheelEvent("wheel", { deltaY: y, bubbles: true, cancelable: true }));
  const letGo = () => { [...held].forEach((k) => key(k, false)); [...pressed].forEach((b) => mouse(b, false)); };

  // Looking around. A game that turns the camera with the mouse "captures" it, which
  // phones cannot do. Here the capture always works, and while it is on, dragging a
  // finger on the picture is the mouse moving. Until then touches reach the game untouched.
  const TOUCH = matchMedia("(pointer: coarse)").matches;
  let locked = false; const fingers = new Map();
  // A captured mouse has no place on the screen. Games still see one, and a panel under it
  // would swallow the movement (on a small screen panels often cover the middle), so: the corner.
  const corner = (r) => [r.left + 1, r.top + 1];
  function lookBy(x, y) {
    const c = cv(); if (!c) return; const f = 1.7 * speed, r = c.getBoundingClientRect();
    const o = { movementX: x * f, movementY: y * f, bubbles: true, pointerType: "mouse" };
    [o.clientX, o.clientY] = corner(r);
    const e = new PointerEvent("pointermove", o);
    if (e.movementX !== o.movementX) for (const k of ["movementX", "movementY"]) Object.defineProperty(e, k, { value: o[k] });   // Safari
    c.dispatchEvent(e);
  }
  if (TOUCH) {
    const lock = (on) => {
      if (on === locked) return; locked = on;
      if (!on) [...pressed].forEach((b) => mouse(b, false));
      const c = cv(), r = c?.getBoundingClientRect(); if (on && r) at = corner(r);
      box?.classList.toggle("look", on); document.dispatchEvent(new Event("pointerlockchange"));
    };
    Object.defineProperty(document, "pointerLockElement", { configurable: true, get: () => (locked ? cv() : null) });
    HTMLElement.prototype.requestPointerLock = function () { lock(true); return Promise.resolve(); };
    document.exitPointerLock = () => lock(false);
    const touch = (e) => {
      if (e.type === "touchstart" && e.target === cv() && !locked) at = [e.changedTouches[0].clientX, e.changedTouches[0].clientY];
      let mine = false;
      for (const t of e.changedTouches) {
        const f = fingers.get(t.identifier);
        if (e.type === "touchstart") { if (locked && t.target === cv()) { fingers.set(t.identifier, { x: t.clientX, y: t.clientY, t: e.timeStamp, far: 0 }); mine = true; } continue; }
        if (!f) continue; mine = true;
        if (e.type === "touchmove") {
          const x = t.clientX - f.x, y = t.clientY - f.y; f.x = t.clientX; f.y = t.clientY; f.far += Math.hypot(x, y);
          if (locked) lookBy(x, y);
        } else {
          fingers.delete(t.identifier);
          if (e.type === "touchend" && locked && f.far < 10 && e.timeStamp - f.t < 220 && uses("left") && !pressed.has(0)) { mouse(0, true); setTimeout(() => mouse(0, false), 60); }   // a tap is a click
        }
      }
      if (mine) { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); }
    };
    for (const n of ["touchstart", "touchmove", "touchend", "touchcancel"]) addEventListener(n, touch, { capture: true, passive: false });
    // the browser's own pointer events for those fingers would move the camera a second time
    addEventListener("pointermove", (e) => { if (locked && e.isTrusted && e.pointerType === "touch" && e.target === cv()) e.stopImmediatePropagation(); }, true);
  }

  function pad(on, look) {
    if (look > 0) speed = Math.min(3, Math.max(.3, +look));
    if (!on) { letGo(); box?.remove(); box = null; return; }
    if (box || !document.body) return;
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => "&#" + c.charCodeAt(0) + ";");
    const all = (USES.keys || [["SHIFT", ""], ["CTRL", ""], ["TAB", ""], ["Q", ""], ["R", ""], ["F", ""], ["1", ""], ["2", ""], ["3", ""]]);
    const more = all.filter(([k]) => (code(k) || k.startsWith("WHEEL")) && !["SPACE", "E", "ESCAPE", "ENTER", "W", "A", "S", "D", "UP", "DOWN", "LEFT", "RIGHT"].includes(k)).slice(0, 30);
    box = document.createElement("div"); box.id = "mpad"; if (locked) box.className = "look";
    box.innerHTML = `<style>
      #mpad{position:fixed;inset:0;pointer-events:none;z-index:99;font:600 15px ui-monospace,monospace;color:#fff;user-select:none;-webkit-user-select:none}
      #canvas{touch-action:none}
      #mpad [data-k],#mpad [data-m],#mstick,#mpad .s{position:absolute;pointer-events:auto;touch-action:none;background:rgba(20,20,20,.35);border:1.5px solid rgba(255,255,255,.45);border-radius:50%;display:grid;place-items:center}
      #mpad .on{background:rgba(255,255,255,.4)!important}
      #mstick{left:18px;bottom:22px;width:132px;height:132px}
      #mstick i{width:46px;height:46px;border-radius:50%;background:rgba(255,255,255,.5);display:block}
      #ma{right:20px;bottom:26px;width:74px;height:74px}#mb{right:104px;bottom:62px;width:58px;height:58px}
      #mfire{right:20px;bottom:112px;width:74px;height:74px;font-size:12px}#maim{right:104px;bottom:132px;width:58px;height:58px;font-size:12px}
      #mpad:not(.look) .l{display:none}
      #mpad .s{border-radius:8px;padding:5px 10px;font-size:11px;top:10px}#mesc{right:12px}#mok{right:60px}#mmore{right:122px}
      #mkeys{position:absolute;top:44px;right:8px;left:8px;display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end}#mkeys[hidden]{display:none}
      #mpad #mkeys>*{position:static;border-radius:8px;padding:7px 10px;font-size:12px;min-width:36px;background:rgba(20,20,20,.6)}
    </style><div id="mstick"><i></i></div><div id="ma" data-k="SPACE">A</div>${!USES.keys?.length || all.some(([k]) => k === "E") ? `<div id="mb" data-k="E">B</div>` : ""}
    ${uses("left") ? `<div id="mfire" class="l" data-m="0">fire</div>` : ""}${uses("right") ? `<div id="maim" class="${uses("look") ? "l" : ""}" data-m="2">${uses("look") ? "aim" : "right"}</div>` : ""}
    <div id="mesc" class="s" data-k="ESCAPE">esc</div><div id="mok" class="s" data-k="ENTER">enter</div><div id="mmore" class="s">keys</div>
    <div id="mkeys" hidden>${more.map(([k, l]) => `<div data-k="${esc(k)}">${esc(l ? k.toLowerCase().replace(/^wheel_/, "wheel ") + " · " + l : k.toLowerCase().replace(/^wheel_/, "wheel "))}</div>`).join("")}<div class="s" id="mspeed"></div></div>`;
    document.body.appendChild(box);
    const q = (s) => box.querySelector(s), st = q("#mstick"), nub = q("#mstick i"), UPS = ["pointerup", "pointercancel"];
    const move = (e) => {
      const r = st.getBoundingClientRect(); let x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
      const d = Math.hypot(x, y), m = 44; if (d > m) { x *= m / d; y *= m / d; }
      nub.style.transform = `translate(${x}px,${y}px)`;
      const far = d > 14, a = Math.atan2(y, x), c = Math.cos(a), s = Math.sin(a);
      key("left", far && c < -.38); key("right", far && c > .38); key("up", far && s < -.38); key("down", far && s > .38);
    };
    const drop = () => { nub.style.transform = ""; for (const k of ["left", "right", "up", "down"]) key(k, false); };
    st.addEventListener("pointerdown", (e) => { st.setPointerCapture(e.pointerId); move(e); });
    st.addEventListener("pointermove", (e) => { if (st.hasPointerCapture(e.pointerId)) move(e); });
    for (const ev of UPS) st.addEventListener(ev, drop);
    for (const n of box.querySelectorAll("[data-k],[data-m]")) {
      const k = n.dataset.k, w = /^WHEEL_(UP|DOWN)$/.exec(k || ""); let last = null;
      const set = (d) => { n.classList.toggle("on", d); w ? d && wheel(w[1] === "UP" ? -100 : 100) : k ? key(k, d) : mouse(+n.dataset.m, d); };
      n.addEventListener("pointerdown", (e) => { n.setPointerCapture(e.pointerId); last = [e.clientX, e.clientY]; set(true); });
      if (!k) n.addEventListener("pointermove", (e) => { if (last && locked) lookBy(e.clientX - last[0], e.clientY - last[1]); if (last) last = [e.clientX, e.clientY]; });   // aim while firing
      for (const ev of UPS) n.addEventListener(ev, () => { last = null; set(false); });
    }
    q("#mmore").addEventListener("pointerdown", () => { q("#mkeys").hidden = !q("#mkeys").hidden; q("#mmore").classList.toggle("on", !q("#mkeys").hidden); });
    const sp = q("#mspeed"), show = () => { sp.textContent = `look speed ${speed}×`; }; show();
    sp.addEventListener("pointerdown", () => { const l = [.5, .75, 1, 1.5, 2, 3]; speed = l[(l.findIndex((x) => x >= speed) + 1) % l.length]; show(); tell({ type: "look", speed }); });
    // the pad's own touches are not the game's mouse
    for (const n of ["pointermove", "pointerdown", "pointerup", "mousedown", "mouseup"]) box.addEventListener(n, (e) => e.stopPropagation());
    for (const n of ["touchstart", "touchmove", "touchend"]) box.addEventListener(n, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    box.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  addEventListener("blur", letGo);
})();
