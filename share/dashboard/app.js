// MonARCH server dashboard. Talks to monarch-agentd (this machine, port 7700)
// either from the same origin, or from your site with the address and token
// saved in this browser. The eye in the middle is wired to every subsystem:
// its fibres light toward whatever is busy, the wires pulse with activity, and
// code rains in the pupil while the AI writes.
"use strict";
const $ = (s) => document.querySelector(s);
const NS = "http://www.w3.org/2000/svg";
const cfg = {
  base: localStorage.getItem("monarch.base") ?? "",
  token: localStorage.getItem("monarch.token") ?? new URLSearchParams(location.hash.slice(1)).get("token") ?? "",
};
if (cfg.token && location.hash.includes("token=")) { localStorage.setItem("monarch.token", cfg.token); history.replaceState(null, "", location.pathname + location.search); }

async function api(path, opts = {}) {
  const r = await fetch(cfg.base + path, { ...opts, headers: { Authorization: "Bearer " + cfg.token, ...(opts.headers || {}) } });
  if (r.status === 401) { openSettings("This machine needs its token."); throw new Error("token"); }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
  return r.json();
}
const post = (p, b) => api(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b ?? {}) });

// ── formatting ──────────────────────────────────────────────────────────
const gib = (b) => (b / 1073741824).toFixed(1);
const rate = (b) => b > 1048576 ? [(b / 1048576).toFixed(1), "MB/s"] : [(b / 1024).toFixed(0), "KB/s"];
const size = (b) => b > 1073741824 ? gib(b) + " GiB" : (b / 1048576).toFixed(1) + " MB";
const hhmm = (t) => new Date(t * 1000).toTimeString().slice(0, 8);
const up = (s) => { const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + "d " : "") + h + "h " + m + "m"; };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function el(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent && parent.appendChild(e); return e; }

// ── themes (HANCORE palettes) ───────────────────────────────────────────
function applyTheme(name) {
  const t = THEMES[name] || THEMES.mechanoonna; const r = document.documentElement.style;
  const set = (k, v) => v && r.setProperty(k, v);
  set("--bg", t.background); set("--bg2", t.lighter_background); set("--sel", t.selection);
  set("--fg", t.foreground); set("--fg2", t.bright_foreground); set("--mut", t.muted);
  set("--acc", t.accent); set("--red", t.red); set("--cyan", t.cyan); set("--mag", t.magenta);
  set("--warn", t.orange || t.yellow || t.bright_red);
  localStorage.setItem("monarch.theme", name);
}
THEMES.mechanoonna.orange = "#e0905c";
const themeSel = $("#theme");
themeSel.innerHTML = Object.keys(THEMES).sort().map((k) => `<option>${k}</option>`).join("");
themeSel.value = (THEMES[new URLSearchParams(location.search).get("theme")] && new URLSearchParams(location.search).get("theme")) || localStorage.getItem("monarch.theme") || "mechanoonna";
applyTheme(themeSel.value);
themeSel.onchange = () => applyTheme(themeSel.value);

// ── nodes around the eye ────────────────────────────────────────────────
const NODES = [
  ["cpu", "01", "processor", "left"], ["mem", "02", "memory", "left"], ["disk", "03", "storage", "left"], ["power", "04", "power", "left"],
  ["ai", "05", "local ai", "right"], ["jobs", "06", "jobs", "right"], ["link", "07", "link", "right"], ["remote", "08", "remote desktop", "right"],
];
for (const [k, id, title, side] of NODES) {
  const d = document.createElement("div");
  d.className = "node"; d.id = "n-" + k;
  d.innerHTML = `<div class="nh"><span class="id">[${id}]</span><span class="t">${title}</span><span class="st"></span></div><div class="nb"></div><div class="act"></div>`;
  $(side === "left" ? "#colLeft" : "#colRight").appendChild(d);
}
const hist = {}; const push = (k, v) => { (hist[k] ||= []).push(v); if (hist[k].length > 60) hist[k].shift(); return hist[k]; };
function spark(vals, max = 1) {
  const n = Math.max(vals.length, 2), pts = vals.map((v, i) => `${(i / (n - 1)) * 100},${26 - Math.min(v / max, 1) * 24}`).join(" ");
  return `<svg class="spark" viewBox="0 0 100 26" preserveAspectRatio="none"><polygon points="0,26 ${pts} ${((vals.length - 1) / (n - 1)) * 100},26"/><polyline points="${pts}"/></svg>`;
}
// each node: state class, status text, body html, actions html, activity 0..1
const ACT = {};
function node(k, state, st, body, act = "", level = 0) {
  const n = $("#n-" + k); n.className = "node " + state;
  n.querySelector(".st").textContent = st;
  n.querySelector(".nb").innerHTML = body;
  const a = n.querySelector(".act"); if (a.dataset.html !== act) { a.innerHTML = act; a.dataset.html = act; }
  ACT[k] = { level: Math.max(0, Math.min(1, level)), state };
}
const kv = (rows) => `<div class="kv">${rows.map(([a, b]) => `<span>${esc(a)} <b>${esc(b)}</b></span>`).join("")}</div>`;
const MODEL_NAME = { chat: "chat model (Qwen 4B)", fast: "fast coding model (Qwen MoE)", code: "smart coding model (Qwen 27B)", muse: "Muse" };
// what each model is for, and how fast it writes on the reference laptop
const MODEL_INFO = {
  fast: ["quick coding, OpenCode", "~7.6 tok/s"],
  code: ["hardest problems; leave it running", "~1.2 tok/s"],
  muse: ["writing, anything; the slowest", "~1 tok/s"],
  chat: ["chat and the dashboard; not code", "~7.5 tok/s"],
};
function models(ai) {
  const box = $("#models"); if (!box) return;
  if (!ai.installed) { box.innerHTML = ""; return; }
  const card = (k) => {
    const name = ai.names?.[k], have = name && name !== "none", on = ai.model === k;
    const tag = !have ? "not installed" : on ? (ai.loading ? "loading…" : ai.busy ? "writing" : "loaded") : ai.switching && ai.switching.includes(k) ? "loading…" : "load";
    return `<button class="mcard${on ? " on" : ""}${on && ai.busy ? " busy" : ""}" data-model="${k}" ${!have ? "disabled" : ""} ${on ? 'aria-current="true"' : ""} title="${have ? (on ? "loaded now" : "load the " + MODEL_NAME[k]) : "not in ~/models"}">` +
      `<b>${k}</b><span class="tag">${tag}</span><i>${esc(have ? name : "—")}</i><small>${MODEL_INFO[k][0]}</small><em>${MODEL_INFO[k][1]}</em></button>`;
  };
  const html = `<h3><span>[00]</span> models <em>one runs at a time · click to switch</em>` +
    `<button class="unload ghost" data-aidone ${ai.model ? "" : "disabled"} title="unload it and free the memory">unload</button></h3>` +
    `<div class="mgrid">${["fast", "code", "muse", "chat"].map(card).join("")}</div>`;
  if (box.dataset.html !== html) { box.innerHTML = html; box.dataset.html = html; }
}

function nodes(s) {
  const c = s.cpu.total;
  node("cpu", c > 90 ? "warn" : c > 15 ? "on" : "", c > 90 ? "saturated" : c > 15 ? "working" : "idle",
    `<div class="big">${Math.round(c)}<small>%</small></div>${spark(push("cpu", c), 100)}<div class="cores">${s.cpu.cores.map((v) => `<i style="height:${Math.max(4, v)}%"></i>`).join("")}</div>` +
    kv([["load", s.load[0].toFixed(2)], ["temp", s.cpu.temp ? Math.round(s.cpu.temp) + "°" : "—"], ["top", s.processes[0]?.name ?? "—"]]), "", c / 100);
  const m = s.memory, used = 1 - m.available / m.total, sw = m.swap_total ? (m.swap_total - m.swap_free) : 0;
  node("mem", used > .92 ? "bad" : used > .8 ? "warn" : used > .3 ? "on" : "", used > .92 ? "full" : used > .8 ? "tight" : "ok",
    `<div class="big">${Math.round(used * 100)}<small>%</small></div>${spark(push("mem", used))}` +
    kv([["used", gib(m.total - m.available) + " G"], ["free", gib(m.available) + " G"], ["swap", gib(sw) + " G"]]), "", used);
  const d = s.disk, du = 1 - d.free / d.total;
  node("disk", du > .92 ? "warn" : "on", du > .92 ? "nearly full" : "ok",
    `<div class="big">${gib(d.free)}<small>G free</small></div><div class="bar"><i style="width:${du * 100}%"></i></div>` +
    kv([["total", gib(d.total) + " G"], ["used", Math.round(du * 100) + "%"]]), "", s.jobs.running ? .5 : .1);
  const b = s.battery;
  node("power", b?.on_battery ? "warn" : "on", b ? (b.on_battery ? "on battery" : b.status.toLowerCase()) : "mains",
    `<div class="big">${b ? b.percent : "AC"}<small>${b ? "%" : ""}</small></div><div class="bar"><i style="width:${b ? b.percent : 100}%"></i></div>` +
    kv([["source", b?.on_battery ? "battery" : "charger"], ["draw", b?.watts ? b.watts + " W" : "—"], ["lid", s.services?.lid_keeps_running ? "stays on" : "sleeps"]]),
    "", b?.on_battery ? 1 : .15);

  const ai = s.ai, tps = ai.tokens_per_s || 0;
  if (!ai.installed) node("ai", "", "not set up", `<div class="big">—</div>` + kv([["run", "monarch ai setup"]]));
  else {
    const st = !ai.running ? "off" : ai.switching ? ai.switching + "…" : ai.loading ? "loading…" : !ai.model ? "empty" : ai.busy ? "writing" : "ready";
    node("ai", ai.switching || ai.loading ? "warn" : ai.model ? "on" : "", st,
      `<div class="big">${ai.model ? (tps ? tps.toFixed(1) : "—") : "off"}<small>${ai.model ? "tok/s" : ""}</small></div>${spark(push("ai", ai.busy ? Math.max(tps, .3) : 0), 10)}` +
      kv([["model", ai.model ? ({ chat: "Qwen chat", fast: "Qwen fast code", code: "Qwen 27B code", muse: "Muse" }[ai.model] || ai.model) : "none"], ["favors", ai.favor], ["decoded", ai.busy ? ai.decoded : "—"]]),
      `<button data-favor="${ai.favor === "whisper" ? "model" : "whisper"}" title="who gets the CPU and memory first">favor ${ai.favor === "whisper" ? "model" : "whisper"}</button>`,
      ai.busy ? 1 : ai.model ? .35 : 0);
  }
  const jr = s.jobs.running, cur = s.activity.find((a) => /^(transcribe|edit):/.test(a)) || "";
  node("jobs", jr ? "on" : "", jr ? `${jr} running` : "idle",
    `<div class="big">${jr}<small>/ ${s.jobs.total}</small></div>` + kv([["now", cur ? cur.split(" — ")[1] || cur : "nothing"]]), "", jr ? .9 : 0);
  const sv = s.services || {}, link = sv.link || {};
  const online = (link.devices || []).filter((x) => x.online).length, [nv, nu] = rate(s.net.rx + s.net.tx);
  node("link", link.connected ? "on" : "", link.connected ? "connected" : "signed out",
    `<div class="big">${nv}<small>${nu}</small></div>${spark(push("net", s.net.rx + s.net.tx), Math.max(1, ...(hist.net || [1])))}` +
    kv([["address", link.connected ? link.address : "monarch link setup"], ["devices", link.connected ? `${online}/${(link.devices || []).length}` : "—"]]),
    "", link.connected ? Math.min(1, .2 + (s.net.rx + s.net.tx) / 2e6) : 0);
  node("remote", sv.streaming ? "warn" : sv.remote ? "on" : "", sv.streaming ? "someone connected" : sv.remote ? "waiting" : "off",
    `<div class="big">${sv.streaming ? "LIVE" : sv.remote ? "ready" : "off"}</div>` + kv([["via", "Moonlight"], ["screen", sv.streaming ? "hidden here" : "—"]]),
    `<button data-svc="remote" data-act="${sv.remote ? "stop" : "start"}">${sv.remote ? "stop" : "start"}</button>`, sv.streaming ? 1 : sv.remote ? .25 : 0);
}

