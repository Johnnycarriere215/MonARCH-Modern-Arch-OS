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
if (cfg.token && location.hash.includes("token=")) { localStorage.setItem("monarch.token", cfg.token); history.replaceState(null, "", location.pathname); }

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
const MODEL_NAME = { chat: "chat model (Qwen)", code: "coding model (Muse)" };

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
      kv([["model", ai.model ? (ai.model === "chat" ? "Qwen chat" : "Muse code") : "none"], ["favors", ai.favor], ["decoded", ai.busy ? ai.decoded : "—"]]),
      btn("chat") + btn("code") + `<button data-aidone ${ai.model ? "" : "disabled"} title="unload it and free the memory">done</button>` +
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
}, 83);
// blink now and then
setInterval(() => { if (!document.hidden && Math.random() < 0.35) { $("#eyeBody").classList.add("blink"); setTimeout(() => $("#eyeBody").classList.remove("blink"), 110); } }, 3500);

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
