// Runs inside a game's page in the dashboard's arcade (see monarch_extras.py).
// The page is sandboxed: all it can do is send these messages to the player.
//   window.monarchScore(points)   the game sends a score at the end of a run
//   window.monarchServer          address of this build's match, for multiplayer games
//   on-screen buttons on phones, sent to the game as ordinary keys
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
    if (e.data.type === "pad") pad(e.data.on);
  });
  // tell the player when the game really runs (Godot hides its loading overlay)
  addEventListener("DOMContentLoaded", () => {
    const st = document.getElementById("status"); if (!st) return tell({ type: "ready" });
    new MutationObserver((_, o) => { if (!st.isConnected || st.style.visibility === "hidden") { o.disconnect(); tell({ type: "ready" }); } })
      .observe(document.body, { attributes: true, childList: true, subtree: true });
  });

  const K = { up: [["ArrowUp", "ArrowUp"], ["KeyW", "w"]], down: [["ArrowDown", "ArrowDown"], ["KeyS", "s"]],
    left: [["ArrowLeft", "ArrowLeft"], ["KeyA", "a"]], right: [["ArrowRight", "ArrowRight"], ["KeyD", "d"]],
    a: [["Space", " "]], b: [["KeyE", "e"]], esc: [["Escape", "Escape"]], ok: [["Enter", "Enter"]] };
  const CODE = { ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, KeyW: 87, KeyA: 65, KeyS: 83, KeyD: 68, Space: 32, KeyE: 69, Escape: 27, Enter: 13 };
  const held = new Set();
  function key(name, down) {
    if (down === held.has(name)) return;
    down ? held.add(name) : held.delete(name);
    const c = document.getElementById("canvas");
    for (const [code, k] of K[name]) c?.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code, key: k, keyCode: CODE[code], which: CODE[code], bubbles: true, cancelable: true }));
  }
  let box = null;
  function pad(on) {
    if (!on) { [...held].forEach((k) => key(k, false)); box?.remove(); box = null; return; }
    if (box || !document.body) return;
    box = document.createElement("div");
    box.innerHTML = `<style>
      #mpad{position:fixed;inset:0;pointer-events:none;z-index:99;font:600 15px ui-monospace,monospace;color:#fff;user-select:none;-webkit-user-select:none}
      #mpad div{position:absolute;pointer-events:auto;touch-action:none;background:rgba(20,20,20,.35);border:1.5px solid rgba(255,255,255,.45);border-radius:50%;display:grid;place-items:center}
      #mpad div.on{background:rgba(255,255,255,.4)}
      #mstick{left:18px;bottom:22px;width:132px;height:132px}
      #mstick i{width:46px;height:46px;border-radius:50%;background:rgba(255,255,255,.5);display:block}
      #ma{right:20px;bottom:26px;width:74px;height:74px}#mb{right:104px;bottom:62px;width:58px;height:58px}
      #mpad div.s{border-radius:8px;width:auto;height:auto;padding:5px 10px;font-size:11px;top:10px}#mesc{right:12px}#mok{right:70px}
    </style><div id="mstick"><i></i></div><div id="ma">A</div><div id="mb">B</div><div id="mesc" class="s">esc</div><div id="mok" class="s">enter</div>`;
    box.id = "mpad"; document.body.appendChild(box);
    const st = box.querySelector("#mstick"), nub = st.querySelector("i");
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
    for (const ev of ["pointerup", "pointercancel"]) st.addEventListener(ev, drop);
    for (const [id, k] of [["ma", "a"], ["mb", "b"], ["mesc", "esc"], ["mok", "ok"]]) {
      const n = box.querySelector("#" + id);
      n.addEventListener("pointerdown", (e) => { n.setPointerCapture(e.pointerId); n.classList.add("on"); key(k, true); });
      for (const ev of ["pointerup", "pointercancel"]) n.addEventListener(ev, () => { n.classList.remove("on"); key(k, false); });
    }
    box.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  addEventListener("blur", () => [...held].forEach((k) => key(k, false)));
})();