// ── the eye ─────────────────────────────────────────────────────────────
const fibers = $("#fibers"), FIB = 132;
for (let i = 0; i < FIB; i++) {
  const a = (i / FIB) * Math.PI * 2, j = Math.sin(i * 12.9898) * 43758.5453 % 1;
  const r0 = 54 + Math.abs(j) * 6, r1 = 92 + Math.abs(Math.sin(i * 7.1)) * 13;
  el("line", { x1: r0 * Math.cos(a), y1: r0 * Math.sin(a), x2: r1 * Math.cos(a), y2: r1 * Math.sin(a), "data-a": a }, fibers);
}
const TU = 11, TD = 9;
for (let i = 0; i < TU; i++) { const x = -150 + i * 30, y = -121.5 * (1 - (x / 200) ** 2) - 4; el("line", { x1: x, y1: y - 2, x2: x * 1.06, y2: y - 14 }, $("#ticksUp")); }
for (let i = 0; i < TD; i++) { const x = -120 + i * 30, y = 100 * (1 - (x / 200) ** 2) + 4; el("line", { x1: x, y1: y + 2, x2: x * 1.06, y2: y + 13 }, $("#ticksDown")); }
// directions toward each node; replaced by the real ones when wires are drawn
const nodeAngle = {}; NODES.forEach(([k, , , side], i) => { const j = i % 4; nodeAngle[k] = side === "left" ? Math.PI + (j - 1.5) * -0.45 : (j - 1.5) * 0.45; });
let gaze = [0, 0];
let LAST = null;
function eye(s) {
  LAST = s;
  const lines = fibers.children;
  const list = Object.entries(ACT).filter(([k]) => nodeAngle[k] !== undefined);
  for (const ln of lines) {
    const a = +ln.dataset.a; let best = 0, cls = "";
    for (const [k, v] of list) {
      let d = Math.abs(a - nodeAngle[k]); d = Math.min(d, Math.PI * 2 - d);
      const w = v.level * Math.max(0, 1 - d / 0.42);
      if (w > best) { best = w; cls = v.state === "bad" ? "bad" : v.state === "warn" ? "warn" : "lit"; }
    }
    ln.setAttribute("class", best > 0.05 ? cls : ""); ln.style.opacity = (0.18 + best * 0.82).toFixed(2);
  }
  // look toward the busiest thing
  const top = list.sort((x, y) => y[1].level - x[1].level)[0];
  gaze = top && top[1].level > 0.3 ? [Math.cos(nodeAngle[top[0]]) * 46, Math.sin(nodeAngle[top[0]]) * 16] : [0, 0];
  $("#iris").style.transform = `translate(${gaze[0]}px, ${gaze[1]}px)`;
  const busy = s.ai.busy || s.jobs.running > 0;
  $("#eye").classList.toggle("busy", busy);
  $("#pupilText").textContent = s.ai.busy ? (s.ai.tokens_per_s || 0).toFixed(1) : Math.round(s.cpu.total) + "%";
  $("#pupilSub").textContent = s.ai.busy ? "tok/s" : "cpu";
  // ticks: above = machine load per core, below = work (jobs, ai, link, remote)
  const tu = $("#ticksUp").children, on = Math.round((s.cpu.total / 100) * TU);
  for (let i = 0; i < TU; i++) tu[i].classList.toggle("on", i < on);
  const work = [s.ai.busy, s.ai.model, s.jobs.running, s.services?.link?.connected, s.services?.remote, s.services?.streaming, s.battery && !s.battery.on_battery, s.profile === "server", true];
  const td = $("#ticksDown").children; for (let i = 0; i < TD; i++) td[i].classList.toggle("on", !!work[i]);
  rainOn = s.ai.busy;
}
// code rain in the pupil while the AI writes: a fixed set of glyphs moved in place
let rainOn = false; const rain = $("#rain"); const GL = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄ0123456789ABCDEF<>{}=/*+";
const drops = Array.from({ length: 10 }, (_, i) => ({ x: -45 + i * 10, y: -60 - Math.random() * 80, v: 2 + Math.random() * 3,
  t: Array.from({ length: 7 }, (_, k) => { const e = el("text", { x: -45 + i * 10, opacity: (1 - k / 7).toFixed(2) }, rain); e.textContent = GL[(Math.random() * GL.length) | 0]; return e; }) }));
function rainStep() {
  rain.style.display = rainOn ? "" : "none";
  if (!rainOn) return;
  for (const d of drops) {
    d.y += d.v * 3; if (d.y > 70) { d.y = -60 - Math.random() * 40; d.v = 2 + Math.random() * 3; }
    d.t.forEach((e, k) => { e.setAttribute("y", d.y - k * 10); if (Math.random() < 0.15) e.textContent = GL[(Math.random() * GL.length) | 0]; });
  }
}
// one light animation loop, ~12 frames a second, paused while the tab is hidden
let spin = 0;
setInterval(() => {
  if (document.hidden) return;
  const busy = $("#eye").classList.contains("busy");
  spin = (spin + (busy ? 9 : 0.6)) % 360;
  $(".iris-ring").setAttribute("transform", `rotate(${spin / 6})`);
  $(".pupil-ring").setAttribute("transform", `rotate(${busy ? spin : 0})`);
  for (const k in W) { const w = W[k]; if (w.pulse.style.display === "none") continue; w.off = ((w.off || 0) + (w.speed || 0)) % 400; w.pulse.setAttribute("stroke-dashoffset", w.off.toFixed(1)); }
  rainStep();
  flameStep(); eyeStep();
}, 83);
// blink now and then
setInterval(() => { if (!document.hidden && EYE === "rumb" && Math.random() < 0.35) { $("#eyeBody").classList.add("blink"); setTimeout(() => $("#eyeBody").classList.remove("blink"), 110); } }, 3500);

// ── the great eye: a lidless eye of fire (eye style "great eye") ─────────
// Same box and coordinates as the rumb eye (-230..230 × -150..150), so the
// wires still meet it at its corners. Flames lean toward whatever is busy,
// the long slit pupil follows the busiest thing, and the fire burns hotter
// while the AI works. Drawn at ~12 fps with the loop above.
const eyeSel = $("#eyeStyle");
let EYE = "rumb";
function setEye(v) { if (![...eyeSel.options].some((o) => o.value === v)) v = "rumb"; EYE = v; document.body.classList.toggle("eye-canvas", v !== "rumb"); localStorage.setItem("monarch.eye", v); eyeSel.value = v; }
eyeSel.onchange = () => setEye(eyeSel.value);
setEye(new URLSearchParams(location.search).get("eye") || localStorage.getItem("monarch.eye") || "rumb");
const FC = $("#flame"), fx = FC.getContext("2d");
const FW = 172, FH = 64;                       // the eye's half-width / half-height
// fire is computed on a coarse grid (one cell = 2 units) and scaled up soft
const GW = 230, GH = 150, OFF = document.createElement("canvas"); OFF.width = GW; OFF.height = GH;
const ox = OFF.getContext("2d"), IMG = ox.createImageData(GW, GH), PIX = IMG.data;
const PERM = new Uint8Array(512); { const p = [...Array(256).keys()].sort(() => Math.random() - 0.5); for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; }
function vn(x, y) {   // value noise, 0..1
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const X = xi & 255, Y = yi & 255, a = PERM[X + PERM[Y]], b = PERM[X + 1 + PERM[Y]], c = PERM[X + PERM[Y + 1]], d = PERM[X + 1 + PERM[Y + 1]];
  const top = a + (b - a) * u; return (top + (c + (d - c) * u - top) * v) / 255;
}
const fbm = (x, y) => (vn(x, y) * 0.5 + vn(x * 2.1, y * 2.1) * 0.3 + vn(x * 4.3, y * 4.3) * 0.2);
// fire colours: dark red → red → orange → yellow → white-hot
const LUT = new Uint8Array(256 * 3); {
  const st = [[0, 50, 0, 0], [0.28, 160, 18, 0], [0.5, 235, 80, 0], [0.72, 255, 150, 20], [0.88, 255, 210, 90], [1, 255, 250, 225]];
  for (let i = 0; i < 256; i++) { const t = i / 255; let k = 0; while (k < st.length - 2 && t > st[k + 1][0]) k++;
    const [t0, r0, g0, b0] = st[k], [t1, r1, g1, b1] = st[k + 1], f = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
    LUT[i * 3] = r0 + (r1 - r0) * f; LUT[i * 3 + 1] = g0 + (g1 - g0) * f; LUT[i * 3 + 2] = b0 + (b1 - b0) * f; } }
const NB = 48, BUCK = new Float32Array(NB);
function nearAct(a) {   // how busy the subsystems wired in this direction are
  let best = 0;
  for (const k in ACT) { if (nodeAngle[k] === undefined) continue; let d = Math.abs(a - nodeAngle[k]); d = Math.min(d, Math.PI * 2 - d); best = Math.max(best, ACT[k].level * Math.max(0, 1 - d / 0.5)); }
  return best;
}
const EMBERS = Array.from({ length: 34 }, () => ({ x: 0, y: 999, v: 0, life: 0 }));
let ft = 0, slitW = 10, gx = 0, gy = 0, fsize = "";
function flameStep() {
  if (EYE !== "flame") return;
  const r = FC.getBoundingClientRect(); if (!r.width) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5), key = `${r.width}x${r.height}@${dpr}`;
  if (key !== fsize) { FC.width = Math.round(r.width * dpr); FC.height = Math.round(r.height * dpr); fsize = key; }
  const sc = FC.width / 460; ft += 0.083;
  const demo = /[?&]demo=1/.test(location.search);   // ?demo=1: preview the eye as if the AI were writing
  const busy = demo || $("#eye").classList.contains("busy"), writing = demo || rainOn, heat = busy ? 1 : 0.7;
  gx += ((gaze[0] * 0.9) - gx) * 0.12; gy += ((gaze[1] * 0.4) - gy) * 0.12;
  for (let b = 0; b < NB; b++) BUCK[b] = nearAct((b / NB) * Math.PI * 2 - Math.PI);
  // the fire field
  const t = ft;
  for (let j = 0, p = 0; j < GH; j++) {
    const y = (j - GH / 2) * 2 + 1;
    for (let i = 0; i < GW; i++, p += 4) {
      const x = (i - GW / 2) * 2 + 1, xn = x / FW, yn = y / (FH * (1 - 0.18 * xn * xn)), e = Math.sqrt(xn * xn + yn * yn);
      let I = 0, A = 0;
      if (e < 0.985) {   // inside: churning fire streaming out from the pupil, white-hot near it
        const dx = x - gx, dy = (y - gy) * 2.3, rr = Math.sqrt(dx * dx + dy * dy), a = Math.abs(Math.atan2(dy, dx));
        const n = fbm(a * 3.4 + vn(rr * 0.03, t * 0.2) * 1.5, rr * 0.05 - t * 1.1), n2 = vn(x * 0.05 + t * 0.4, y * 0.07 - t * 0.6);
        I = 0.3 + 0.85 * Math.exp(-rr / 62) + (n - 0.5) * 0.8 + (n2 - 0.5) * 0.3;
        // the cat's pupil: a dark slit that fades into the fire, hottest at its edge
        const pw = slitW * Math.max(0, 1 - ((y - gy) / (FH * 1.05)) ** 2) + 0.01, pd = Math.abs(x - gx) / pw;
        if (pd < 2.4) { const k = Math.min(1, Math.max(0, (pd - 0.55) / 1.1)); I = I * k * k + Math.exp(-((pd - 1.15) ** 2) * 2.5) * 0.45 * k; }
        const rim = Math.min(1, Math.max(0, (e - 0.8) / 0.185)); I = I * (1 - rim * rim) + (0.95 + (n2 - 0.5) * 0.4) * rim * rim;   // blend into the flames
        A = 1;
      } else if (e < 2.6) {   // outside: flames licking up off the rim, higher toward busy things
        const dist = (e - 1) * Math.sqrt(x * x + y * y) / e;
        const act = BUCK[Math.min(NB - 1, Math.floor(((Math.atan2(y, x) + Math.PI) / (Math.PI * 2)) * NB))];
        const n = fbm(x * 0.05, y * 0.018 + t * 1.4), n2 = vn(x * 0.1, y * 0.05 + t * 2.4);
        const reach = (10 + 95 * n * n * n + 14 * n2) * (0.4 + (0.95 - 0.5 * Math.abs(x) / 230) * Math.min(1, Math.max(0, (18 - y) / 40))) * heat * (1 + act * 1.4);
        I = (1 - dist / reach) * (0.75 + 0.5 * n2);
        if (I > 0) A = Math.min(1, I * 1.7) * Math.min(1, (230 - Math.abs(x)) / 34, (150 + y) / 24);   // fade out before the edges
      }
      if (A <= 0) { PIX[p + 3] = 0; continue; }
      const c = Math.max(0, Math.min(255, (I * 205) | 0)) * 3;
      PIX[p] = LUT[c]; PIX[p + 1] = LUT[c + 1]; PIX[p + 2] = LUT[c + 2]; PIX[p + 3] = A * 255;
    }
  }
  ox.putImageData(IMG, 0, 0);
  fx.setTransform(sc, 0, 0, sc, FC.width / 2, FC.height / 2);
  fx.clearRect(-230, -150, 460, 300);
  let g = fx.createRadialGradient(0, 0, 30, 0, 0, 230);
  g.addColorStop(0, `rgba(255,90,10,${0.28 * heat})`); g.addColorStop(0.6, `rgba(140,20,0,${0.1 * heat})`); g.addColorStop(1, "rgba(60,0,0,0)");
  fx.fillStyle = g; fx.fillRect(-230, -150, 460, 300);
  fx.imageSmoothingEnabled = true; fx.imageSmoothingQuality = "high";
  fx.drawImage(OFF, -230, -150, 460, 300);
  fx.globalCompositeOperation = "lighter"; fx.globalAlpha = 0.28;   // bloom
  fx.drawImage(OFF, -242, -158, 484, 316);
  fx.globalAlpha = 1;
  fx.fillStyle = "rgba(255,180,70,.9)";   // sparks
  for (const E of EMBERS) {
    if (E.life <= 0) { E.x = (Math.random() - 0.5) * FW * 1.6; E.y = -FH * 0.6 - Math.random() * 30; E.v = 1 + Math.random() * 2 * heat; E.life = 15 + Math.random() * 25; }
    E.y -= E.v * 2; E.x += Math.sin(ft * 2 + E.y * 0.05) * 0.9; E.life--;
    if (E.life > 0 && E.y > -150) { fx.globalAlpha = Math.min(1, E.life / 15); fx.fillRect(E.x, E.y, 1.5, 1.5); }
  }
  fx.globalAlpha = 1; fx.globalCompositeOperation = "source-over";
  // the slit (drawn in the fire above): long and thin, breathing a little
  slitW = 10 + Math.sin(ft * 1.3) * 0.8;
  fx.fillStyle = "rgba(255,190,90,.9)"; fx.font = "600 15px ui-monospace, monospace"; fx.textAlign = "center";
  fx.fillText(`${$("#pupilText").textContent} ${$("#pupilSub").textContent}`, 0, 140);
}

// ── more eyes, in the theme's colours ────────────────────────────────────
// Each style draws in the same box as the rumb eye (-230..230 × -150..150),
// with its corners at ±200 so the wires still meet it. They share one light
// ~12 fps loop and read the same state: load, what is busy and where.
const hexA = (h, a) => { h = (h || "#888").trim(); if (h[0] !== "#") return h; if (h.length === 4) h = "#" + [...h.slice(1)].map((c) => c + c).join("");
  const n = parseInt(h.slice(1, 7), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
function actAt(a) {   // the busiest subsystem wired in this direction: {level, state}
  let best = { level: 0, state: "" };
  for (const k in ACT) { if (nodeAngle[k] === undefined) continue; let d = Math.abs(a - nodeAngle[k]); d = Math.min(d, Math.PI * 2 - d);
    const l = ACT[k].level * Math.max(0, 1 - d / 0.5); if (l > best.level) best = { level: l, state: ACT[k].state }; }
  return best;
}
const stateCol = (st, C) => (st === "bad" ? C.red : st === "warn" ? C.warn : C.acc);
function lid(c, C, a = 0.7) {   // the rumb eye's outline, corners at ±200
  c.beginPath(); c.moveTo(-200, 0); c.quadraticCurveTo(0, -243, 200, 0); c.quadraticCurveTo(0, 200, -200, 0); c.closePath();
  c.strokeStyle = hexA(C.mut, a); c.lineWidth = 1.2; c.stroke();
}
const lidY = (x) => [-121.5 * (1 - (x / 200) ** 2), 100 * (1 - (x / 200) ** 2)];
const E = { ro: 50, egx: 0, egy: 0 };

// The four eyes below share one drawing language with the rumb eye: line
// work at two weights, flat fills, the accent colour used sparingly, no glow.
// Every part of an eye is centred on one point, and the whole iris moves
// together when it looks toward something.
const LW = 1.2, LW2 = 0.8;
function irisAt(c, S, k = 0.45) { c.save(); clipLid(c); c.translate(E.egx * k, E.egy * k); }
function clipLid(c) { c.beginPath(); c.moveTo(-200, 0); c.quadraticCurveTo(0, -243, 200, 0); c.quadraticCurveTo(0, 200, -200, 0); c.closePath(); c.clip(); }
function lidLine(c, C) { c.beginPath(); c.moveTo(-200, 0); c.quadraticCurveTo(0, -243, 200, 0); c.quadraticCurveTo(0, 200, -200, 0); c.closePath();
  c.strokeStyle = C.acc; c.lineWidth = LW; c.stroke(); for (const x of [-200, 200]) { c.fillStyle = C.acc; c.beginPath(); c.arc(x, 0, 2.5, 0, 7); c.fill(); } }
const ring = (c, r, col, w = LW2, dash) => { c.save(); if (dash) c.setLineDash(dash); c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke(); c.restore(); };

// aperture: a lens; the blades close as the machine works harder, and the
// f-stop marker on the barrel turns with them
const FSTOPS = ["1.4", "2", "2.8", "4", "5.6", "8", "11", "16"];
function eyeAperture(c, S) {
  const C = S.C, R = 66;
  scleraAperture(c, S);
  irisAt(c, S, 0);   // held by its struts: it does not move
  // barrel: knurled grip, engraved f-stop scale, screws
  c.beginPath(); c.arc(0, 0, R + 30, 0, Math.PI * 2); c.fillStyle = C.bg2; c.fill();
  ring(c, R + 30, C.mut); ring(c, R + 22, C.mut); ring(c, R + 12, C.acc, LW); ring(c, R, C.acc, LW);
  c.strokeStyle = C.mut; c.lineWidth = LW2;
  for (let i = 0; i < 96; i++) { const a = i / 96 * Math.PI * 2; if (Math.sin(a) < -0.35) continue;   // knurling, below the scale
    c.beginPath(); c.moveTo(Math.cos(a) * (R + 22), Math.sin(a) * (R + 22)); c.lineTo(Math.cos(a + 0.035) * (R + 30), Math.sin(a + 0.035) * (R + 30)); c.stroke(); }
  c.font = "7px ui-monospace, monospace"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = C.mut;
  FSTOPS.forEach((f, i) => { const a = -Math.PI / 2 + (i - 3.5) * 0.17; c.save(); c.translate(Math.cos(a) * (R + 26), Math.sin(a) * (R + 26)); c.rotate(a + Math.PI / 2); c.fillText(f, 0, 0); c.restore(); });
  const load = Math.max(S.cpu / 100, S.busy ? 0.7 : 0);
  E.ro += ((40 - load * 26) - E.ro) * 0.15;
  const ma = -Math.PI / 2 + ((40 - E.ro) / 26 * 7 - 3.5) * 0.17;   // the index mark, on the stop in use
  c.fillStyle = S.busy ? C.red : C.acc; c.beginPath();
  c.moveTo(Math.cos(ma) * (R + 13), Math.sin(ma) * (R + 13)); c.lineTo(Math.cos(ma - 0.05) * (R + 20), Math.sin(ma - 0.05) * (R + 20)); c.lineTo(Math.cos(ma + 0.05) * (R + 20), Math.sin(ma + 0.05) * (R + 20)); c.fill();
  for (const a of [0.6, 2.55, 3.75, 5.7]) { const x = Math.cos(a) * (R + 6), y = Math.sin(a) * (R + 6);   // screws
    c.fillStyle = C.bg; c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill(); c.strokeStyle = C.mut; c.stroke();
    c.beginPath(); c.moveTo(x - 2 * Math.cos(a + 1), y - 2 * Math.sin(a + 1)); c.lineTo(x + 2 * Math.cos(a + 1), y + 2 * Math.sin(a + 1)); c.stroke(); }
  // glass behind the blades: its elements, a turning reticle, the sensor
  c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.fillStyle = "#000"; c.fill();
  ring(c, R * 0.62, C.mut, LW2); ring(c, R * 0.45, C.mut, LW2, [2, 3]);
  c.save(); c.rotate(S.t * (S.busy ? 0.8 : 0.2)); c.strokeStyle = C.acc; c.lineWidth = LW2;
  for (let i = 0; i < 4; i++) { c.rotate(Math.PI / 2); c.beginPath(); c.moveTo(0, -8); c.lineTo(0, -20); c.stroke(); c.beginPath(); c.arc(0, 0, 24, -Math.PI / 2 - 0.3, -Math.PI / 2 + 0.3); c.stroke(); }
  c.restore();
  c.strokeStyle = C.mut; c.lineWidth = LW2; c.strokeRect(-5, -5, 10, 10);
  // blades, each overlapping the next, with its pivot pin
  const N = 7, rot = (40 - E.ro) * 0.06;
  c.save(); c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.clip();
  for (let i = 0; i < N; i++) {
    const a0 = rot + i * 2 * Math.PI / N, a1 = a0 + 2 * Math.PI / N, p0 = [E.ro * Math.cos(a0), E.ro * Math.sin(a0)], p1 = [E.ro * Math.cos(a1), E.ro * Math.sin(a1)];
    const far = (a) => [Math.cos(a) * R * 1.5, Math.sin(a) * R * 1.5];
    c.beginPath(); c.moveTo(...p0); c.lineTo(...p1); c.lineTo(...far(a1 + 1.15)); c.lineTo(...far(a0 + 1.15)); c.closePath();
    c.fillStyle = i % 2 ? C.sel : C.bg2; c.fill(); c.strokeStyle = C.mut; c.lineWidth = LW2; c.stroke();
    c.strokeStyle = C.acc; c.lineWidth = LW; c.beginPath(); c.moveTo(...p0); c.lineTo(...p1); c.stroke();   // its edge round the opening
    const pa = a0 + 0.55, px = Math.cos(pa) * (R - 9), py = Math.sin(pa) * (R - 9);
    c.fillStyle = C.bg; c.beginPath(); c.arc(px, py, 2.2, 0, 7); c.fill(); c.strokeStyle = C.acc; c.lineWidth = LW2; c.stroke();
  }
  c.restore();
  c.beginPath(); c.arc(0, 0, 2.5, 0, 7); c.fillStyle = S.busy ? C.red : C.acc; c.fill();
  c.textBaseline = "alphabetic";
  c.restore(); lidLine(c, C);
}

// radar: a sweeping scope; each subsystem is a mark in its direction,
// nearer the middle the busier it is
function eyeRadar(c, S) {
  const C = S.C, R = 88;
  scleraRadar(c, S);
  irisAt(c, S, 0);
  ring(c, R, C.acc, LW);
  for (const r of [22, 44, 66]) ring(c, r, C.mut, LW2, [2, 4]);
  c.strokeStyle = C.mut; c.lineWidth = LW2; c.beginPath(); c.moveTo(-R, 0); c.lineTo(R, 0); c.moveTo(0, -R); c.lineTo(0, R); c.stroke();
  E.sw = ((E.sw || 0) + (S.busy ? 0.24 : 0.1)) % (Math.PI * 2);
  [[0, 1], [0.07, 0.35], [0.14, 0.18], [0.21, 0.08]].forEach(([d, a]) => {
    c.globalAlpha = a; c.strokeStyle = C.acc; c.lineWidth = d ? LW2 : LW;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(E.sw - d) * R, Math.sin(E.sw - d) * R); c.stroke(); });
  c.globalAlpha = 1;
  // the middle: a dial turning against the sweep, a pulse rippling out, ranges
  c.save(); c.rotate(-E.sw * 0.5); c.strokeStyle = C.mut; c.lineWidth = LW2;
  for (let i = 0; i < 12; i++) { c.rotate(Math.PI / 6); c.beginPath(); c.moveTo(0, -11); c.lineTo(0, i % 3 ? -14 : -17); c.stroke(); }
  c.restore(); ring(c, 11, C.mut);
  E.pu = ((E.pu || 0) + (S.busy ? 0.09 : 0.04)) % 1;
  c.globalAlpha = 1 - E.pu; ring(c, 11 + E.pu * 55, C.acc); c.globalAlpha = 1;
  c.font = "6.5px ui-monospace, monospace"; c.fillStyle = C.mut; c.textAlign = "left"; c.textBaseline = "middle";
  [22, 44, 66].forEach((r, i) => c.fillText(String((i + 1) * 25), 3, -r - 4));
  c.font = "8px ui-monospace, monospace";
  for (const k in ACT) {
    if (nodeAngle[k] === undefined) continue;
    const a = nodeAngle[k], lv = ACT[k].level, r = 76 - lv * 46, x = Math.cos(a) * r, y = Math.sin(a) * r;
    const since = ((E.sw - a) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2), lit = since < 1.2;
    const col = stateCol(ACT[k].state, C);
    if (lit) { c.fillStyle = col; c.fillRect(x - 2.5, y - 2.5, 5, 5); } else { c.strokeStyle = C.mut; c.lineWidth = LW2; c.strokeRect(x - 2.5, y - 2.5, 5, 5); }
    c.fillStyle = lit ? C.fg : C.mut; c.textAlign = x < 0 ? "right" : "left"; c.fillText(k, x + (x < 0 ? -7 : 7), y);
  }
  c.textBaseline = "alphabetic";
  c.restore(); lidLine(c, C);
}

// void: a black hole drawn like a diagram; its disk turns (faster when busy)
function eyeVoid(c, S) {
  const C = S.C, tilt = 0.22, spin = S.busy ? 2.5 : 1;
  scleraVoid(c, S);
  irisAt(c, S, 0.2);
  E.vt = (E.vt || 0) + 0.083 * spin;
  const disk = (front) => {
    [[48, C.acc, [1, 4]], [64, C.acc, [2, 5]], [82, C.mut, [1, 5]], [102, C.mut, [3, 7]], [124, C.mut, [1, 8]]].forEach(([rx, col, dash], i) => {
      c.save(); c.setLineDash(dash); c.lineDashOffset = -E.vt * 40 * (48 / rx) ** 1.5; c.strokeStyle = col; c.lineWidth = i < 2 ? LW : LW2;
      c.beginPath(); c.ellipse(0, 0, rx, rx * tilt, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2); c.stroke(); c.restore(); });
  };
  disk(false);
  c.strokeStyle = C.mut; c.lineWidth = LW2; c.beginPath(); c.ellipse(0, 0, 40, 38, 0, Math.PI, Math.PI * 2); c.stroke();   // the far side, bent over the top
  c.beginPath(); c.arc(0, 0, 30, 0, Math.PI * 2); c.fillStyle = "#000"; c.fill();
  // the middle: a layered photon ring and an inner ring turning with the disk
  [[30, C.acc, LW, null], [33, C.acc, LW2, [6, 3]], [36, C.mut, LW2, [1, 3]], [21, C.acc, LW2, [2, 5]], [13, C.mut, LW, [1, 4]]].forEach(([r, col, w, dash], i) => {
    c.save(); c.rotate(E.vt * (i % 2 ? -0.6 : 0.9) / (r / 20)); ring(c, r, col, w, dash); c.restore(); });
  c.beginPath(); c.arc(Math.cos(E.vt * 2) * 20, Math.sin(E.vt * 2) * 20, 1.6, 0, 7); c.fillStyle = C.acc; c.fill();
  disk(true);
  c.restore(); lidLine(c, C);
}

// ascii: the eye in terminal characters; lines slip while the AI writes
const RAMP = " .:-=+*#%@";
function eyeAscii(c, S) {
  const C = S.C, cw = 6.6, ch = 10, cols = 60, rows = 27;
  c.font = "10.5px ui-monospace, monospace"; c.textAlign = "center"; c.textBaseline = "middle";
  const ix = E.egx * 0.45, iy = E.egy * 0.45;
  if (!E.shift || Math.random() < 0.3) E.shift = Array.from({ length: rows }, () => (S.writing && Math.random() < 0.12 ? (Math.random() < 0.5 ? -1 : 1) : 0));
  let cur = "";
  for (let j = 0; j < rows; j++) {
    const y = (j - (rows - 1) / 2) * ch;
    for (let i = 0; i < cols; i++) {
      const x = (i - (cols - 1) / 2) * cw, [top, bot] = lidY(x);
      const jt = Math.round(top / ch + (rows - 1) / 2), jb = Math.round(bot / ch + (rows - 1) / 2);
      if (j < jt || j > jb) continue;
      let t = "", col = C.mut;
      if (j === jt || j === jb) { const up = j === jt, slope = (up ? 243 : -200) * x / 40000;
        t = Math.abs(slope) * cw / ch < 0.45 ? (up ? "_" : "-") : slope > 0 ? "\\" : "/"; col = C.acc; }
      else { const dx = x - ix, dy = (y - iy) * 1.1, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        if (r < 27) t = "";
        else if (r < 32) { t = "@"; col = C.fg; }
        else if (r < 74) { const v = 0.5 + 0.5 * Math.sin(a * 12) * Math.cos(r * 0.2 - S.t * 1.5); t = RAMP[Math.min(9, 2 + ((v * 8) | 0))]; col = r > 68 ? C.fg : C.acc; }
        else t = (i + j) % 4 ? "" : "."; }
      if (!t) continue;
      if (col !== cur) { c.fillStyle = col; cur = col; }
      c.fillText(t, x + E.shift[j] * cw, y);
    }
  }
  // the pupil: a spinner and the load
  c.fillStyle = C.fg2; c.fillText("|/-\\"[Math.floor(S.t * (S.busy ? 8 : 3)) % 4], ix, iy - ch);
  c.fillText(`${Math.round(S.cpu)}%`, ix, iy);
  c.fillStyle = C.mut; c.fillText(S.writing ? "write" : S.busy ? "busy" : "idle", ix, iy + ch);
  c.textBaseline = "alphabetic";
}

// circuit: the iris is a circuit board; data runs in along the traces from
// busy subsystems to the chip in the middle
const TRACES = Array.from({ length: 24 }, (_, i) => {
  const a = (i / 24) * Math.PI * 2 + Math.PI / 24, r1 = 52 + (i % 3) * 10, a2 = a + (i % 2 ? 1 : -1) * 0.2, r3 = 96 + (i % 2) * 8;
  const pts = [[Math.cos(a) * 40, Math.sin(a) * 40], [Math.cos(a) * r1, Math.sin(a) * r1], [Math.cos(a2) * (r1 + 12), Math.sin(a2) * (r1 + 12)], [Math.cos(a2) * r3, Math.sin(a2) * r3]];
  let L = 0; const seg = pts.slice(1).map((p, k) => { const l = Math.hypot(p[0] - pts[k][0], p[1] - pts[k][1]); L += l; return l; });
  return { a, pts, seg, L, packets: [] };
});
function tracePoint(T, d) { for (let k = 0; k < T.seg.length; k++) { if (d <= T.seg[k]) { const f = d / T.seg[k], p = T.pts[k], q = T.pts[k + 1]; return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]; } d -= T.seg[k]; } return T.pts[T.pts.length - 1]; }
function eyeCircuit(c, S) {
  const C = S.C;
  scleraCircuit(c, S);
  irisAt(c, S, 0.3);
  c.lineJoin = "miter"; c.lineCap = "square";
  for (const T of TRACES) {
    const st = actAt(T.a), on = st.level > 0.15;
    c.strokeStyle = on ? stateCol(st.state, C) : C.mut; c.lineWidth = LW2;
    c.beginPath(); T.pts.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
    const [ex, ey] = T.pts[3]; c.fillStyle = C.bg; c.fillRect(ex - 2.5, ey - 2.5, 5, 5); c.strokeRect(ex - 2.5, ey - 2.5, 5, 5);
    if (on && Math.random() < st.level * 0.12) T.packets.push({ d: T.L });
    c.strokeStyle = stateCol(st.state, C); c.lineWidth = 2;
    for (const P of T.packets) { P.d -= 6; const p = tracePoint(T, Math.max(0, P.d)), q = tracePoint(T, Math.max(0, P.d + 6));
      c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke(); }
    T.packets = T.packets.filter((P) => P.d > 0);
  }
  const s = 28;
  c.strokeStyle = C.mut; c.lineWidth = LW2;
  for (let k = -2; k <= 2; k++) { const p = k * 10; c.beginPath(); c.moveTo(p, -s); c.lineTo(p, -s - 5); c.moveTo(p, s); c.lineTo(p, s + 5); c.moveTo(-s, p); c.lineTo(-s - 5, p); c.moveTo(s, p); c.lineTo(s + 5, p); c.stroke(); }
  c.fillStyle = C.bg; c.fillRect(-s, -s, s * 2, s * 2); c.strokeStyle = C.acc; c.lineWidth = LW; c.strokeRect(-s, -s, s * 2, s * 2);
  // the die: a cell per processor thread, filled to its load
  const cores = (LAST?.cpu?.cores || []).slice(0, 16), n = cores.length || 8, cols = n > 8 ? 4 : n > 4 ? 4 : 2, rows = Math.ceil(n / cols), cwid = 40 / cols, chgt = 32 / rows;
  for (let k = 0; k < n; k++) {
    const x = -20 + (k % cols) * cwid, y = -18 + Math.floor(k / cols) * chgt, v = (cores[k] ?? (S.demo ? 50 + 40 * Math.sin(S.t + k) : 0)) / 100;
    c.strokeStyle = C.mut; c.lineWidth = LW2; c.strokeRect(x + 1, y + 1, cwid - 2, chgt - 2);
    c.fillStyle = v > 0.85 ? C.warn : C.acc; c.fillRect(x + 2, y + 1 + (chgt - 3) * (1 - v), cwid - 4, (chgt - 3) * v);
  }
  c.font = "6px ui-monospace, monospace"; c.fillStyle = C.mut; c.textAlign = "center"; c.fillText("M-01", 0, 22);
  c.fillStyle = C.mut; c.fillRect(-s + 4, -s + 4, 3, 3);
  c.restore(); lidLine(c, C);
}

// what fills the eye between its centre piece and the lid (it stays still
// while the centre looks around)
const inLid = (x, y) => Math.abs(x) < 200 && y > lidY(x)[0] && y < lidY(x)[1];
function rayToLid(a, from) { let d = from; while (d < 260 && inLid(Math.cos(a) * d, Math.sin(a) * d)) d += 2; return d - 2; }
function seeded(n) { let s = n >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hatch(c, C, step, keepR) {   // diagonal plating lines, outside a circle
  c.save(); c.beginPath(); c.rect(-230, -150, 460, 300); c.arc(0, 0, keepR, 0, Math.PI * 2, true); c.clip("evenodd");
  c.strokeStyle = C.sel; c.lineWidth = LW2; c.beginPath();
  for (let k = -400; k < 400; k += step) { c.moveTo(k - 150, -150); c.lineTo(k + 150, 150); } c.stroke(); c.restore();
}
const STRUTS = Array.from({ length: 10 }, (_, i) => { const a = (i + 0.5) / 10 * Math.PI * 2; return { a, d: rayToLid(a, 100) }; });
function scleraAperture(c, S) {
  const C = S.C; c.save(); clipLid(c);
  hatch(c, C, 7, 112);
  c.fillStyle = C.mut;   // rivets along the lid
  for (let x = -176; x <= 176; x += 16) { const [t, b] = lidY(x); for (const y of [t + 8, b - 8]) { c.beginPath(); c.arc(x, y, 1.3, 0, 7); c.fill(); } }
  const ext = Math.max(S.cpu / 100, S.busy ? 0.7 : 0) * 8;
  for (const T of STRUTS) {   // hydraulic struts holding the lens
    const ca = Math.cos(T.a), sa = Math.sin(T.a), at = (d, o = 0) => [ca * d - sa * o, sa * d + ca * o];
    const end = T.d - 6, cyl0 = Math.max(104, end - 30 + ext);
    if (end < 112) continue;
    c.strokeStyle = C.mut; c.lineWidth = LW; c.beginPath(); c.moveTo(...at(100)); c.lineTo(...at(cyl0)); c.stroke();
    c.fillStyle = C.bg2; c.beginPath(); c.moveTo(...at(cyl0, -4)); c.lineTo(...at(end, -4)); c.lineTo(...at(end, 4)); c.lineTo(...at(cyl0, 4)); c.closePath(); c.fill();
    c.strokeStyle = C.mut; c.lineWidth = LW2; c.stroke();
    for (const d of [100, end]) { const [x, y] = at(d); c.fillStyle = C.bg; c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill(); c.strokeStyle = C.acc; c.stroke(); }
  }
  c.restore();
}
function scleraRadar(c, S) {
  const C = S.C, R = 88; c.save(); clipLid(c);
  c.fillStyle = C.mut;
  for (let x = -192; x <= 192; x += 12) for (let y = -120; y <= 120; y += 12) if (x * x + y * y > (R + 16) ** 2) c.fillRect(x - 0.6, y - 0.6, 1.2, 1.2);
  c.save(); c.setLineDash([1, 4]); c.strokeStyle = C.mut; c.lineWidth = LW2;
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, d = rayToLid(a, R); if (d <= R + 14) continue;
    c.beginPath(); c.moveTo(Math.cos(a) * (R + 14), Math.sin(a) * (R + 14)); c.lineTo(Math.cos(a) * d, Math.sin(a) * d); c.stroke(); }
  c.restore();
  c.strokeStyle = C.mut; c.lineWidth = LW2;
  for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2, l = i % 6 ? 3 : 6; c.beginPath(); c.moveTo(Math.cos(a) * R, Math.sin(a) * R); c.lineTo(Math.cos(a) * (R + l), Math.sin(a) * (R + l)); c.stroke(); }
  c.font = "7px ui-monospace, monospace"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = C.mut;
  [["000", -Math.PI / 2], ["090", 0], ["180", Math.PI / 2], ["270", Math.PI]].forEach(([t, a]) => c.fillText(t, Math.cos(a) * (R + 24), Math.sin(a) * (R + 13)));
  c.textBaseline = "alphabetic"; c.restore();
}
function scleraVoid(c, S) {
  const C = S.C, k = (S.busy ? 1300 : 900) + Math.sin(S.t) * 60; c.save(); clipLid(c);
  const warp = (x, y) => { const r = Math.hypot(x, y) + 1, d = Math.min(r - 4, k / r); return [x - (x / r) * d, y - (y / r) * d]; };
  c.strokeStyle = C.sel; c.lineWidth = LW2;
  for (let gx = -192; gx <= 192; gx += 16) { c.beginPath(); for (let y = -126; y <= 126; y += 6) { const [px, py] = warp(gx, y); y === -126 ? c.moveTo(px, py) : c.lineTo(px, py); } c.stroke(); }
  for (let gy = -120; gy <= 120; gy += 16) { c.beginPath(); for (let x = -200; x <= 200; x += 6) { const [px, py] = warp(x, gy); x === -200 ? c.moveTo(px, py) : c.lineTo(px, py); } c.stroke(); }
  c.restore();
}
const BOARD = (() => {   // the rest of the circuit board, laid out once
  const rnd = seeded(7), parts = [], vias = [], runs = [];
  for (let n = 0; parts.length < 26 && n < 600; n++) { const x = (rnd() - 0.5) * 380, y = (rnd() - 0.5) * 220;
    if (!inLid(x, y) || !inLid(x + 10, y) || !inLid(x - 10, y) || Math.hypot(x, y) < 122 || parts.some((p) => Math.abs(p.x - x) < 16 && Math.abs(p.y - y) < 12)) continue;
    parts.push({ x, y, v: rnd() < 0.5 }); }
  for (let n = 0; vias.length < 40 && n < 800; n++) { const x = (rnd() - 0.5) * 390, y = (rnd() - 0.5) * 230; if (inLid(x, y) && Math.hypot(x, y) > 116) vias.push({ x, y }); }
  for (const T of TRACES) { const [x, y] = T.pts[3], tx = x * 1.5, ok = inLid(tx, y);
    if (ok) runs.push([[x, y], [tx, y], [tx, y + (y < 0 ? -1 : 1) * 10]]); }
  return { parts, vias, runs };
})();
function scleraCircuit(c, S) {
  const C = S.C; c.save(); clipLid(c);
  hatch(c, C, 6, 150);
  c.strokeStyle = C.mut; c.lineWidth = LW2;
  for (const r of BOARD.runs) { c.beginPath(); r.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
    const [x, y] = r[2]; c.beginPath(); c.arc(x, y, 1.8, 0, 7); c.stroke(); }
  for (const v of BOARD.vias) { c.beginPath(); c.arc(v.x, v.y, 1.6, 0, 7); c.stroke(); }
  for (const p of BOARD.parts) { const w = p.v ? 4 : 9, h = p.v ? 9 : 4;
    c.fillStyle = C.bg2; c.fillRect(p.x - w / 2, p.y - h / 2, w, h); c.strokeRect(p.x - w / 2, p.y - h / 2, w, h);
    c.fillStyle = C.acc; if (p.v) { c.fillRect(p.x - 2, p.y - 4.5, 4, 1.5); c.fillRect(p.x - 2, p.y + 3, 4, 1.5); } else { c.fillRect(p.x - 4.5, p.y - 2, 1.5, 4); c.fillRect(p.x + 3, p.y - 2, 1.5, 4); } }
  c.restore();
}

const EYES = { aperture: eyeAperture, radar: eyeRadar, void: eyeVoid, ascii: eyeAscii, circuit: eyeCircuit };
let estT = 0, esize = "";
function eyeStep() {
  const draw = EYES[EYE]; if (!draw) return;
  const r = FC.getBoundingClientRect(); if (!r.width) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5), key = `${r.width}x${r.height}@${dpr}`;
  if (key !== fsize) { FC.width = Math.round(r.width * dpr); FC.height = Math.round(r.height * dpr); fsize = key; }
  const sc = FC.width / 460; estT += 0.083;
  const cs = getComputedStyle(document.documentElement), v = (k) => cs.getPropertyValue(k).trim();
  const C = { bg: v("--bg"), bg2: v("--bg2"), sel: v("--sel"), fg: v("--fg"), fg2: v("--fg2"), mut: v("--mut"), acc: v("--acc"), red: v("--red"), warn: v("--warn") };
  const demo = /[?&]demo=1/.test(location.search);
  const S = { t: estT, C, demo, busy: demo || $("#eye").classList.contains("busy"), writing: demo || rainOn, cpu: demo ? 80 : (LAST?.cpu?.total || 0) };
  E.egx += (gaze[0] - E.egx) * 0.12; E.egy += (gaze[1] - E.egy) * 0.12;
  fx.setTransform(sc, 0, 0, sc, FC.width / 2, FC.height / 2);
  fx.clearRect(-230, -150, 460, 300);
  fx.save(); draw(fx, S); fx.restore();
  fx.fillStyle = C.acc; fx.font = "600 15px ui-monospace, monospace"; fx.textAlign = "center";
  fx.fillText(`${$("#pupilText").textContent} ${$("#pupilSub").textContent}`, 0, 140);
}

// readout under the eye, like a terminal
function readout(s) {
  const lines = [`<div class="h">❯ ${esc(s.host)} :: ${esc(s.profile)} mode :: up ${up(s.uptime)}</div>`,
    ...s.activity.slice(0, 3).map((a) => `<div class="a">› ${esc(a)}</div>`)];
  $("#readout").innerHTML = lines.join("").replace(/<\/div>$/, "") + `<span class="cur"></span></div>`;
}

// ── wires from the eye's corners to every node ──────────────────────────
const W = {};
function wires() {
  const svg = $("#wires"), st = $("#stage").getBoundingClientRect(), eyeR = $("#eye").getBoundingClientRect();
  if (!eyeR.width || getComputedStyle(svg).display === "none") return;
  svg.setAttribute("viewBox", `0 0 ${st.width} ${st.height}`);
  const sc = eyeR.width / 460, cx = eyeR.left - st.left + 230 * sc, cy = eyeR.top - st.top + 150 * sc;
  for (const [k, , , side] of NODES) {
    const r = $("#n-" + k).getBoundingClientRect();
    const nx = side === "left" ? r.right - st.left : r.left - st.left, ny = r.top - st.top + r.height / 2;
    const ex = cx + (side === "left" ? -200 : 200) * sc, ey = cy;
    nodeAngle[k] = Math.atan2(ny - cy, nx - cx);
    const mid = ex + (nx - ex) * 0.55;
    const d = `M${ex.toFixed(1)} ${ey.toFixed(1)} L${mid.toFixed(1)} ${(ey + (ny - ey) * 0.15).toFixed(1)} L${mid.toFixed(1)} ${ny.toFixed(1)} L${nx.toFixed(1)} ${ny.toFixed(1)}`;
    const w = (W[k] ||= { base: el("path", { class: "base" }, svg), pulse: el("path", {}, svg), dot: el("circle", { r: 3 }, svg) });
    if (w.d !== d) { w.base.setAttribute("d", d); w.pulse.setAttribute("d", d); w.dot.setAttribute("cx", nx); w.dot.setAttribute("cy", ny); w.d = d; }
    const a = ACT[k] || { level: 0, state: "" }, live = a.level > 0.02;
    w.pulse.setAttribute("class", "pulse " + (a.state === "bad" ? "bad" : a.state === "warn" ? "warn" : ""));
    w.pulse.style.display = live ? "" : "none";
    w.speed = (side === "left" ? 1 : -1) * (2 + a.level * 16);   // px per frame, toward the eye or out of it
    w.pulse.style.opacity = (0.4 + a.level * 0.6).toFixed(2);
    w.dot.setAttribute("class", "dot" + (live ? " on" : ""));
  }
}
addEventListener("resize", wires);

// ── warnings, jobs, files, events ───────────────────────────────────────
function warnings(s) {
  $("#warnings").innerHTML = s.warnings.map((w) => `<div class="warn">${esc(w.text)} <button class="danger" data-stopall>■ stop everything</button></div>`).join("");
  const b = s.battery, p = $("#power");
  p.textContent = b ? (b.on_battery ? `battery ${b.percent}%` : "") : ""; p.className = "pill" + (b?.on_battery ? " batt" : "");
}
async function refreshJobs() {
  const js = await api("/api/jobs");
  $("#jobCount").textContent = `${js.filter((j) => j.state === "running").length} running · ${js.length} total`;
  $("#jobs").innerHTML = js.slice(0, 40).map((j) => `
    <div class="job"><div class="head"><span class="state ${j.state}">${j.state}</span><b>${esc(j.type)}</b> <span>${esc(j.file)}</span>
      <span class="grow"></span>${["queued", "running", "paused"].includes(j.state) ? `<button data-cancel="${j.id}">cancel</button>` : ""}</div>
      ${j.prompt ? `<div class="dim">“${esc(j.prompt)}” · ${esc(j.engine)}</div>` : ""}
      <div class="step">${esc(j.step || "")}</div>
      ${["running", "paused"].includes(j.state) && j.progress ? `<div class="bar"><i style="width:${j.progress}%"></i></div>` : ""}
      ${(j.outputs || []).length ? `<div class="outs">${j.outputs.map((o) => `<a href="#" data-dl="${esc(o)}">${esc(o)}</a>`).join("")}</div>` : ""}
    </div>`).join("") || `<p class="dim">No jobs yet. Drop footage in, then transcribe or edit it here.</p>`;
}
async function refreshFiles() {
  const fs = await api("/api/files");
  const sel = $("#jobFile"), cur = sel.value;
  sel.innerHTML = fs.filter((f) => f.kind === "footage").map((f) => `<option>${esc(f.name)}</option>`).join("") || "<option value=''>no footage yet</option>";
  if (cur) sel.value = cur;
  $("#files").innerHTML = fs.slice(0, 60).map((f) => `<div class="file"><span class="kind">${f.kind}</span><span>${esc(f.name)}</span><span class="dim">${size(f.size)}</span><a href="#" data-dl="${esc(f.name)}">get</a></div>`).join("");
}
let since = 0;
async function refreshEvents() {
  const ev = await api("/api/events?since=" + since);
  if (!ev.length) return;
  since = ev[ev.length - 1].t;
  const box = $("#events");
  // [UFW BLOCK] lines are the firewall doing its job (mostly the router's own
  // broadcasts); they drowned out everything else
  const shown = ev.filter((e) => !String(e.text).startsWith("[UFW BLOCK]"));
  box.insertAdjacentHTML("afterbegin", shown.reverse().map((e) => `<div class="ev ${e.level}" title="${esc(e.text)}"><span class="t">${hhmm(e.t)}</span><span class="s">${esc(e.source)}</span><span class="x">${esc(e.text)}</span></div>`).join(""));
  while (box.children.length > 250) box.lastChild.remove();
}
async function download(name) {
  const r = await fetch(cfg.base + "/files/" + encodeURIComponent(name), { headers: { Authorization: "Bearer " + cfg.token } });
  const a = document.createElement("a"); a.href = URL.createObjectURL(await r.blob()); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function upload(files) {
  for (const f of files) {
    const row = document.createElement("div"); row.className = "up"; row.textContent = `↑ ${f.name} 0%`; $("#uploads").prepend(row);
    const x = new XMLHttpRequest();
    x.open("POST", cfg.base + "/api/upload?name=" + encodeURIComponent(f.name));
    x.setRequestHeader("Authorization", "Bearer " + cfg.token);
    x.upload.onprogress = (e) => { row.textContent = `↑ ${f.name} ${Math.round(e.loaded / e.total * 100)}%`; };
    x.onload = () => { row.textContent = x.status === 200 ? `✓ ${f.name}` : `✗ ${f.name}: ${x.responseText}`; refreshFiles(); };
    x.onerror = () => { row.textContent = `✗ ${f.name}: connection lost`; };
    x.send(f);
  }
}
function flash(text) { const d = document.createElement("div"); d.className = "warn"; d.textContent = text; $("#warnings").prepend(d); setTimeout(() => d.remove(), 8000); }

// ── confirm dialog, model switching ─────────────────────────────────────
function ask(text, yes = "yes") {
  return new Promise((res) => {
    const d = $("#confirm"); $("#confirmText").textContent = text; $("#confirmYes").textContent = yes;
    d.onclose = () => res(d.returnValue === "yes"); d.returnValue = ""; d.showModal();
  });
}
async function useModel(m) {
  let r = await post("/api/ai/use", { model: m });
  if (r.needs_confirm) {
    const ok = await ask(`The ${MODEL_NAME[r.loaded] || r.loaded} is loaded${r.busy ? " and BUSY answering right now (that answer will be cut off)" : ""}. Stop it and load the ${MODEL_NAME[m]}? Only one fits in memory at a time.`, "yes, switch");
    if (!ok) return false;
    r = await post("/api/ai/use", { model: m, confirm: true });
  }
  return true;
}
// ── restart: the machine reboots; the page says "restarting", not "offline"
let last = null;
const RKEY = "monarch.restart";
const rstate = () => { try { return JSON.parse(localStorage.getItem(RKEY) || "null"); } catch { return null; } };
const rset = (v) => v ? localStorage.setItem(RKEY, JSON.stringify(v)) : localStorage.removeItem(RKEY);
function restartNote() {
  const m = $("#restartMode").value, def = last?.ai?.default, name = MODEL_NAME[def] || def;
  $("#restartNote").textContent = m === "server"
    ? `Back by itself: this dashboard, Link, ssh, and the local AI${name ? " with the " + name : ""}. Remote desktop waits until someone signs in at the machine. Running jobs carry on afterwards; an AI answer being written is cut off.`
    : "Back by itself: this dashboard, Link and ssh. In laptop mode the local AI waits until you start it. Running jobs carry on afterwards.";
}
async function restartMachine() {
  const d = $("#restartDlg");
  $("#restartMode").value = last?.next_profile || last?.profile || "server"; restartNote();
  d.returnValue = ""; d.showModal();
  const ok = await new Promise((res) => { d.onclose = () => res(d.returnValue === "yes"); });
  if (!ok) return;
  const mode = $("#restartMode").value;
  const r = await post("/api/restart", { mode, confirm: true });
  if (r.error) { flash("Restart refused: " + r.error); return; }
  rset({ at: Date.now(), mode }); tick();
}
function restarting(s) {
  // the engine says so for a few seconds before it goes down; every open page
  // remembers it, so it keeps saying "restarting" while the machine is off
  let r = rstate();
  if (s?.restarting && !r) { r = { at: Date.now() - (Date.now() / 1000 - s.restarting.at) * 1000, mode: s.restarting.mode, off: !!s.restarting.off }; rset(r); }
  if (!r) return null;
  const gone = (Date.now() - r.at) / 1000;
  if (s && !s.restarting) {
    if (s.uptime < gone) flash(r.off ? "The machine is back on, in maintenance: ⚒ maintenance › end maintenance when you are done." : `Back up after ${Math.round(gone)} s, in ${s.profile} mode.`);
    rset(null); return null;   // came back (or the restart was refused: see live events)
  }
  if (gone > 900 && !r.off) { rset(null); return null; }
  return { ...r, gone };
}
function showRestarting(r) {
  const t = Math.round(r.gone), mmss = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
  if (r.off) {
    const h = Math.floor(t / 3600), since = h ? `${h}h ${Math.floor(t % 3600 / 60)}m` : mmss;
    $("#live").className = "live wait"; $("#live").textContent = `⏻ off for maintenance ${since}`;
    document.body.classList.add("restarting");
    $("#readout").innerHTML = `<div class="h">❯ off for maintenance :: ${since}</div><div class="a">› ${t < 10 ? "shutting down" : "powered off; turn it on with its power button. It starts in maintenance"}<span class="cur"></span></div>`;
    return;
  }
  $("#live").className = "live wait"; $("#live").textContent = `⟳ restarting ${mmss}`;
  document.body.classList.add("restarting");
  $("#readout").innerHTML = `<div class="h">❯ restarting into ${esc(r.mode)} mode :: ${mmss}</div><div class="a">› ${t < 8 ? "shutting down" : t < 150 ? "starting up; usually back in 1–2 minutes" : "taking longer than usual; it may be waiting at the boot screen"}<span class="cur"></span></div>`;
}

async function stopAll() {
  if (await ask("Stop the AI and every job now? Finished transcript pieces stay on disk.", "stop everything")) { await post("/api/stop-all"); refreshJobs(); }
}

// ── wiring ──────────────────────────────────────────────────────────────
document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-svc],[data-cancel],[data-dl],[data-stopall],[data-model],[data-aidone],[data-favor]"); if (!t) return;
  e.preventDefault();
  try {
    if (t.dataset.model) await useModel(t.dataset.model);
    else if (t.dataset.aidone !== undefined) { t.disabled = true; t.textContent = "…"; await post("/api/ai/done"); }
    else if (t.dataset.favor) await post("/api/ai/favor", { who: t.dataset.favor });
    else if (t.dataset.svc) { t.disabled = true; t.textContent = "…"; await post("/api/service", { name: t.dataset.svc, action: t.dataset.act }); }
    else if (t.dataset.cancel) { await post(`/api/jobs/${t.dataset.cancel}/cancel`); refreshJobs(); }
    else if (t.dataset.dl) download(t.dataset.dl);
    else if (t.dataset.stopall !== undefined) stopAll();
  } catch (err) { flash(err.message); }
  tick();
});
$("#stopAll").onclick = stopAll;
$("#restartBtn").onclick = restartMachine;
$("#restartMode").onchange = restartNote;
$("#jobForm").onsubmit = async (e) => {
  e.preventDefault();
  if (!$("#jobFile").value) return;
  try { await post("/api/jobs", { type: $("#jobType").value, file: $("#jobFile").value, engine: $("#jobEngine").value, prompt: $("#jobPrompt").value }); $("#jobPrompt").value = ""; refreshJobs(); }
  catch (err) { flash(err.message); }
};
const drop = $("#drop");
drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
drop.ondragleave = () => drop.classList.remove("over");
drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("over"); upload(e.dataTransfer.files); };
$("#fileInput").onchange = (e) => upload(e.target.files);
function openSettings(msg) {
  // the refresh loop calls this every 2 s while there is no token: fill the
  // boxes only when the dialog first opens, never over what is being typed
  if (!$("#settings").open) { $("#apiBase").value = cfg.base; $("#apiToken").value = cfg.token; }
  if (msg) $("#settings p").firstChild.textContent = msg + " ";
  if (!$("#settings").open) $("#settings").showModal();
}
$("#settingsBtn").onclick = () => openSettings();
$("#saveSettings").onclick = () => {
  cfg.base = $("#apiBase").value.trim().replace(/\/$/, ""); cfg.token = $("#apiToken").value.trim();
  localStorage.setItem("monarch.base", cfg.base); localStorage.setItem("monarch.token", cfg.token); tick(true);
};

// ── chat (the chat model only; switching asks first) ───────────────────
const chatMsgs = [];
function chatRender(pending, force) {
  const log = $("#chatLog"), near = log.scrollTop + log.clientHeight >= log.scrollHeight - 60;
  log.innerHTML = chatMsgs.map((m) => `<div class="msg ${m.role}"><span>${m.role === "user" ? "you" : "ai"}</span><p>${esc(m.content)}</p></div>`).join("") +
    (pending ? `<div class="msg assistant"><span>ai</span><p class="dim">thinking…</p></div>` : "") +
    (!chatMsgs.length && !pending ? `<p class="dim small">Pick a mode (the AI rules it follows) and ask. The conversation is forgotten when the model is unloaded.</p>` : "");
  // only follow the conversation when you are already at the bottom
  if (force || near) log.scrollTop = log.scrollHeight;
}
// calmer wheel: smaller steps, and the page does not scroll along at the ends
$("#chatLog").addEventListener("wheel", (e) => {
  if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  e.preventDefault();
  const step = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
  $("#chatLog").scrollTop += Math.max(-60, Math.min(60, step * 0.35));
}, { passive: false });
function chatForget(why) {
  if (!chatMsgs.length) return;
  chatMsgs.length = 0; chatRender(false, true);
  if (why) flash(why);
}
$("#chatClear").onclick = () => chatForget();
$("#chatMode").onchange = () => localStorage.setItem("monarch.chatmode", $("#chatMode").value);
chatRender();
$("#chatForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("#chatInput").value.trim(); if (!text) return;
  $("#chatInput").value = ""; chatMsgs.push({ role: "user", content: text }); chatRender(true, true);
  const mode = $("#chatMode").value;
  try {
    let r = await post("/api/chat", { messages: chatMsgs, mode });
    if (r.needs_model) {
      if (!(await useModel("chat"))) { chatMsgs.pop(); chatRender(); return; }
      for (let i = 0; i < 300; i++) { await new Promise((ok) => setTimeout(ok, 2000)); const st = await api("/api/status"); if (st.ai.model === "chat" && !st.ai.loading && !st.ai.switching) break; }
      r = await post("/api/chat", { messages: chatMsgs, mode });
    }
    chatMsgs.push({ role: "assistant", content: r.reply ?? "(no answer)" });
  } catch (err) { chatMsgs.push({ role: "assistant", content: "error: " + err.message }); }
  chatRender();
});

// ── the loop ────────────────────────────────────────────────────────────
// ── work on the machine: ssh, opencode, moonlight, terminals, keys, sign in ──
// The desktop app adds window.monarchNative (open a terminal or Moonlight on
// this computer); a plain browser gets the command to copy instead.
const NATIVE = window.monarchNative || null;
let CAPS = { terminal: false, moonlight: false, opencode: false };
if (NATIVE?.caps) NATIVE.caps().then((c) => { CAPS = c || CAPS; workNote(); }).catch(() => {});
// ask the app again before each use: Moonlight (or a terminal) may have been
// installed after the app opened
async function freshCaps() {
  if (NATIVE?.caps) { try { CAPS = (await NATIVE.caps()) || CAPS; } catch {} }
  return CAPS;
}
function workNote() { $("#workNote").textContent = CAPS.terminal ? "opens on this computer" : "copy the command (the desktop app opens it for you)"; }
const target = () => {
  const l = last?.services?.link || {};
  return { user: last?.user || "", ip: l.address || "", name: l.name || last?.host || "" };
};
const sq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
function showCmd(title, text, line) {
  $("#cmdTitle").textContent = title; $("#cmdText").textContent = text; $("#cmdLine").textContent = line; $("#cmdDlg").showModal();
}
async function openRemote(remoteCmd, title) {
  const t = target(); if (!t.user || !(t.ip || t.name)) return flash("waiting for the machine's address");
  const host = `${t.user}@${t.ip || t.name}`;
  if (CAPS.terminal) {
    try { await NATIVE.openTerminal(["ssh", "-t", host, remoteCmd]); return; } catch (e) { flash("could not open a terminal: " + e); }
  }
  showCmd(title, "Run this in a terminal on a device signed in to your Tailscale:", `ssh -t ${host} ${sq(remoteCmd)}`);
}
$("#sshBtn").onclick = () => openRemote("tmux new -A -s pc-ssh", "ssh into the machine");
async function loadProjects() {
  try {
    const ps = await api("/api/projects"); const sel = $("#ocDir"); const keep = sel.value || localStorage.getItem("monarch.ocdir");
    sel.innerHTML = ps.map((p) => `<option value="${esc(p)}">${esc(p.replace(/^~\/(Documents\/GitHub\/)?/, ""))}</option>`).join("") + `<option value="~">~ (home)</option>`;
    if (keep && [...sel.options].some((o) => o.value === keep)) sel.value = keep;
  } catch {}
}
$("#ocDir").onchange = () => localStorage.setItem("monarch.ocdir", $("#ocDir").value);
$("#ocBtn").onclick = () => {
  const d = $("#ocDir").value || "~";
  if (/["$`\\]/.test(d)) return flash("that folder name can't be passed safely");
  const rest = d.replace(/^~\/?/, ""), name = "oc-" + (rest.split("/").pop() || "home").replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 30);
  if (!last?.ai?.model) flash("no model is loaded yet: pick one in the models bar (OpenCode waits for it)");
  openRemote(`cd "$HOME/${rest}" && tmux new -A -s ${name} opencode`, "OpenCode on the machine");
};

// Moonlight: start remote desktop, wait until it can stream, then open it
function remoteNote(r) {
  const p = $("#remoteNote"); if (!r) return;
  p.textContent = !r.signed_in ? "remote desktop needs someone signed in on the machine" :
    r.ready ? (r.paired ? "remote desktop ready" : "remote desktop ready · pair Moonlight once (pair moonlight)") :
    r.starting ? "starting remote desktop…" : "remote desktop is off; ▶ moonlight starts it";
  $("#pairBtn").hidden = !!r.paired;
}
async function moonlight() {
  const b = $("#moonBtn"); if (b.disabled) return;
  if (last && last.signed_in === false) return openSignin("Remote desktop needs you signed in on the machine.");
  b.disabled = true; b.classList.add("wait"); b.textContent = "◌ starting…";
  try {
    const r = await post("/api/remote/start"); remoteNote(r);
    if (r.needs_signin) return openSignin("Remote desktop needs you signed in on the machine.");
    if (!r.ok) return flash("remote desktop did not start; see live events");
    if (!r.paired) { flash("pair Moonlight first (pair moonlight)"); return pairMoonlight(); }
    const t = target(), host = t.name || t.ip, cmd = `moonlight stream ${host} Desktop`;
    if ((await freshCaps()).moonlight) {
      try { await NATIVE.moonlightStream(host); flash("remote desktop opening in a new window"); }
      catch (e) { showCmd("remote desktop is ready", `Moonlight did not start (${e?.message || e}). Run this instead:`, cmd); }
    } else showCmd("remote desktop is ready", "Open it with Moonlight on this device:", cmd);
  } catch (e) { flash("remote desktop: " + (e?.message || e)); }
  finally { b.disabled = false; b.classList.remove("wait"); b.textContent = "▶ moonlight"; }
}
$("#moonBtn").onclick = moonlight;
async function pairMoonlight() {
  const t = target(), host = t.name || t.ip, pin = String(Math.floor(1000 + Math.random() * 9000));
  await freshCaps();
  const done = post("/api/remote/pair", { pin, name: CAPS.platform ? "MonARCH app (" + CAPS.platform + ")" : "Moonlight" });
  if (CAPS.moonlight) { flash("pairing Moonlight…"); NATIVE.moonlightPair(host, pin).catch((e) => flash("moonlight: " + e)); }
  else showCmd("pair Moonlight (once)", `Run this on the device with Moonlight within a minute; the dashboard types PIN ${pin} into the machine for you:`, `moonlight pair ${host} --pin ${pin}`);
  try { await done; $("#cmdDlg").open && $("#cmdDlg").close(); flash("Moonlight is paired ✓"); remoteNote(await api("/api/remote")); }
  catch (e) { flash("pairing: " + e.message); }
}
$("#pairBtn").onclick = pairMoonlight;

// terminals on the machine
let TERMS = [], TERM = null, termTimer = 0;
async function refreshTerms() {
  try { TERMS = await api("/api/terminals"); } catch { return; }
  $("#termCount").textContent = TERMS.length;
  if (!$("#termMenu").hidden) termMenu();
}
function termMenu() {
  const m = $("#termMenu");
  const html = TERMS.length ? TERMS.map((t) => `<button class="ti" data-tid="${esc(t.id)}"><span class="k">${t.kind}</span><span class="r">${esc(t.running || "shell")}</span>` +
    `<span class="a">${t.kind === "tmux" ? (t.attached ? "attached" : "detached") : t.focused ? "focused" : ""}</span><span class="c">${esc(t.title)} · ${esc(t.cwd)}</span></button>`).join("")
    : `<div class="none">No terminals open. Kitty windows opened from now on show up here, and so do ssh / opencode sessions started from this page.</div>`;
  if (m.dataset.html !== html) { m.innerHTML = html; m.dataset.html = html; }
}
$("#termBtn").onclick = (e) => { e.stopPropagation(); const m = $("#termMenu"); m.hidden = !m.hidden; $("#termBtn").setAttribute("aria-expanded", String(!m.hidden)); if (!m.hidden) { termMenu(); refreshTerms(); } };
document.addEventListener("click", (e) => { if (!e.target.closest(".termwrap")) $("#termMenu").hidden = true; });
$("#termMenu").onclick = (e) => { const b = e.target.closest("[data-tid]"); if (b) { $("#termMenu").hidden = true; openTerm(TERMS.find((t) => t.id === b.dataset.tid)); } };
async function termScreen() {
  if (!TERM) return;
  try {
    const r = await api(`/api/terminals/${TERM.id}/screen`), pre = $("#termScreen");
    const atEnd = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 4;
    if (pre.textContent !== r.text) { pre.textContent = r.text; if (atEnd) pre.scrollTop = pre.scrollHeight; }
  } catch (e) { $("#termSub").textContent = "· closed"; clearInterval(termTimer); }
}
function openTerm(t) {
  if (!t) return; TERM = t;
  $("#termTitle").textContent = (t.kind === "tmux" ? "tmux " : "kitty ") + t.title;
  $("#termSub").textContent = "· " + (t.running || "shell") + " · " + t.cwd;
  $("#termOpen").hidden = t.kind !== "tmux"; $("#termScreen").textContent = "…";
  $("#termDlg").showModal(); $("#termInput").focus();
  termScreen(); clearInterval(termTimer); termTimer = setInterval(termScreen, 1000);
}
$("#termDlg").addEventListener("close", () => { clearInterval(termTimer); TERM = null; });
async function termSend(body) { if (!TERM) return; try { await post(`/api/terminals/${TERM.id}/send`, body); setTimeout(termScreen, 150); } catch (e) { flash("terminal: " + e.message); } }
$("#termSend").onclick = async () => { const i = $("#termInput"), v = i.value; i.value = ""; if (v) await termSend({ text: v }); termSend({ key: "enter" }); i.focus(); };
$("#termInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); $("#termSend").click(); }
  else if (e.key === "c" && e.ctrlKey && !$("#termInput").value) { e.preventDefault(); termSend({ key: "ctrl+c" }); }
  else if (e.key === "Tab") { e.preventDefault(); const i = $("#termInput"), v = i.value; i.value = ""; (v ? termSend({ text: v }) : Promise.resolve()).then(() => termSend({ key: "tab" })); }
  else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !$("#termInput").value) { e.preventDefault(); termSend({ key: e.key === "ArrowUp" ? "up" : "down" }); }
});
document.querySelectorAll("#termDlg [data-key]").forEach((b) => b.onclick = () => termSend({ key: b.dataset.key }));
$("#termOpen").onclick = () => { if (TERM?.session) openRemote(`tmux attach -t ${sq(TERM.session)}`, "open this terminal"); };

// AI keys for other machines
let KEYINFO = null;
async function loadKeys() {
  try { KEYINFO = await api("/api/ai/keys"); } catch { return; }
  $("#keyList").innerHTML = KEYINFO.keys.length ? KEYINFO.keys.map((k) => `<div class="kr"><b>${esc(k.name)}</b><span>…${esc(k.tail)} · ${new Date(k.created * 1000).toLocaleDateString()}</span><button class="danger" data-revoke="${esc(k.name)}">revoke</button></div>`).join("")
    : `<div class="dim small">No keys yet. Each device gets its own; revoke one and only that device stops working. Address: <code>${esc(KEYINFO.base_url)}</code></div>`;
}
$("#keyList").onclick = async (e) => {
  const n = e.target.closest("[data-revoke]")?.dataset.revoke; if (!n) return;
  if (!(await ask(`Revoke the key for "${n}"? That device stops working with the AI. The AI restarts (about 30 s) and loads its model again.`, "revoke"))) return;
  try { await post("/api/ai/keys/revoke", { name: n }); flash(`revoked "${n}"; the AI is restarting`); loadKeys(); } catch (err) { flash(err.message); }
};
function ocConfig(r) {
  const models = Object.fromEntries(Object.entries(r.models).map(([id, name]) => [id, { name, modelID: id, capabilities: { tools: true, input: ["text"], output: ["text"] }, limit: { context: 32768, output: 8192 } }]));
  return { "monarch-remote": { name: "MonARCH AI (" + (last?.host || "machine") + ")", package: "@opencode/ai/providers/openai-compatible",
    settings: { baseURL: r.base_url, apiKey: r.key, headerTimeout: false, chunkTimeout: false }, models } };
}
// ready-to-paste setups for the key that was just made
let KEYR = null;
function keyFmt() {
  const r = KEYR; if (!r) return;
  const url = r.base_url, root = url.replace(/\/v1$/, ""), m = Object.keys(r.models)[0] || "fast";
  const f = {
    opencode: ["Add to ~/.config/opencode/opencode.json under \"providers\" (or press the button below in the desktop app). Then pick monarch-remote/" + m + " with /models.",
      JSON.stringify(ocConfig(r), null, 2)],
    codex: ["Put this in ~/.codex/config.toml, add the export line to ~/.bashrc or your shell's config, then run: codex --profile monarch",
      `# in your shell config\nexport MONARCH_AI_KEY="${r.key}"\n\n# ~/.codex/config.toml\n[model_providers.monarch]\nname = "MonARCH AI"\nbase_url = "${url}"\nenv_key = "MONARCH_AI_KEY"\nwire_api = "responses"\n# a laptop CPU can read for many minutes before it answers\nstream_idle_timeout_ms = 7200000\nrequest_max_retries = 2\n\n[profiles.monarch]\nmodel_provider = "monarch"\nmodel = "${m}"`],
    openai: ["Any app with an OpenAI-compatible setting (base URL + API key): chat completions and the Responses API both work.",
      `Base URL:  ${url}\nAPI key:   ${r.key}\nModel:     ${Object.keys(r.models).join(" | ")}\n\n# or as environment variables\nexport OPENAI_BASE_URL="${url}"\nexport OPENAI_API_KEY="${r.key}"`],
    anthropic: ["Any app that speaks the Anthropic Messages API and lets you change the address. Ask for a MonARCH model name, not a Claude one.",
      `Base URL:  ${root}\nAPI key:   ${r.key}   (sent as x-api-key, like Anthropic)\nModel:     ${Object.keys(r.models).join(" | ")}\n\nexport ANTHROPIC_BASE_URL="${root}"\nexport ANTHROPIC_API_KEY="${r.key}"`],
    curl: ["Run this on the other device. A model that is not in memory takes a few minutes to load first.",
      `curl ${url}/chat/completions \\\n  -H "Authorization: Bearer ${r.key}" -H "Content-Type: application/json" \\\n  -d '{"model":"${m}","messages":[{"role":"user","content":"Say hi in five words."}]}'`],
  }[$("#keyDlgFmt").value];
  $("#keyDlgWhere").textContent = f[0]; $("#keyDlgCfg").textContent = f[1];
  $("#keyDlgSetup").hidden = !CAPS.opencode || $("#keyDlgFmt").value !== "opencode";
}
$("#keyDlgFmt").onchange = keyFmt;
$("#keyForm").onsubmit = async (e) => {
  e.preventDefault(); const name = $("#keyName").value.trim(); if (!name) return;
  if (!(await ask(`Make a key for "${name}"? The AI restarts to take it (about 30 s) and loads its model again.`, "make it"))) return;
  try {
    const r = await post("/api/ai/keys", { name }); $("#keyName").value = "";
    $("#keyDlgName").textContent = r.name; $("#keyDlgKey").value = r.key; $("#keyDlgUrl").value = r.base_url;
    KEYR = r; $("#keyDlgFmt").value = "opencode"; keyFmt(); $("#keyDlgMsg").textContent = "";
    $("#keyDlgModels").textContent = Object.keys(r.models).join(", ");
    $("#keyDlgSetup").onclick = async () => {
      try { await NATIVE.opencodeSetup(r.base_url, r.key, r.models); $("#keyDlgMsg").textContent = "OpenCode on this computer now has the MonARCH models (provider monarch-remote)."; }
      catch (err) { $("#keyDlgMsg").textContent = "could not write the OpenCode config: " + err; }
    };
    $("#keyDlg").showModal(); loadKeys();
  } catch (err) { flash(err.message); }
};
document.addEventListener("click", (e) => {
  const c = e.target.closest("[data-copy]"); if (!c) return;
  const src = document.querySelector(c.dataset.copy), v = src.value ?? src.textContent;
  navigator.clipboard?.writeText(v).then(() => { c.textContent = "copied ✓"; setTimeout(() => (c.textContent = "copy"), 1500); },
    () => { if (src.select) { src.select(); document.execCommand("copy"); } });
});

// sign in on the machine (after a restart it waits at the login screen)
let signinShown = false;
function openSignin(why) {
  const d = $("#signinDlg"); if (d.open) return;
  $("#signinHost").textContent = last?.host || "the machine"; $("#signinUser").textContent = last?.user || "";
  if (why) $("#signinText").textContent = why + " Type your password and it opens up on the machine.";
  $("#signinMsg").textContent = ""; $("#signinMsg").className = "msg"; $("#signinPw").value = "";
  d.showModal(); $("#signinPw").focus();
}
$("#signinChip").onclick = () => openSignin();
$("#signinForm").addEventListener("submit", async (e) => {
  if (e.submitter?.value !== "go") return;
  e.preventDefault();
  const pw = $("#signinPw").value; if (!pw) return;
  const d = $("#signinDlg"), m = $("#signinMsg"), go = $("#signinGo");
  d.classList.add("busy"); go.disabled = true; m.className = "msg"; m.textContent = "signing in…";
  try {
    const r = await post("/api/login", { password: pw });
    $("#signinPw").value = "";
    if (r.ok) { m.textContent = "signed in ✓ the desktop is starting"; setTimeout(() => d.open && d.close(), 1800); signinShown = true; }
    else { m.className = "msg bad"; m.textContent = r.error || "that didn't work"; $("#signinPw").focus(); }
  } catch (err) { m.className = "msg bad"; m.textContent = err.message; }
  finally { d.classList.remove("busy"); go.disabled = false; }
});
function signinState(s) {
  const out = s.signed_in === false;
  $("#signinChip").hidden = !out;
  if (out && !signinShown && !document.querySelector("dialog[open]")) { signinShown = true; openSignin(); }
  if (!out) signinShown = false;
  $("#moonBtn").title = out ? "sign in on the machine first" : "The machine's desktop in a window (Moonlight)";
}

// AI rules: the instructions the models follow, kept on the machine
let RULESL = [], RCUR = null, RSAVED = "";
async function loadRules() {
  try { RULESL = await api("/api/rules"); } catch { return; }
  const sel = $("#chatMode"), keep = sel.value || localStorage.getItem("monarch.chatmode") || "";
  sel.innerHTML = `<option value="">plain</option>` + RULESL.map((r) => `<option value="${esc(r.name)}">${esc(r.title)}</option>`).join("");
  sel.value = [...sel.options].some((o) => o.value === keep) ? keep : "";
}
function rulesTabs() {
  $("#rulesTabs").innerHTML = RULESL.map((r) => `<button type="button" role="tab" data-rule="${esc(r.name)}" aria-selected="${r.name === RCUR}">${esc(r.title)}</button>`).join("");
}
async function rulesOpen(name) {
  if (RCUR && $("#rulesText").value !== RSAVED && !(await ask("Leave without saving? Your changes to this file are lost.", "leave"))) return;
  try {
    const r = await api(`/api/rules/${name}`); RCUR = name; RSAVED = r.text; $("#rulesText").value = r.text;
    const info = RULESL.find((x) => x.name === name);
    $("#rulesUse").textContent = (info?.use || "") + ` · ~/AI-Rules/${name}.md`;
    $("#rulesReset").hidden = !info?.default; $("#rulesMsg").textContent = ""; rulesTabs();
  } catch (e) { flash("rules: " + e.message); }
}
async function rulesShow() {
  await loadRules(); if (!RULESL.length) return flash("no rules on the machine yet");
  $("#settings").open && $("#settings").close();
  $("#rulesDlg").showModal(); RCUR = null; rulesOpen(($("#chatMode").value || "general-coding"));
}
$("#rulesBtn").onclick = rulesShow; $("#settingsRules").onclick = rulesShow;
$("#rulesTabs").onclick = (e) => { const b = e.target.closest("[data-rule]"); if (b && b.dataset.rule !== RCUR) rulesOpen(b.dataset.rule); };
$("#rulesText").addEventListener("input", () => { $("#rulesTabs [aria-selected=true]")?.classList.toggle("dirty", $("#rulesText").value !== RSAVED); });
$("#rulesText").addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); $("#rulesSave").click(); }
  if (e.key === "Tab") { e.preventDefault(); const t = e.target, a = t.selectionStart; t.setRangeText("  ", a, t.selectionEnd, "end"); }
});
$("#rulesSave").onclick = async () => {
  if (!RCUR) return; const m = $("#rulesMsg"); m.className = "msg"; m.textContent = "saving…";
  try { await post(`/api/rules/${RCUR}`, { text: $("#rulesText").value }); RSAVED = $("#rulesText").value; rulesTabs(); m.textContent = "saved on the machine ✓ used from the next message"; }
  catch (e) { m.className = "msg bad"; m.textContent = e.message; }
};
$("#rulesReset").onclick = async () => {
  if (!RCUR || !(await ask(`Put "${RCUR}" back to the MonARCH default? Your version is kept in ~/AI-Rules/.history.`, "restore"))) return;
  try { await post(`/api/rules/${RCUR}/reset`); RSAVED = ""; const n = RCUR; RCUR = null; await rulesOpen(n); $("#rulesMsg").textContent = "default restored ✓"; } catch (e) { flash(e.message); }
};
$("#rulesNew").onclick = async () => {
  const n = (prompt("Name for the new rules (e.g. writing, web-design):") || "").trim().toLowerCase().replace(/\s+/g, "-");
  if (!n) return; if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(n)) return flash("names: lowercase letters, numbers and -");
  try { await post(`/api/rules/${n}`, { text: `# ${n.replace(/-/g, " ")}\n\nYou are an expert at ${n.replace(/-/g, " ")}. Explain how you want the model to work here.\n` }); await loadRules(); RCUR = null; rulesOpen(n); }
  catch (e) { flash(e.message); }
};
$("#rulesDlg").addEventListener("cancel", async (e) => { if ($("#rulesText").value !== RSAVED) { e.preventDefault(); if (await ask("Close without saving?", "close")) { RSAVED = $("#rulesText").value; $("#rulesDlg").close(); } } });
// the conversation is forgotten when the model it was with is unloaded
let chatHadModel = null;
function chatWatch(ai) {
  if (chatHadModel && !ai.model) chatForget("model unloaded: the chat was cleared");
  chatHadModel = ai.model || null;
}

// maintenance: pause the server work to work on the machine, or power it off
function maintShow(s) {
  const m = s.maintenance; $("#maintPill").hidden = !m;
  document.body.classList.toggle("maint", !!m);
  $("#maintBtn").textContent = m ? "⚒ end maintenance" : "⚒ maintenance";
}
$("#maintBtn").onclick = async () => {
  const d = $("#maintDlg"), m = last?.maintenance;
  $("#maintText").textContent = m ? `In maintenance since ${new Date(m.at * 1000).toLocaleTimeString()}. Jobs are paused and the AI is stopped.` : "Stop the server work so you can work on the machine.";
  $("#maintOn").hidden = !!m; $("#maintEnd").hidden = !m;
  d.returnValue = ""; d.showModal();
  const a = await new Promise((res) => { d.onclose = () => res(d.returnValue); });
  if (!["on", "off", "shutdown"].includes(a)) return;
  if (a === "shutdown" && !(await ask("Power the machine off? You need its power button to turn it back on. Jobs pause and the AI stops first.", "power off"))) return;
  try {
    const r = await post("/api/maintenance", { action: a, confirm: true });
    if (a === "shutdown" && r.ok) { rset({ at: Date.now(), mode: "maintenance", off: true }); flash("shutting down for maintenance…"); }
    else flash(a === "on" ? "maintenance: jobs paused, AI stopped" : "maintenance ended: the AI and jobs are starting");
    tick();
  } catch (e) { flash("maintenance: " + e.message); }
};

// system update: password, then the machine updates, restarts and comes back
let UPDS = null, updN = 0;
async function updLoad() { try { UPDS = await api("/api/update"); } catch { UPDS = null; } updDraw(); }
function updDraw() {
  const u = UPDS, p = u?.pending, st = u?.status, run = u?.running || st?.state === "running";
  const n = p && !p.error ? p.system + p.aur : 0;
  $("#updCount").textContent = run ? "…" : n ? String(n) : "";
  $("#updBtn").classList.toggle("hot", !!run);
  if (!$("#updDlg").open) return;
  const pend = !p ? "checking for updates…" : p.error ? "could not check for updates" :
    n ? `${p.system} system and ${p.aur} AUR update${n === 1 ? "" : "s"} waiting${p.kernel ? ", including the kernel" : ""}: ${p.names.slice(0, 12).join(", ")}${p.names.length > 12 ? "…" : ""}` : "Everything is up to date (checked in the last 15 minutes).";
  $("#updText").textContent = run ? `Updating: ${st?.step || "starting"}. Keep this open or close it; it restarts by itself when done.` :
    st?.state === "failed" ? `The last update stopped at: ${st.step}. Nothing was restarted. The log is below.` : pend;
  $("#updLog").hidden = !(run || st?.state === "failed") || !u?.log;
  if (!$("#updLog").hidden) { const l = $("#updLog"); l.textContent = u.log; l.scrollTop = l.scrollHeight; }
  $("#updAsk").hidden = !!run; $("#updGo").hidden = !!run;
  if (!u?.password_set) { $("#updMsg").className = "msg bad"; $("#updMsg").textContent = "No update password yet. On the machine run: monarch server update-password"; }
}
$("#updBtn").onclick = async () => { $("#updMsg").textContent = ""; $("#updPw").value = ""; $("#updDlg").showModal(); updDraw(); await updLoad(); $("#updPw").focus(); };
$("#updPw").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("#updGo").click(); } });
$("#updGo").onclick = async () => {
  const m = $("#updMsg"); m.className = "msg"; m.textContent = "checking…";
  try {
    await post("/api/update", { password: $("#updPw").value }); $("#updPw").value = "";
    m.textContent = "started"; await updLoad();
  } catch (e) { m.className = "msg bad"; m.textContent = e.message; $("#updPw").value = ""; $("#updPw").focus(); }
};
function updTick(s) {
  updN++;
  const run = s.updating || UPDS?.running;
  if (updN === 1 || updN % (run || $("#updDlg").open ? 2 : 60) === 0) updLoad();
}
let workN = 0;
function work(s) {
  signinState(s);
  if (workN % 2 === 0) refreshTerms();
  if (workN % 5 === 0) api("/api/remote").then(remoteNote).catch(() => {});
  chatWatch(s.ai); maintShow(s); updTick(s);
  if (workN % 30 === 0) { loadProjects(); loadKeys(); loadRules(); }
  workN++;
}
workNote();

let n = 0;
async function tick(all) {
  try {
    const s = await api("/api/status"); last = s;
    $("#host").textContent = s.host; $("#footHost").textContent = "machine " + s.host;
    const p = $("#profile"); p.textContent = s.profile + " mode"; p.className = "pill " + s.profile;
    const rs = restarting(s);
    document.body.classList.toggle("restarting", !!rs);
    if (rs) showRestarting(rs); else { $("#live").className = "live"; $("#live").textContent = "● live"; }
    const ai = s.ai; $("#chatModel").textContent = ai.model === "chat" ? (ai.names?.chat || "chat model") : ai.model ? "the coding model is loaded" : "no model loaded";
    nodes(s); models(s.ai); wires(); eye(s); if (!rs) readout(s); warnings(s); if (!rs) work(s);
    if (all || n % 3 === 0) { refreshJobs(); refreshFiles(); }
    refreshEvents();
  } catch (e) {
    const rs = cfg.token && restarting(null);
    if (rs) showRestarting(rs);
    else { document.body.classList.remove("restarting"); $("#live").className = "live off"; $("#live").textContent = "● offline"; }
    if (!cfg.token) openSettings("Paste this machine's token.");
  }
  n++;
}
setInterval(() => { $("#clock").textContent = new Date().toTimeString().slice(0, 8); }, 1000);
setInterval(() => { if (!document.hidden) tick(); }, 2000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
tick(true);
