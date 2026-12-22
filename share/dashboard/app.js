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
themeSel.value = localStorage.getItem("monarch.theme") || "mechanoonna";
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
const MODEL_NAME = { chat: "chat model (Qwen)", fast: "fast coding model (Qwen MoE)", code: "coding model (Muse)" };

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
    const btn = (k) => `<button data-model="${k}" class="${ai.model === k ? "on" : ""}" title="load the ${MODEL_NAME[k]}">${k}</button>`;
    node("ai", ai.switching || ai.loading ? "warn" : ai.model ? "on" : "", st,
      `<div class="big">${ai.model ? (tps ? tps.toFixed(1) : "—") : "off"}<small>${ai.model ? "tok/s" : ""}</small></div>${spark(push("ai", ai.busy ? Math.max(tps, .3) : 0), 10)}` +
      kv([["model", ai.model ? ({ chat: "Qwen chat", fast: "Qwen fast code", code: "Muse code" }[ai.model] || ai.model) : "none"], ["favors", ai.favor], ["decoded", ai.busy ? ai.decoded : "—"]]),
      btn("chat") + btn("fast") + btn("code") + `<button data-aidone ${ai.model ? "" : "disabled"} title="unload it and free the memory">done</button>` +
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
function eye(s) {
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
  flameStep();
}, 83);
// blink now and then
setInterval(() => { if (!document.hidden && !document.body.classList.contains("eye-flame") && Math.random() < 0.35) { $("#eyeBody").classList.add("blink"); setTimeout(() => $("#eyeBody").classList.remove("blink"), 110); } }, 3500);

// ── the great eye: a lidless eye of fire (eye style "great eye") ─────────
// Same box and coordinates as the rumb eye (-230..230 × -150..150), so the
// wires still meet it at its corners. Flames lean toward whatever is busy,
// the slit pupil follows the busiest thing and opens while the AI writes,
// showing the armoured figure inside. Drawn at ~12 fps with the loop above.
const eyeSel = $("#eyeStyle");
function setEye(v) { document.body.classList.toggle("eye-flame", v === "flame"); localStorage.setItem("monarch.eye", v); eyeSel.value = v; }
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
// the figure in the pupil, roughly: right half, mirrored; a spiked helm,
// shoulders, a long robe (units: top -104, ground 100)
const HALF = [[0, -104], [5, -84], [11, -98], [12, -74], [20, -88], [15, -62], [10, -48], [30, -42], [40, -30], [33, -12], [27, 40], [38, 100], [0, 100]];
const FIG = [...HALF, ...HALF.slice(1, -1).reverse().map(([x, y]) => [-x, y])];
const EMBERS = Array.from({ length: 34 }, () => ({ x: 0, y: 999, v: 0, life: 0 }));
let ft = 0, slitW = 10, gx = 0, gy = 0, fsize = "";
function flameStep() {
  if (!document.body.classList.contains("eye-flame")) return;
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
  // the slit (drawn in the fire above) opens while the AI works; inside it, a
  // rough dark shape of the figure, fading in as it opens
  const hw = (writing ? 30 : busy ? 18 : 10) + Math.sin(ft * 1.3) * 0.8;
  slitW += (hw - slitW) * 0.12;
  const show = Math.min(1, Math.max(0, (slitW - 10) / 18));
  if (show > 0.02) {
    fx.save();
    fx.beginPath(); fx.ellipse(0, 0, FW * 0.97, FH * 0.95, 0, 0, Math.PI * 2); fx.clip();   // stays inside the eye
    fx.translate(gx, gy + 10); const f = 0.48;
    fx.beginPath(); FIG.forEach(([x, y], i) => (i ? fx.lineTo(x * f, y * f) : fx.moveTo(x * f, y * f))); fx.closePath();
    fx.filter = "blur(1px)";   // a shadow in the fire, not a drawing
    fx.globalAlpha = 0.8 * show; fx.fillStyle = "#0c0000"; fx.fill();
    fx.restore();
  }
  fx.fillStyle = "rgba(255,190,90,.9)"; fx.font = "600 15px ui-monospace, monospace"; fx.textAlign = "center";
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
  box.insertAdjacentHTML("afterbegin", ev.reverse().map((e) => `<div class="ev ${e.level}"><span class="t">${hhmm(e.t)}</span><span class="s">${esc(e.source)}</span><span class="x">${esc(e.text)}</span></div>`).join(""));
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
  $("#apiBase").value = cfg.base; $("#apiToken").value = cfg.token;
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
function chatRender(pending) {
  $("#chatLog").innerHTML = chatMsgs.map((m) => `<div class="msg ${m.role}"><span>${m.role === "user" ? "you" : "ai"}</span><p>${esc(m.content)}</p></div>`).join("") +
    (pending ? `<div class="msg assistant"><span>ai</span><p class="dim">thinking…</p></div>` : "");
  $("#chatLog").scrollTop = 1e9;
}
$("#chatForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("#chatInput").value.trim(); if (!text) return;
  $("#chatInput").value = ""; chatMsgs.push({ role: "user", content: text }); chatRender(true);
  try {
    let r = await post("/api/chat", { messages: chatMsgs });
    if (r.needs_model) {
      if (!(await useModel("chat"))) { chatMsgs.pop(); chatRender(); return; }
      for (let i = 0; i < 300; i++) { await new Promise((ok) => setTimeout(ok, 2000)); const st = await api("/api/status"); if (st.ai.model === "chat" && !st.ai.loading && !st.ai.switching) break; }
      r = await post("/api/chat", { messages: chatMsgs });
    }
    chatMsgs.push({ role: "assistant", content: r.reply ?? "(no answer)" });
  } catch (err) { chatMsgs.push({ role: "assistant", content: "error: " + err.message }); }
  chatRender();
});

// ── the loop ────────────────────────────────────────────────────────────
let n = 0;
async function tick(all) {
  try {
    const s = await api("/api/status");
    $("#host").textContent = s.host; $("#footHost").textContent = "machine " + s.host;
    const p = $("#profile"); p.textContent = s.profile + " mode"; p.className = "pill " + s.profile;
    $("#live").className = "live"; $("#live").textContent = "● live";
    const ai = s.ai; $("#chatModel").textContent = ai.model === "chat" ? (ai.names?.chat || "chat model") : ai.model ? "the coding model is loaded" : "no model loaded";
    nodes(s); wires(); eye(s); readout(s); warnings(s);
    if (all || n % 3 === 0) { refreshJobs(); refreshFiles(); }
    refreshEvents();
  } catch (e) {
    $("#live").className = "live off"; $("#live").textContent = "● offline";
    if (!cfg.token) openSettings("Paste this machine's token.");
  }
  n++;
}
setInterval(() => { $("#clock").textContent = new Date().toTimeString().slice(0, 8); }, 1000);
setInterval(() => { if (!document.hidden) tick(); }, 2000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
tick(true);
